/**
 * What to tell a person when a request failed (S5, Team Learning and Sessions).
 *
 * The API client turns a Laravel refusal into an ApiError that carries the server's own sentence (`message`), an optional `detail` and, for a 422, the
 * per-field `errors`. Screens kept only `.message`, so a 422 read "The given data was invalid." while the server had already said which field was wrong,
 * and a 5xx with no JSON body read "API Error: 500 Internal Server Error". These helpers pick the most specific sentence the server gave and fall back to
 * the screen's own words only when it gave none.
 *
 * Duck-typed on purpose: nothing here imports the API client, so the rules are testable without a browser or a network.
 */

interface ApiErrorShape {
  message?: unknown
  status?: unknown
  errors?: unknown
  detail?: unknown
}

/** The transport's own placeholder when the body was not JSON ("API Error: 502 Bad Gateway"): not a sentence for a person. */
const TRANSPORT_PLACEHOLDER = /^API Error: \d{3}/

/** The HTTP status of a failed request, or null when the error did not come from one (a dropped connection, a thrown string). */
export function errorStatus(error: unknown): number | null {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = Number((error as ApiErrorShape).status)
    return Number.isFinite(status) && status > 0 ? status : null
  }
  return null
}

/** The first per-field message of a 422, if the server sent any. */
function firstFieldMessage(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null

  for (const value of Object.values(errors as Record<string, unknown>)) {
    const first = Array.isArray(value) ? value[0] : value
    if (typeof first === 'string' && first.trim()) return first.trim()
  }

  return null
}

/**
 * The sentence to show: the first field message of a 422, else the server's message (with its `detail` when it gave one), else `fallback`.
 */
export function errorText(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const { errors, message, detail } = error as ApiErrorShape

    const field = firstFieldMessage(errors)
    if (field) return field

    if (typeof message === 'string' && message.trim() && !TRANSPORT_PLACEHOLDER.test(message.trim())) {
      const sentence = message.trim()
      return typeof detail === 'string' && detail.trim() ? `${sentence} ${detail.trim()}` : sentence
    }
  }

  return fallback
}
