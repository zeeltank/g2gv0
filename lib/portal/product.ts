/** The questions a customer asks about something they bought, answered from the fields the API sends. */
import { daysBetween } from './format'
import type { ProductSummary, StepState } from './types'

/** The word for each state of a step, the same in the list, on the timeline and to a screen reader. */
export const STEP_LABEL: Record<StepState, string> = {
  done: 'Done',
  in_progress: 'Happening now',
  on_hold: 'On hold',
  upcoming: 'Coming up',
}

export type ReadyStory =
  | { kind: 'live'; date: string | null }
  | { kind: 'cancelled' }
  /** No date yet: setup has not started. */
  | { kind: 'unknown' }
  | { kind: 'date'; date: string }
  | { kind: 'moved'; promised: string; expected: string; days: number }

export const productTitle = (product: Pick<ProductSummary, 'productName'>): string => product.productName?.trim() || 'Your product'

/** "When will it be ready?" The promised date is never dropped when the current date is different. */
export function readyStory(
  product: Pick<ProductSummary, 'status' | 'promisedDate' | 'targetDate' | 'wentLiveOn'>,
): ReadyStory {
  if (product.status === 'live') return { kind: 'live', date: product.wentLiveOn }
  if (product.status === 'cancelled') return { kind: 'cancelled' }
  const expected = product.targetDate ?? product.promisedDate
  if (!expected) return { kind: 'unknown' }
  const promised = product.promisedDate
  // Compared by day, so the same date written with and without a time is not "moved".
  if (promised && promised.slice(0, 10) !== expected.slice(0, 10)) {
    return { kind: 'moved', promised, expected, days: daysBetween(promised, expected) }
  }
  return { kind: 'date', date: expected }
}
