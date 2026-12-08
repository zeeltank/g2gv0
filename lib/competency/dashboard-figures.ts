import type {
  CapabilityByCenter, CapabilityHealth, CapabilityTopGap, CommandCenterData, CommandCenterProgressRing, CommandCenterSummaryTile, CommandCenterWorkQueue,
} from '@/services/competency/command-center'
import { nextActions, plural, readiness } from '@/lib/competency/dashboard-actions'

/**
 * THE WORDS AND NUMBERS ON THE REDESIGNED DASHBOARD, with no screen in the way (so each rule can be tested on its own).
 *
 * Nothing here is invented or estimated: every figure is a count the server already sent (CommandCenterService), and the only arithmetic is a percentage of a count shown
 * beside that count. The one-sentence summary at the top of the page is BUILT from those counts by headline(), not written by a model, so it is always true.
 *
 * Copy: sentence case, plain words, singular and plural agreeing, no exclamation marks.
 */

const nf = (n: number) => n.toLocaleString()

/**
 * A share as a whole percent. A part is never rounded UP to 100 (99 means "nearly, not all"), and something that exists is never shown as 0.
 */
export function wholePercent(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0
  if (part >= whole) return 100
  return Math.min(99, Math.max(1, Math.round((part / whole) * 100)))
}

/* ---- the page in one sentence ---- */

/**
 * "62% of 412 role requirements are met. 41% of the ratings behind this were given by an assessor or a test. 3 things need you."
 * Null when there is nothing to say (the capability block could not be measured, or nobody is in view): the page then shows its own explanation instead.
 */
export function headline(h: CapabilityHealth | null, attention: number): string | null {
  if (!h || h.people.in_scope === 0) return null

  const { requirements: r, evidence: e } = h
  const parts: string[] = []

  if (r.total === 0) {
    parts.push('No role requirements are set yet, so nobody can be measured.')
  } else {
    parts.push(`${wholePercent(r.met, r.total)}% of ${nf(r.total)} role ${plural(r.total, 'requirement is', 'requirements are')} met.`)
    parts.push(
      e.ratings > 0
        ? `${wholePercent(e.assessor_rated, e.ratings)}% of the ratings behind this were given by an assessor or a test.`
        : 'Nobody has been rated yet.',
    )
  }

  parts.push(attention > 0 ? `${nf(attention)} ${plural(attention, 'thing needs', 'things need')} you.` : 'Nothing needs your attention.')
  return parts.join(' ')
}

/* ---- are we ready? ---- */

export interface ReadyFigure {
  /** "62%", or "—" when there are no requirements to meet. */
  value: string
  label: string
  /** The sentences under the bar, joined. */
  caption: string
  /** The same sentences, one per line. */
  lines: string[]
}

export function readyFigure(h: CapabilityHealth): ReadyFigure {
  const r = readiness(h)
  const total = h.requirements.total
  const people = h.people

  const lines: string[] = []
  if (people.assessable > 0) {
    lines.push(`${nf(people.meeting_all)} of ${nf(people.assessable)} ${plural(people.assessable, 'person who can', 'people who can')} be assessed ${plural(people.meeting_all, 'meets', 'meet')} every requirement.`)
  }
  if (h.requirements.unmeasured > 0) {
    lines.push(`${nf(h.requirements.unmeasured)} role ${plural(h.requirements.unmeasured, 'requirement has', 'requirements have')} not been rated yet.`)
  }
  lines.push(...r.lines)

  return {
    value: total > 0 ? `${wholePercent(h.requirements.met, total)}%` : '—',
    label: total > 0 ? 'of role requirements are met' : 'no role requirements are set yet',
    caption: lines.join(' '),
    lines,
  }
}

/** The trust bar's parts: ratings given by an assessor or a test, ratings people gave themselves, and any rating that is neither. */
export function trustSegments(h: CapabilityHealth) {
  const e = h.evidence
  const other = Math.max(0, e.ratings - e.assessor_rated - e.self_reported)
  return {
    total: e.ratings,
    segments: [
      { key: 'checked', label: 'Given by an assessor or a test', value: e.assessor_rated, fill: 'solid' as const },
      { key: 'self', label: 'Self-ratings, not yet checked', value: e.self_reported, fill: 'striped' as const },
      ...(other > 0 ? [{ key: 'other', label: 'Other', value: other, fill: 'plain' as const }] : []),
    ],
    notRated: h.requirements.unmeasured,
  }
}

/* ---- do these next ---- */

export type DoNextTarget = 'plans' | 'assessments' | 'credentials' | 'gapInbox' | 'requirements'

export interface DoNextItem {
  key: string
  title: string
  detail?: string
  target: DoNextTarget
}

export interface DoNext {
  /** The first few things to do, numbered on the page. */
  now: DoNextItem[]
  /** Everything else that is open, one line each. */
  later: DoNextItem[]
  /** How many things need a person (an open assessment is information, not a task, so it is not counted). */
  attention: number
}

const MOST_NOW = 3

const queue = (queues: CommandCenterWorkQueue[], key: string) => queues.find((q) => q.key === key)?.count ?? 0

/**
 * The order is by how late or how permanent the cost of waiting is: plans already overdue, work waiting on a reviewer, plans waiting on this person, credentials about to lapse,
 * then the capability recommendations (levels, first ratings, verification, a course), then gaps waiting for a course. Only things with a count above zero are listed.
 * "Expires soon" is the server's 90-day window (CertificationCompliance::EXPIRING_WINDOW_DAYS); the number is not repeated here so the two can never disagree.
 */
export function doNext(data: Pick<CommandCenterData, 'work_queues' | 'capability'>): DoNext {
  const q = data.work_queues
  const ordered: DoNextItem[] = []

  const overdue = queue(q, 'overdue_plans')
  if (overdue > 0) {
    ordered.push({ key: 'overdue_plans', title: `${nf(overdue)} development ${plural(overdue, 'plan is', 'plans are')} overdue`, detail: 'The due date has passed and they are not finished.', target: 'plans' })
  }

  const reviews = queue(q, 'pending_reviews')
  if (reviews > 0) {
    ordered.push({ key: 'pending_reviews', title: `${nf(reviews)} ${plural(reviews, 'assessment is', 'assessments are')} waiting for review`, detail: 'Submitted and waiting for a reviewer.', target: 'assessments' })
  }

  const approvals = queue(q, 'my_approvals')
  if (approvals > 0) {
    ordered.push({ key: 'my_approvals', title: `${nf(approvals)} ${plural(approvals, 'plan is', 'plans are')} waiting for your approval`, detail: 'You are the named approver.', target: 'plans' })
  }

  const expiring = queue(q, 'expiring_certifications')
  if (expiring > 0) {
    ordered.push({ key: 'expiring_certifications', title: `${nf(expiring)} ${plural(expiring, 'credential expires', 'credentials expire')} soon`, detail: 'Renew before they lapse.', target: 'credentials' })
  }

  if (data.capability) {
    for (const a of nextActions(data.capability)) {
      ordered.push({ key: `next_${a.key}`, title: a.title, detail: a.why, target: a.to })
    }
  }

  const gaps = queue(q, 'capability_gaps')
  if (gaps > 0) {
    ordered.push({ key: 'capability_gaps', title: `${nf(gaps)} ${plural(gaps, 'gap needs', 'gaps need')} a course`, detail: 'A course has been requested to close a gap.', target: 'gapInbox' })
  }

  const open = queue(q, 'open_assessments')
  const later = ordered.slice(MOST_NOW)
  if (open > 0) {
    later.push({ key: 'open_assessments', title: `${nf(open)} open ${plural(open, 'assessment', 'assessments')}`, target: 'assessments' })
  }

  return { now: ordered.slice(0, MOST_NOW), later, attention: ordered.length }
}

/* ---- where the gaps are ---- */

export interface GapRowFigure {
  key: string
  label: string
  value: number
  valueLabel: string
  detail: string
  hasCourse: boolean
  ariaLabel: string
}

export function gapRows(gaps: CapabilityTopGap[]): GapRowFigure[] {
  return gaps.map((g) => {
    const needs = g.required !== null ? `Needs level ${g.required}` : 'No level set'
    const bits = [needs + (g.mandatory ? ', mandatory' : '')]
    if (g.people_unmeasured > 0) bits.push(`${nf(g.people_unmeasured)} not rated`)
    bits.push(g.has_course ? 'course linked' : 'no course yet')

    return {
      key: String(g.competency_id),
      label: g.name,
      value: g.people_below,
      valueLabel: `${nf(g.people_below)} below`,
      detail: bits.join(' · '),
      hasCourse: g.has_course,
      ariaLabel: `${g.name}: ${nf(g.people_below)} ${plural(g.people_below, 'person is', 'people are')} below the level. ${g.has_course ? 'Open assignments' : 'Open the gap inbox'}`,
    }
  })
}

/** "Showing the 5 biggest of 38 gaps." Only when the server says how many there are in all (an older server does not, and the sentence is then left out). */
export function gapsNote(h: CapabilityHealth): string | undefined {
  const total = h.top_gaps_total
  if (typeof total !== 'number' || total <= h.top_gaps.length) return undefined
  return `Showing the ${nf(h.top_gaps.length)} biggest of ${nf(total)} gaps.`
}

/* ---- by centre ---- */

export interface CenterRowFigure {
  key: string
  /** The Center id as the filter value; null for "no center", which cannot be a filter. */
  centerId: string | null
  label: string
  value: number
  valueLabel: string
  detail: string
}

export function centerRows(rows: CapabilityByCenter[]): CenterRowFigure[] {
  return rows.map((r) => {
    const pct = wholePercent(r.meeting_all, r.assessable)
    return {
      key: r.center_id === null ? 'none' : String(r.center_id),
      centerId: r.center_id === null ? null : String(r.center_id),
      label: r.center,
      value: pct,
      valueLabel: r.assessable > 0 ? `${pct}%` : 'Not assessed',
      detail: r.assessable > 0
        ? `${nf(r.meeting_all)} of ${nf(r.assessable)} assessed ${plural(r.assessable, 'person meets', 'people meet')} every requirement · ${nf(r.people)} ${plural(r.people, 'person', 'people')}`
        : `${nf(r.people)} ${plural(r.people, 'person', 'people')}, none can be assessed yet`,
    }
  })
}

/* ---- progress ---- */

/** The server's titles are Title Case ("Role Mapping Completion"); the dashboard says it in plain sentence case. */
const PROGRESS_LABELS: Record<string, string> = {
  role_mapping: 'Job roles mapped',
  assessment: 'Assessments completed',
  certification: 'Credentials valid',
  development: 'Development plans completed',
}

export interface ProgressFigure {
  key: string
  label: string
  /** null = nothing to measure yet. */
  percent: number | null
  detail: string
}

export function progressRows(progress: CommandCenterProgressRing[]): ProgressFigure[] {
  return progress.map((p) => ({
    key: p.key,
    label: PROGRESS_LABELS[p.key] ?? p.title,
    percent: p.percent !== null && p.total > 0 ? Math.round(p.percent) : null,
    detail: `${nf(p.current)} of ${nf(p.total)}`,
  }))
}

/* ---- library at a glance ---- */

const GLANCE_WORDS: Record<string, [string, string]> = {
  competencies: ['competency', 'competencies'],
  frameworks: ['active framework', 'active frameworks'],
  assessments: ['active assessment', 'active assessments'],
  certifications: ['valid credential', 'valid credentials'],
  development_plans: ['active development plan', 'active development plans'],
}

export interface GlanceFigure {
  key: string
  value: string
  label: string
}

export function glance(summary: CommandCenterSummaryTile[]): GlanceFigure[] {
  return summary.map((tile) => {
    if (tile.key === 'roles_mapped') {
      const total = tile.total ?? tile.value
      return { key: tile.key, value: nf(tile.value), label: `of ${nf(total)} job ${plural(total, 'role', 'roles')} mapped` }
    }
    const words = GLANCE_WORDS[tile.key]
    return {
      key: tile.key,
      value: nf(tile.value),
      label: words ? plural(tile.value, words[0], words[1]) : tile.label.toLowerCase(),
    }
  })
}
