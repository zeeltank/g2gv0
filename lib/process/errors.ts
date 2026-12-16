/**
 * What a refusal from the Process builder API means to a screen.
 *
 * The server answers in sentences and the screens show them (`describePlatformError` lifts the first field error ahead of the generic message). What a screen also needs is
 * to tell three refusals apart, because each one is handled differently: someone else saved first (409, offer a reload), no right to this (403, say so and stop asking),
 * and no such thing (404, it was deleted or belongs to another organisation).
 */

import { PlatformApiError, describePlatformError } from '@/lib/platform/client'

/** The sentence the contract gives for a save that lost the race (CONTRACT section 5). */
export const STALE_SENTENCE = 'Somebody saved this process after you opened it.'

export function statusOf(cause: unknown): number | null {
  return cause instanceof PlatformApiError ? cause.status : null
}

export const isStale = (cause: unknown): boolean => statusOf(cause) === 409
export const isDenied = (cause: unknown): boolean => statusOf(cause) === 403
export const isGone = (cause: unknown): boolean => statusOf(cause) === 404

/** What to say about a stale save: the server's own sentence when it sent one, the contract's otherwise. */
export function staleMessage(cause: unknown): string {
  const said = cause instanceof PlatformApiError ? cause.message.trim() : ''
  // The transport writes "The request failed (409)." when the server sent no sentence; that says nothing a person can use.
  const useful = said !== '' && !/^The request failed/i.test(said)

  return useful ? said : STALE_SENTENCE
}

/**
 * The sentence for a person. The server's own sentence wins; where it sends field errors beside it (`errors: {name: [...]}`) the first of those is lifted ahead of it, as the
 * transport does. A refusal that lists what else could be done (the ways a decision may go: `errors: ["Approved", "Rejected"]`) has no field errors at all: that list is not the
 * sentence, and showing its first word in place of the sentence would tell a person "Approved" when they were refused.
 */
export function messageOf(cause: unknown, fallback: string): string {
  if (cause instanceof PlatformApiError && Array.isArray(cause.fieldErrors)) return cause.message.trim() || fallback

  return describePlatformError(cause, fallback)
}
