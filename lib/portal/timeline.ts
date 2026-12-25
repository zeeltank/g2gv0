/**
 * THE CUSTOMER'S GANTT AS NUMBERS: what each step is drawn as, the go-live marks and the days the chart spans, from the fields the portal API sends. Pure (no screen, no clock: `today` is
 * passed in). The day arithmetic is the one the team's own Gantt uses (lib/gantt), so a date lands on the same day in both.
 *
 * NOTHING IS INVENTED. A step is a bar only when the plan gives it a start and a due date; with one date it is a single mark; with none it is listed and not drawn. A step is late only while the
 * product is still being set up, it is not done, and its due date has passed.
 */
import { formatDay, parseDay, type Day } from '@/lib/gantt/dates'
import { formatDate, flag, plural } from './format'
import { STEP_LABEL } from './product'
import type { Flag, Id, StepState } from './types'

export interface PlanStepSource {
  id: Id
  title: string
  note: string | null
  state: StepState
  /** Absent from an older answer: the step is then drawn from its due date alone. */
  startDate?: string | null
  dueDate: string | null
  doneOn: string | null
  needsYou: Flag
}

export interface PlanSource {
  status: string
  startDate: string | null
  promisedDate: string | null
  targetDate: string | null
  wentLiveOn: string | null
  steps?: PlanStepSource[]
}

export type MarkKind = 'bar' | 'date' | 'none'

export interface PlanRow {
  id: string
  title: string
  note: string | null
  state: StepState
  needsYou: boolean
  mark: MarkKind
  start: Day | null
  end: Day | null
  doneOn: Day | null
  /** Whole days past the due date while it is not done; 0 = not late. */
  lateDays: number
}

export interface PlanMilestone {
  kind: 'go-live' | 'promised'
  label: string
  day: Day
}

export interface Plan {
  rows: PlanRow[]
  milestones: PlanMilestone[]
  /** The first and the last day the chart draws, with a little room on both sides. */
  first: Day
  last: Day
  today: Day
}

/** A plan longer than this is a mistake in a date (a year typed as 2207), not a plan: the steps are listed and not drawn. */
export const MAX_PLAN_DAYS = 3650
/** Today is drawn with the plan only when it is near it: a plan that starts next year is not stretched back to today. */
const TODAY_REACH_DAYS = 90
const LEAD_DAYS = 2
const TRAIL_DAYS = 4

/** The day of a date or a date-time, or null. */
const dayOf = (value: string | null | undefined): Day | null => (value ? parseDay(value.slice(0, 10)) : null)

function milestonesOf(source: PlanSource): PlanMilestone[] {
  if (source.status === 'cancelled') return []
  if (source.status === 'live') {
    const went = dayOf(source.wentLiveOn)
    return went === null ? [] : [{ kind: 'go-live', label: 'Went live', day: went }]
  }
  const promised = dayOf(source.promisedDate)
  const expected = dayOf(source.targetDate) ?? promised
  if (expected === null) return []
  const marks: PlanMilestone[] = [{ kind: 'go-live', label: 'Go live', day: expected }]
  // The promised date stays on the chart beside the current one, the way it stays in the words above it.
  if (promised !== null && promised !== expected) marks.push({ kind: 'promised', label: 'Promised', day: promised })
  return marks
}

/** The plan to draw, or null when no step has a date (the list of steps says everything there is to say). */
export function buildPlan(source: PlanSource, today: Day): Plan | null {
  const open = source.status !== 'live' && source.status !== 'cancelled'
  const rows = (source.steps ?? []).map((step): PlanRow => {
    const doneOn = dayOf(step.doneOn)
    const end = dayOf(step.dueDate) ?? (step.state === 'done' ? doneOn : null)
    const begin = dayOf(step.startDate)
    const start = begin !== null && end !== null && begin <= end ? begin : null
    return {
      id: String(step.id),
      title: step.title,
      note: step.note,
      state: step.state,
      needsYou: flag(step.needsYou) && step.state !== 'done',
      mark: end === null ? 'none' : start === null ? 'date' : 'bar',
      start,
      end,
      doneOn,
      lateDays: open && step.state !== 'done' && end !== null && end < today ? today - end : 0,
    }
  })
  if (!rows.some((row) => row.mark !== 'none')) return null

  const milestones = milestonesOf(source)
  const dated = [
    ...rows.flatMap((row) => [row.start, row.end]),
    ...milestones.map((mark) => mark.day),
    dayOf(source.startDate),
  ].filter((day): day is Day => day !== null)
  let first = Math.min(...dated)
  let last = Math.max(...dated)
  if (open && today >= first - TODAY_REACH_DAYS && today <= last + TODAY_REACH_DAYS) {
    first = Math.min(first, today)
    last = Math.max(last, today)
  }
  first -= LEAD_DAYS
  last += TRAIL_DAYS
  if (last - first + 1 > MAX_PLAN_DAYS) return null
  return { rows, milestones, first, last, today }
}

export const dayText = (day: Day): string => formatDate(formatDay(day))

/** When a step is: "Planned 5 Jan to 9 Jan 2027", "Due 9 Jan 2027", "Done on 9 Jan 2027" or "No date yet". */
export function datesText(row: PlanRow): string {
  if (row.end === null) return 'No date yet'
  if (row.start !== null && row.start !== row.end) return `Planned ${dayText(row.start)} to ${dayText(row.end)}`
  if (row.state === 'done' && row.doneOn === row.end) return `Done on ${dayText(row.end)}`
  return `Due ${dayText(row.end)}`
}

/** Everything a bar says, in words, for someone who does not see it. */
export function rowSentence(row: PlanRow): string {
  return [
    row.title,
    STEP_LABEL[row.state],
    datesText(row),
    row.lateDays > 0 ? `${plural(row.lateDays, 'day')} late` : null,
    row.needsYou ? 'Needs you' : null,
  ]
    .filter(Boolean)
    .join(', ')
}
