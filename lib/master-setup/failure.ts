/**
 * Master setup: what went wrong, in the few kinds a screen has a sentence for. Pure.
 *
 * A person never reads a status code. The kind decides the sentence (copy.ts); only a refused save (422, and the other answers that carry sentences per field) brings the
 * server's own plain sentences, which are shown next to the field they are about.
 */

import { PlatformApiError } from '@/lib/platform/client'

export type FailureKind = 'signed_out' | 'forbidden' | 'not_found' | 'invalid' | 'busy' | 'network' | 'other'

export interface Failure {
  kind: FailureKind
  /** The server's sentence for each field path, such as `leave_types.12.amount`. Only for `invalid`. */
  fields: Record<string, string>
  /** The server's sentences that name no field, and the whole message of a refusal that has no fields. Only for `invalid`. */
  sentences: string[]
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function failureOf(error: unknown): Failure {
  const none = { fields: {}, sentences: [] as string[] }

  if (!(error instanceof PlatformApiError)) return { kind: 'other', ...none }

  const status = error.status

  if (status === 401) return { kind: 'signed_out', ...none }
  if (status === 403) return { kind: 'forbidden', ...none }
  if (status === 404) return { kind: 'not_found', ...none }
  if (status === 429) return { kind: 'busy', ...none }
  if (status === 0) return { kind: 'network', ...none }

  if (status >= 400 && status < 500) {
    const fields: Record<string, string> = {}
    for (const [path, messages] of Object.entries(error.fieldErrors ?? {})) {
      // The server writes ONE sentence per box as plain text (`{ payroll_ready_day: 'Enter a day...' }`); the client's type says a list. Both are read as a list, so a plain sentence is not taken apart letter by letter.
      const first = ([] as unknown[]).concat(messages).find((message): message is string => typeof message === 'string' && message.trim() !== '')
      if (first) fields[path] = first
    }

    const sentences = Object.keys(fields).length === 0 && error.message.trim() !== '' ? [error.message.trim()] : []

    return { kind: 'invalid', fields, sentences }
  }

  return { kind: 'other', ...none }
}

/** The server's sentences for a refused save, each once and in the order it sent them: for the summary above the form. */
export function allSentences(failure: Failure): string[] {
  const seen: string[] = []
  for (const sentence of [...Object.values(failure.fields), ...failure.sentences]) {
    if (!seen.includes(sentence)) seen.push(sentence)
  }

  return seen
}

/** The field paths a failure names, in the order the server listed them. */
export function pathsOf(failure: Failure): string[] {
  return Object.keys(failure.fields)
}
