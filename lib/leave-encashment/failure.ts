/**
 * Leave encashment: what went wrong, as a sentence. Pure.
 *
 * A person never reads a status code or the name of an error. A refusal the server wrote in words (422: "You can cash in up to 5 days.", or a locked payroll month) is shown as
 * the server wrote it; everything else ("you are signed out", "no access", "not found", "too fast", "no network", "something broke") has one sentence of its own in copy.ts.
 */

import { ApiError } from '@/services/core'
import { COPY } from '@/components/domain/master-setup/copy'

export type TellKind = 'signed_out' | 'forbidden' | 'not_found' | 'busy' | 'network' | 'other' | 'refused'

export interface Told {
  kind: TellKind
  /** The one sentence to show. */
  sentence: string
  /** The server's sentence for a box, by the name the server gave it (`days`). Only for a refusal. */
  fields: Record<string, string>
}

/** True for what a refused AbortController or a withdrawn question throws: it is not a failure. */
export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function tell(error: unknown): Told {
  if (!(error instanceof ApiError)) {
    // `fetch` rejects with a TypeError when the server cannot be reached; anything else we did not expect.
    return { kind: error instanceof TypeError ? 'network' : 'other', sentence: error instanceof TypeError ? COPY.failure.network : COPY.failure.other, fields: {} }
  }

  const status = error.status
  const plain = (kind: Exclude<TellKind, 'refused'>, sentence: string): Told => ({ kind, sentence, fields: {} })

  if (status === 401) return plain('signed_out', COPY.failure.signed_out)
  if (status === 403) return plain('forbidden', COPY.failure.forbidden)
  if (status === 404) return plain('not_found', COPY.failure.not_found)
  if (status === 429) return plain('busy', COPY.failure.busy)

  if (status >= 400 && status < 500) {
    const fields: Record<string, string> = {}
    for (const [name, messages] of Object.entries(error.errors ?? {})) {
      const first = (Array.isArray(messages) ? messages : [messages]).find((message) => typeof message === 'string' && message.trim() !== '')
      if (first) fields[name] = first
    }

    // A body that was not JSON comes back from the transport as "API Error: 400 Bad Request": that is a status code, not a sentence.
    const own = /^API Error: \d{3}/.test(error.message) ? '' : error.message.trim()

    return { kind: 'refused', sentence: own !== '' ? own : (Object.values(fields)[0] ?? COPY.failure.invalid), fields }
  }

  return plain('other', COPY.failure.other)
}
