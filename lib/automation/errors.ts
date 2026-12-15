/**
 * What a failed call says to a person.
 *
 * The server writes its refusals as plain sentences ("Switch the workflow on before running it.", "There is no such workflow."), so when it answered, its sentence is shown. What
 * is NOT shown is anything a person cannot act on: a dropped connection is `Failed to fetch` in the browser's words, a proxy's error page is "non-JSON response" in the
 * client's, and neither means anything to the person reading. Those become the caller's own sentence ("The workflows could not be loaded. Check your connection and try
 * again."), which says what to do.
 *
 * A 401 is its own case, because there is nothing to retry: the person has to sign in again.
 *
 * Pure of React. Tested in lib/automation/errors.test.ts.
 */

import { PlatformApiError } from '@/lib/platform/client'

export interface ErrorInfo {
  message: string
  /** The session has ended: offer "Sign in again", not "Try again". */
  signedOut: boolean
  /** The person may not do this. Retrying will not help either. */
  forbidden: boolean
  /** The server did not answer at all (a dropped connection, a proxy error page). The outcome of a write is then unknown. */
  noAnswer: boolean
}

export const SIGNED_OUT_MESSAGE = 'Your session has ended. Sign in again to carry on.'

/** Words that mean the text came from the plumbing and not from the server's own sentences. */
const PLUMBING = /non-json|failed to fetch|networkerror|load failed|unexpected token/i

export interface ErrorOptions {
  /**
   * Which of the server's two sentences to show when it sent both. By default the FIELD's, because a form refusal carries the useful sentence there and a general message
   * above it ("The request was not valid."). The system jobs are the other way round: `SchedulerController` writes the explanation as the MESSAGE and puts only a short label
   * on the field ("On hold.", "Already running.", "Not configurable per organisation."), so those screens ask for the message.
   */
  prefer?: 'message'
}

export function errorInfo(cause: unknown, fallback: string, options: ErrorOptions = {}): ErrorInfo {
  if (cause instanceof PlatformApiError) {
    if (cause.status === 401) return { message: SIGNED_OUT_MESSAGE, signedOut: true, forbidden: false, noAnswer: false }

    const first = Object.values(cause.fieldErrors ?? {}).flat().find((text): text is string => typeof text === 'string' && text.trim() !== '')
    const said = (cause.message ?? '').trim()
    const text = options.prefer === 'message' && said !== '' ? said : (first ?? cause.message ?? '').trim()
    // A proxy's error page reaches the client as a "non-JSON response" under the proxy's own status: the server's code never answered.
    const unreadable = PLUMBING.test(text)

    return {
      message: text === '' || unreadable ? fallback : text,
      signedOut: false,
      forbidden: cause.status === 403,
      noAnswer: unreadable || cause.status >= 502,
    }
  }

  return { message: fallback, signedOut: false, forbidden: false, noAnswer: true }
}
