/** The sentence shown for a failed request in the Social Media Publishing workspace. Plain words, no status codes, and the server's own sentence whenever it gave one. */
import { ApiError } from '@/services/core'

const NETWORK = /failed to fetch|networkerror|load failed|network request failed/i

/** A message the API client made up from a bare status ("API Error: 500 Internal Server Error"): not something to show a person. */
function isGeneric(message: string): boolean {
  return /^API Error: \d{3}/.test(message)
}

/**
 * Every rule a refused post breaks. The server's own `message` carries only the first one and lists them all in `violations`; `ApiError` does not keep that list yet, so it is read
 * here if it is there (a request to keep it is in the track's report). Until then this returns nothing and the first sentence is shown, as before.
 */
function violationSentences(reason: ApiError): string[] {
  const list = (reason as unknown as { violations?: unknown }).violations
  if (!Array.isArray(list)) return []
  const sentences = list.map((entry) => (entry && typeof (entry as { message?: unknown }).message === 'string' ? (entry as { message: string }).message.trim() : '')).filter(Boolean)
  return Array.from(new Set(sentences))
}

export function errorSentence(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError) {
    const reasons = violationSentences(reason)
    if (reasons.length > 1) return reasons.join(' ')
    if (reason.message && !isGeneric(reason.message)) return reason.fullMessage
    if (reason.status >= 500) return 'The server had a problem. Please try again in a moment.'
    if (reason.status === 401) return 'Your session has ended. Please sign in again.'
    return fallback
  }
  if (reason instanceof TypeError && NETWORK.test(reason.message)) return 'Could not reach the server. Check your connection and try again.'
  if (reason instanceof Error && reason.message) return reason.message
  return fallback
}

/** True when the server said this person may not use the screen at all (not when it refused one action). */
export function isAccessDenied(reason: unknown): boolean {
  return reason instanceof ApiError && reason.status === 403
}
