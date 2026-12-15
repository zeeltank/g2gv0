/**
 * Small pieces of wording that more than one Workflows screen needs, so "1 person" and "2 people" are decided once.
 *
 * Pure. Tested in lib/automation/words.test.ts.
 */

/** A whole number the way a person reads it: 1,204. */
export function formatCount(n: number): string {
  return new Intl.NumberFormat('en').format(n)
}

/** "1 run", "2 runs", "1,204 runs". `many` defaults to the singular with an s. */
export function countOf(n: number, one: string, many: string = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`
}

/** "a", "a and b", "a, b and c". */
export function joinWithAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`

  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * What a step or a run reached: "Reached 12 people". Null for none, because "Reached 0 people" next to a step that only waited reads as a failure it was not.
 *
 * `records_affected` counts what the step touched, and for the steps that exist today (a notice, a task, an enrolment) that is people, which is how the screen says it.
 */
export function reachedWords(records: number | null | undefined): string | null {
  if (records === null || records === undefined || !Number.isFinite(records) || records <= 0) return null

  return `Reached ${records === 1 ? '1 person' : `${formatCount(records)} people`}`
}

/**
 * "5 done, 1 failed in the last 7 days": only the parts that are not zero, in the order a reader looks for them. `other` is every run that neither finished nor failed
 * (skipped, missed, cancelled, still going), so it is worded as "other" and not guessed at.
 *
 * "In the last 7 days" and not "this week": the server counts the runs created in the last 7 times 24 hours (AutomationQuery::rows), and a week on a calendar starts on a
 * day of its own.
 */
export function weekWords(week: { done: number; failed: number; other: number }): string {
  const parts: string[] = []
  if (week.done > 0) parts.push(`${formatCount(week.done)} done`)
  if (week.failed > 0) parts.push(`${formatCount(week.failed)} failed`)
  if (week.other > 0) parts.push(`${formatCount(week.other)} other`)

  return parts.length === 0 ? 'No runs in the last 7 days' : `${parts.join(', ')} in the last 7 days`
}
