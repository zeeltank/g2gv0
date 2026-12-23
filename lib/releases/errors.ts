/**
 * How the Releases screen reads a failure: which ones mean "this part of the product is not there right now", which one means somebody else saved first, and what sentence a person
 * gets. The server's own sentence is used when it says something a person can act on (a refused field, a stale revision); a failure of the server itself, or of the connection, is
 * never shown as the technical text it arrives as.
 */
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'

export const UNAVAILABLE_TEXT = 'Releases are not available right now'

/** The HTTP status of a failed call, or null when there was none (no connection, or something that is not an API answer). */
export const statusOf = (error: unknown): number | null => (error instanceof PlatformApiError ? error.status : null)

export const isNotFound = (error: unknown): boolean => statusOf(error) === 404

/** Somebody else saved the release after this form read it (409). */
export const isConflict = (error: unknown): boolean => statusOf(error) === 409

/**
 * The part of the product is not there: no connection, no such route (the screen was deployed before its backend, or the other way round: 404) or a gateway that has no answer yet
 * (502, 503, 504). Reading again later may help, and the screen says so without naming a code.
 */
export function isUnavailable(error: unknown): boolean {
  const status = statusOf(error)

  return status === null || status === 404 || status === 502 || status === 503 || status === 504
}

/** The sentence for a person: the server's own when it is something to act on, otherwise `fallback`. */
export function sentenceOf(error: unknown, fallback: string): string {
  const status = statusOf(error)

  if (status === null || status >= 500) return fallback

  return describePlatformError(error, fallback) || fallback
}

/** A refused save, field by field, in the shape the editor reads (`title`, `items.2.refs`, ...): the server's first message for each. */
export function fieldErrorsOf(error: unknown): Record<string, string[]> {
  return error instanceof PlatformApiError ? error.fieldErrors : {}
}
