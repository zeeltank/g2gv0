/**
 * The numbers the Capability tab draws, with no screen in it (lib/organization/employee-skills-competencies-tab.test.ts).
 *
 * Nothing is averaged or invented. The key figures are COUNTS of the competency answer's own rows and chips (the headline of `competency-model.ts`), and the number of changes in the
 * history; the level bars print each level exactly as the server sent it and only turn a level into a length on a 1 to 5 scale; the trend counts the recorded changes by month
 * and by direction. The 0 to 100 score of the old Capability Progress card is not used (decision D12).
 */
import type { CompetencyGap, CompetencyGapRow } from '@/services/competency/gap'
import type { CapabilityChange } from '@/services/competency/capability-progress'
import { flaggedCompetencies, headlineOf, reachedText, rowStatusOf, type RowStatus } from './competency-model'

/* ── the four key figures ───────────────────────────────────────────────────────────────────────────────────────────────── */

export type CapabilityKpi = {
  id: 'assessed' | 'met' | 'below' | 'changes'
  label: string
  /** The figure as it is printed. */
  value: string
  /** What the figure counts, in a few words ("of 9 competencies"). */
  caption: string
  /** One short sentence for the hint button. */
  hint: string
  /** False when the figure could not be read (the history is still loading or was refused); the card then shows a dash and says why in its caption. */
  ready: boolean
}

/** Pluralises a count of one noun: `count(1, 'competency', 'competencies')` is "1 competency". */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Four counts, all from what the screen already holds: how many competencies have a level, how many meet their target, how many are below it (with how many of those are
 * mandatory), and how many rating changes are on record. `history` is null while it cannot be read.
 */
export function kpisOf(gap: CompetencyGap, history: ReadonlyArray<CapabilityChange> | null, historyProblem: string): CapabilityKpi[] {
  const flagged = flaggedCompetencies(gap)
  const rows = gap.competencies ?? []
  const headline = headlineOf(gap)
  const statuses = rows.map((row) => rowStatusOf(row, flagged))
  const assessed = rows.filter((row) => row.state !== 'unmeasured').length
  const below = statuses.filter((status) => status === 'gap' || status === 'mandatory_below').length

  return [
    {
      id: 'assessed', label: 'Assessed', value: String(assessed), caption: `of ${count(headline.required, 'competency', 'competencies')}`,
      hint: 'Competencies that have a level, from at least one rating.', ready: true,
    },
    {
      id: 'met', label: 'Meeting target', value: String(headline.met), caption: `of ${count(headline.required, 'competency', 'competencies')}`,
      hint: 'Competencies whose level has reached the level the role asks for.', ready: true,
    },
    {
      id: 'below', label: 'Below target', value: String(below),
      caption: headline.mandatoryBelow > 0 ? `${headline.mandatoryBelow} mandatory` : 'none mandatory',
      hint: 'Competencies measured and still short of the level the role asks for.', ready: true,
    },
    {
      id: 'changes', label: 'Changes recorded', value: history === null ? '—' : String(history.length), caption: history === null ? historyProblem : 'rating changes on record',
      hint: 'How many times a rating behind these competencies was set or changed.', ready: history !== null,
    },
  ]
}

/* ── current level against target ───────────────────────────────────────────────────────────────────────────────────────── */

/** How many competencies the bars draw before the list below takes over. */
export const MAX_BARS = 8

/** The scale: levels run from 1 to 5, so a bar is drawn on 0 to 5 and the target is a tick on it. */
export const SCALE_TOP = 5

export type LevelBar = {
  id: number
  name: string
  status: RowStatus
  /** The level as the server sent it and as it is printed ("2.8"); '' when nothing is measured, in which case there is no bar. */
  reachedText: string
  /** 0 to 1 along the scale, or null when nothing is measured (never drawn as a zero bar). */
  reached: number | null
  targetText: string
  /** 0 to 1 along the scale, or null when the role states no level. */
  target: number | null
}

const along = (level: number | null | undefined): number | null => (typeof level === 'number' && Number.isFinite(level) ? Math.min(Math.max(level, 0), SCALE_TOP) / SCALE_TOP : null)

/**
 * The competencies the bars show: a mandatory one below target first, then the largest shortfall the server states (its own `gap`), then the rest in the order the server gave.
 * At most `MAX_BARS`; `total` says how many there are, so the screen can say "Showing 8 of 12".
 */
export function levelBarsOf(gap: CompetencyGap): { bars: LevelBar[]; total: number } {
  const flagged = flaggedCompetencies(gap)
  const rows = gap.competencies ?? []
  const rank = (row: CompetencyGapRow) => (rowStatusOf(row, flagged) === 'mandatory_below' ? 0 : typeof row.gap === 'number' && row.gap > 0 ? 1 : 2)

  const ordered = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => rank(a.row) - rank(b.row) || (rank(a.row) === 2 ? 0 : (b.row.gap ?? 0) - (a.row.gap ?? 0)) || a.index - b.index)
    .map((entry) => entry.row)

  const bars = ordered.slice(0, MAX_BARS).map((row): LevelBar => ({
    id: row.competency_id,
    name: row.competency_name,
    status: rowStatusOf(row, flagged),
    reachedText: reachedText(row.measured_level),
    reached: along(row.measured_level),
    targetText: typeof row.required_proficiency === 'number' ? String(row.required_proficiency) : '',
    target: along(row.required_proficiency),
  }))
  return { bars, total: rows.length }
}

/** The words a screen reader gets for the bars, one sentence. */
export function levelBarsSummary(bars: ReadonlyArray<LevelBar>): string {
  if (bars.length === 0) return 'No competencies to compare.'
  return bars.map((bar) => `${bar.name}: ${bar.reachedText ? `level ${bar.reachedText}` : 'not assessed'}, target ${bar.targetText || 'not set'}`).join('. ') + '.'
}

/* ── how it changed over time ───────────────────────────────────────────────────────────────────────────────────────────── */

export type ChangeMonth = {
  /** "2026-12", the month the changes were recorded in. */
  key: string
  /** "Dec 2026". */
  label: string
  /** "Dec", or "Dec 2026" when the months run over more than one year. */
  short: string
  /** The first rating of an item: not a rise from nothing. */
  first: number
  raised: number
  lowered: number
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** How many months the trend draws, ending with the newest one that has a change. */
export const MAX_MONTHS = 12

const monthOf = (value: string | null | undefined): { year: number; month: number } | null => {
  const match = /^(\d{4})-(\d{2})/.exec(String(value ?? '').trim())
  if (!match) return null
  const month = Number(match[2])
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null
}

const keyOf = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`

/**
 * The recorded changes counted by the month they happened in, oldest first, with the months between the first and the last kept at zero so the time axis is honest. A change with
 * no readable date is not placed on it; it is counted in `undated`. Only the newest `MAX_MONTHS` months are drawn; `older` counts the changes before them.
 */
export function changesByMonth(history: ReadonlyArray<CapabilityChange> | null | undefined): { months: ChangeMonth[]; undated: number; older: number; counted: number } {
  const buckets = new Map<string, ChangeMonth>()
  let undated = 0
  let first: { year: number; month: number } | null = null
  let last: { year: number; month: number } | null = null

  for (const change of history ?? []) {
    const at = monthOf(change.changed_at)
    if (!at) { undated += 1; continue }
    const index = at.year * 12 + at.month
    if (!first || index < first.year * 12 + first.month) first = at
    if (!last || index > last.year * 12 + last.month) last = at
    const key = keyOf(at.year, at.month)
    const bucket = buckets.get(key) ?? { key, label: `${MONTHS[at.month - 1]} ${at.year}`, short: MONTHS[at.month - 1], first: 0, raised: 0, lowered: 0 }
    if (change.old_rating === null || change.old_rating === undefined) bucket.first += 1
    else if (Number(change.new_rating) > Number(change.old_rating)) bucket.raised += 1
    else if (Number(change.new_rating) < Number(change.old_rating)) bucket.lowered += 1
    buckets.set(key, bucket)
  }
  if (!first || !last) return { months: [], undated, older: 0, counted: 0 }

  const all: ChangeMonth[] = []
  for (let index = first.year * 12 + first.month; index <= last.year * 12 + last.month; index += 1) {
    const year = Math.floor((index - 1) / 12)
    const month = ((index - 1) % 12) + 1
    const key = keyOf(year, month)
    all.push(buckets.get(key) ?? { key, label: `${MONTHS[month - 1]} ${year}`, short: MONTHS[month - 1], first: 0, raised: 0, lowered: 0 })
  }

  const shown = all.slice(-MAX_MONTHS)
  const older = all.slice(0, all.length - shown.length).reduce((sum, month) => sum + month.first + month.raised + month.lowered, 0)
  const oneYear = new Set(shown.map((month) => month.key.slice(0, 4))).size === 1
  const months = oneYear ? shown : shown.map((month) => ({ ...month, short: month.label }))
  return { months, undated, older, counted: shown.reduce((sum, month) => sum + month.first + month.raised + month.lowered, 0) }
}

/** The words a screen reader gets for the trend. */
export function trendSummary(trend: ReturnType<typeof changesByMonth>): string {
  if (trend.months.length === 0) return 'No dated rating changes.'
  const sum = (pick: (month: ChangeMonth) => number) => trend.months.reduce((total, month) => total + pick(month), 0)
  const parts = [
    `${count(trend.counted, 'rating change', 'rating changes')} from ${trend.months[0].label} to ${trend.months[trend.months.length - 1].label}`,
    `${sum((month) => month.raised)} raised`, `${sum((month) => month.lowered)} lowered`, `${sum((month) => month.first)} first ${sum((month) => month.first) === 1 ? 'rating' : 'ratings'}`,
  ]
  return `${parts.join(', ')}.`
}
