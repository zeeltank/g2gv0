/**
 * The target shares of a calibration session: how many of every hundred people each rating should reach.
 *
 * The rule is the server's (PerformanceCalibrationController, contract C2 of 24 Dec 2026): every share is a number from 0 to 100, and the five add up to 100 (a difference under
 * 0.01 is allowed). The session form checks it before it sends anything, in the server's own two sentences, so a person is told on the spot and the same words come back from the
 * server if it ever disagrees. A box left empty is 0, which is what the form has always sent for it.
 *
 * Plain functions on the text of the boxes, so the rule is tested without a screen.
 */

/** What the five shares must add up to. */
export const SHARE_TOTAL = 100

/** The server's sentence for a share that is not a number from 0 to 100. */
export const SHARE_RANGE_SENTENCE = 'Each share must be a number between 0 and 100.'

/** Parts of a million, so the comparison with 0.01 never depends on how a decimal is rounded in floating point. */
const MICRO = 1_000_000

/** The difference from 100 that is still allowed: under 0.01, in millionths. */
const TOLERANCE = 10_000

/** The number a box holds: 0 when it is empty, null when it is not a finite number. */
export function shareValue(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return 0
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/** The five boxes added up (a box that is not a number counts as 0 here: the range rule names it), without floating point noise: 0.1 + 0.2 is 0.3. */
export function sharesTotal(boxes: string[]): number {
  const sum = boxes.reduce((total, box) => total + (shareValue(box) ?? 0), 0)
  return Math.round(sum * MICRO) / MICRO
}

/** A number with at most two decimals and no trailing zeros, as the server writes a total: 95, 99.9, 99.56. */
export function formatShare(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** The server's sentence for a total that is not 100, with the total they do add up to. */
export function shareTotalSentence(total: number): string {
  return `The shares must add up to 100. They add up to ${formatShare(total)}.`
}

/** null when the shares are acceptable, otherwise the sentence to show. A share outside 0 to 100 is named before the total is looked at. */
export function sharesProblem(boxes: string[]): string | null {
  for (const box of boxes) {
    const value = shareValue(box)
    if (value === null || value < 0 || value > 100) return SHARE_RANGE_SENTENCE
  }
  const total = sharesTotal(boxes)
  return Math.abs(Math.round(total * MICRO) - SHARE_TOTAL * MICRO) < TOLERANCE ? null : shareTotalSentence(total)
}
