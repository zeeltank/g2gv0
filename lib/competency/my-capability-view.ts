import type { CompetencyGapRow } from '../../services/competency/gap'
import type { MyNextStep } from '../../services/competency/my-rating'
import type { MyTestResult } from '../../services/competency/ai-assessment'
import type { MyCertificationItem } from '../../services/competency/my-certifications'
import type { EmployeeDevelopmentPlan } from '../../services/competency/employee-profiles'
import { dateText } from './date-text'
import { engineStateLabel } from './engine-state'
import { isInsideWindow } from './expiry-window'
import { DEFAULT_LEVEL_NAMES, ENGINE_LEVELS } from './proficiency-scale'

/**
 * WHAT THE EMPLOYEE'S "MY CAPABILITY" PAGE SAYS, AND HOW IT DRAWS A LEVEL (DA3, 5 Dec 2026; owner decision DA1 = mock-up 1, "where I stand").
 *
 * The page reads the one gap endpoint (`GET /competency/gap`, the same rows the Employee Profile shows - lib/competency/profile-capability.ts, QF8) and this file only decides how to
 * word and draw it. NO ARITHMETIC ON LEVELS (the rule services/competency/gap.ts states): every level arrives already rolled up by the server and is only printed. The numbers made here
 * are COUNTS of rows in each state, and a bar's width, which is a level read against the 1 to 5 scale - a picture of the number, never a new number.
 *
 * Three states, kept apart, as everywhere in this module:
 *   met        the level reaches what the role needs
 *   below      it does not ("Gap")
 *   not-rated  nobody has rated it. NEVER zero and never a gap: no number, no bar, no colour.
 * and a fourth that exists only so the page cannot lie about a state it does not know:
 *   other      a state the engine may send once an organisation turns a switch on (no target, unverified, stale - FO1a-c). It is never counted as met and never as a gap; it is drawn as a
 *              neutral chip. FO1d (7 Dec 2026) added the words: "No target", "Unverified" and "Stale: re-check first" (lib/competency/engine-state.ts); a state this page has never heard of stays "Not confirmed".
 *
 * Pure, so every wording is tested without mounting the screen.
 */

/** One independent load: a failure is its own state and never blanks a neighbour. */
export type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

/** 3.6 -> "3.6", 2.27 -> "2.27", 3 -> "3", 0.7300000001 -> "0.73": at most two decimals, no trailing zero. */
export const levelText = (n: number): string => String(Math.round(n * 100) / 100)

const SCALE_TOP = ENGINE_LEVELS[ENGINE_LEVELS.length - 1]
const percentOnScale = (level: number): number => Math.round(Math.max(0, Math.min(100, (level / SCALE_TOP) * 100)) * 100) / 100

export type RowStatus = 'met' | 'below' | 'not-rated' | 'other'

export function statusOf(row: CompetencyGapRow): RowStatus {
  if (row.state === 'met') return 'met'
  if (row.state === 'gap') return 'below'
  if (row.state === 'unmeasured') return 'not-rated'
  return 'other'
}

const CHIP: Record<RowStatus, string> = { met: 'Met', below: 'Gap', 'not-rated': 'Not rated', other: 'Not confirmed' }

/** What to add to a level the engine will not yet call met or short (FO1d). `no_target` already says so in its own detail line. */
const REASON_TEXT = { unverified: 'only you have rated this', stale: 'due a re-check' } as const

export interface RequirementRow {
  competencyId: number
  name: string
  isMandatory: boolean
  required: number
  status: RowStatus
  chip: string
  /** The measured level as the server sent it, rounded to two decimals; null where nothing is rated (never 0). */
  level: number | null
  /** The same level as printed: "3.6", "2.27", "3". */
  levelLabel: string | null
  /** Where the person is on the 1 to 5 scale, 0 to 100. null = nothing is drawn: a requirement nobody has rated has no bar, not an empty one that reads as zero. */
  barPercent: number | null
  /** Where the level the role needs sits on the same scale, so the bar can be read against it. null when the requirement sets no level. */
  needPercent: number | null
  /** "3.6 of 3 needed" - "2.27 of 3 needed · 0.73 short" - "Not rated yet · level 3 needed". */
  detail: string
  /** "100% assessed": a level never travels without how much of the competency it speaks for (the rule cm-my-capability.tsx has always kept). null where nothing is rated. */
  coverageText: string | null
}

export function requirementRow(row: CompetencyGapRow): RequirementRow {
  const status = statusOf(row)
  const required = Number(row.required_proficiency)
  const measured = row.measured_level
  const hasLevel = status !== 'not-rated' && typeof measured === 'number'
  const level = hasLevel ? levelText(measured as number) : ''

  let detail: string
  if (status === 'not-rated') detail = required > 0 ? `Not rated yet · level ${required} needed` : 'Not rated yet'
  else if (!hasLevel) detail = 'Not confirmed yet'
  else if (required <= 0) detail = `${level} · no level has been set for this requirement`
  else if (status === 'below' && typeof row.gap === 'number') detail = `${level} of ${required} needed · ${levelText(row.gap)} short`
  else detail = `${level} of ${required} needed`
  // FO1d: say why a reading the engine will not call met or short is not confirmed, in the person's own terms
  const reason = row.state === 'unverified' || row.state === 'stale' ? REASON_TEXT[row.state] : null
  if (reason && hasLevel) detail = `${detail} · ${reason}`

  return {
    competencyId: row.competency_id,
    name: row.competency_name,
    isMandatory: row.is_mandatory,
    required,
    status,
    // FO1d: the three states an engine switch adds read "No target", "Unverified" and "Stale: re-check first"; a state this page has never heard of stays "Not confirmed"
    chip: engineStateLabel(row.state) ?? CHIP[status],
    level: hasLevel ? Math.round((measured as number) * 100) / 100 : null,
    levelLabel: hasLevel ? level : null,
    barPercent: hasLevel ? percentOnScale(measured as number) : null,
    needPercent: required > 0 ? percentOnScale(required) : null,
    detail,
    coverageText: hasLevel ? `${Math.round((row.coverage ?? 0) * 100)}% assessed` : null,
  }
}

export interface HeroView {
  total: number
  met: number
  below: number
  notRated: number
  other: number
  /** "2 of 3" */
  headline: string
  /** "requirements met" (or "requirement met" for a role with one) */
  caption: string
  /** One segment per requirement, in the order the server sent them. */
  segments: { competencyId: number; name: string; status: RowStatus; chip: string }[]
  /** The sentence that says unrated is not a score of zero; null when everything is rated. Wording kept from the page's earlier note. */
  note: string | null
  /** The same facts for a screen reader, where the coloured segments say nothing. */
  summary: string
}

export function heroFor(rows: CompetencyGapRow[]): HeroView {
  const views = rows.map(requirementRow)
  const count = (s: RowStatus) => views.filter((v) => v.status === s).length
  const total = views.length
  const met = count('met')
  const below = count('below')
  const notRated = count('not-rated')
  const other = count('other')

  return {
    total,
    met,
    below,
    notRated,
    other,
    headline: `${met} of ${total}`,
    caption: total === 1 ? 'requirement met' : 'requirements met',
    segments: views.map((v) => ({ competencyId: v.competencyId, name: v.name, status: v.status, chip: v.chip })),
    note:
      notRated > 0
        ? `${notRated} of ${total} competencies have not been assessed yet. That is not a score of zero and not a shortfall — it means no assessment has been recorded. Your organisation is still building this up.`
        : null,
    summary: `${met} of ${total} ${total === 1 ? 'requirement' : 'requirements'} met, ${below} below the level, ${notRated} not rated${other > 0 ? `, ${other} not confirmed` : ''}`,
  }
}

/* ============================== the next step ============================== */

export interface NextStepView {
  kind: 'gap' | 'rate'
  competencyId: number
  competencyName: string
  title: string
  /** Sentences, in order. */
  lines: string[]
  /** ONLY a course already assigned to the person: the one state that gets a button. A linked-but-unassigned course is a sentence, a missing one is a sentence - never a dead button. */
  course: { courseId: number; name: string } | null
}

export function nextStepView(step: MyNextStep): NextStepView {
  const name = step.competency_name

  if (step.kind === 'rate') {
    return {
      kind: 'rate',
      competencyId: step.competency_id,
      competencyName: name,
      title: `Rate yourself on ${name}`,
      lines: [
        `Nobody has rated you on ${name} yet, so ${step.required_proficiency > 0 ? `there is nothing to compare with the level your role needs (${step.required_proficiency})` : 'this page cannot say where you stand'}. Record your own view; it is kept separate from an assessor’s rating.`,
      ],
      course: null,
    }
  }

  const lines: string[] = []
  if (typeof step.measured_level === 'number' && typeof step.gap === 'number') {
    lines.push(`You are at ${levelText(step.measured_level)} of ${step.required_proficiency}, ${levelText(step.gap)} short.`)
  }
  if (step.items_below > 0) {
    lines.push(`${step.items_below === 1 ? 'One specific item sits' : `${step.items_below} specific items sit`} below the level you need.`)
  }

  const course = step.course
  const grown = 'update your self-rating if you have grown'
  if (course?.state === 'assigned') {
    const due = dateText(course.due_date)
    lines.push(`Your course for this is “${course.course_name}”${due ? `, due ${due}` : ''}.`)
  } else if (course?.state === 'linked') {
    lines.push(`A course covers this (“${course.course_name}”), but it has not been assigned to you yet. Ask your manager or HR to assign it, or ${grown}.`)
  } else {
    lines.push(`No course is linked yet, so ask your manager or HR what to do next, or ${grown}.`)
  }

  return {
    kind: 'gap',
    competencyId: step.competency_id,
    competencyName: name,
    title: `Close the gap in ${name}`,
    lines,
    course: course?.state === 'assigned' ? { courseId: course.course_id, name: course.course_name } : null,
  }
}

/* ============================== coming up ============================== */

export interface UpSummary {
  lines: string[]
  /** A real place on this page to go to; null when there is nowhere to send the person. */
  action: 'go-to-assessment' | null
}

export function assessmentUp(result: MyTestResult): UpSummary {
  if (!result.test) return { lines: ['No assessment has been published for your job role yet.'], action: null }
  const title = result.test.title
  if (!result.total) return { lines: [`“${title}” has no questions yet.`], action: null }
  if (result.submitted) return { lines: [`You have answered every question in “${title}”.`], action: null }
  return { lines: [`“${title}”: ${result.answered} of ${result.total} questions answered.`], action: 'go-to-assessment' }
}

const CERTIFICATE_LINES = 3

export interface CertificatesUp {
  lines: string[]
  /** How many more than the lines shown. */
  more: number
}

export function certificatesUp(items: MyCertificationItem[], windowDays: number): CertificatesUp {
  const soon = items
    .filter((c) => isInsideWindow(c.days_to_expiry, windowDays))
    .sort((a, b) => (a.days_to_expiry ?? 0) - (b.days_to_expiry ?? 0))
  const expired = items.filter((c) => typeof c.days_to_expiry === 'number' && c.days_to_expiry < 0).length

  if (soon.length === 0) {
    const none = `None expire in the next ${windowDays} days.`
    return { lines: [expired > 0 ? `${none} ${expired === 1 ? '1 has' : `${expired} have`} already expired.` : none], more: 0 }
  }

  const lines = soon.slice(0, CERTIFICATE_LINES).map((c) => {
    const days = c.days_to_expiry as number
    const when = days === 0 ? 'expires today' : days === 1 ? 'expires tomorrow' : `expires in ${days} days`
    const on = dateText(c.expiry_date)
    return `${c.name ?? 'A certificate'} ${when}${on ? ` (${on})` : ''}.`
  })
  return { lines, more: Math.max(0, soon.length - CERTIFICATE_LINES) }
}

/**
 * P2 (7 Dec 2026, owner: "hide empty boxes when the role has no requirements"). A Coming up part is EMPTY when it has nothing to tell the person: no assessment published, no certificate
 * inside the window and none lapsed, no plan at all. The page asks these only for a role with no requirements; a part that is still loading or failed is never asked (that is a loading
 * problem, not "nothing").
 */
export const assessmentIsEmpty = (result: MyTestResult): boolean => !result.test
export const certificatesAreEmpty = (items: MyCertificationItem[], windowDays: number): boolean =>
  !items.some((c) => isInsideWindow(c.days_to_expiry, windowDays) || (typeof c.days_to_expiry === 'number' && c.days_to_expiry < 0))
export const plansAreEmpty = (plans: EmployeeDevelopmentPlan[]): boolean => plans.length === 0

/**
 * P2, the panels the SCREEN mounts under the view (self-rating, assessment, progress). They are asked to hide when they have loaded and are empty ONLY on the ready page of a role with no
 * requirements. Every other state keeps them as they are: a published assessment must survive a failed, gated or role-less gap (cm-my-capability-screen.tsx says why).
 */
export const hidesEmptyPanels = (state: string, gap: { competencies?: unknown[] } | null): boolean => state === 'ready' && (gap?.competencies ?? []).length === 0

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "23 Nov 2026" (how the plan list sends dates) or "2026-11-23" -> that day at local midnight; null when it is neither. */
export function parseDay(value: string | null | undefined): Date | null {
  const s = String(value ?? '').trim()
  const long = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(s)
  if (long) {
    const month = MONTHS.indexOf(long[2].toLowerCase())
    if (month >= 0) return new Date(Number(long[3]), month, Number(long[1]))
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
  return null
}

export function planUp(plans: EmployeeDevelopmentPlan[], now: Date): { lines: string[] } {
  if (plans.length === 0) return { lines: ['No plan yet. Ask your manager to start one from your gap.'] }

  const open = plans.filter((p) => p.status !== 'completed')
  if (open.length === 0) return { lines: [`Your plan “${plans[0].title}” is complete.`] }

  const plan = open[0]
  const due = parseDay(plan.due_date)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const past = plan.status === 'overdue' || (due !== null && due.getTime() < today.getTime())
  const dueText = plan.due_date ? `, due ${plan.due_date}${past ? ' (past its due date)' : ''}` : past ? ' (past its due date)' : ''
  const held = plan.status === 'on_hold' ? 'On hold. ' : ''

  const lines = [`${held}“${plan.title}”: ${plan.progress}% done${dueText}.`]
  if (open.length > 1) lines.push(`${open.length - 1} other open ${open.length - 1 === 1 ? 'plan' : 'plans'}.`)
  return { lines }
}

/* ============================== the levels ============================== */

/** The five levels and the organisation's words for them: [{ level: 1, name: 'Awareness' }, ...]. A missing word falls back to the default, never to a bare number. */
export function levelLegend(names: Record<number, string> | null | undefined): { level: number; name: string }[] {
  return ENGINE_LEVELS.map((level) => ({ level, name: names?.[level] || DEFAULT_LEVEL_NAMES[level] }))
}
