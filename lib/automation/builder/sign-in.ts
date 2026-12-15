/**
 * What a refused call says when it is the sign-in that has run out.
 *
 * The server answers an expired sign-in with its framework's own word, "Unauthenticated.", and the browser raises one of its own when there is no session at all ("Sign in to
 * use Platform Services."). Neither is something a person can act on. A 401 is therefore said in one plain sentence, and for a save it says what the person most wants to know:
 * what she typed is still on the screen.
 *
 * Pure, no React. Tested in sign-in.test.ts.
 */
import { PlatformApiError } from '@/lib/platform/client'

/** A save, a switch-on or a question that was refused because the sign-in has run out: the form is still there. */
export const SIGNED_OUT = 'Your sign-in has run out. Sign in again; what you typed is kept.'

/** Opening a workflow that could not be fetched: nothing was typed, so nothing is promised. */
export const SIGNED_OUT_ON_OPENING = 'Your sign-in has run out. Sign in again, then open this workflow again.'

export const COULD_NOT_REACH = 'We could not reach the server. Check your connection and try again.'

export function isSignedOut(error: unknown): boolean {
  return error instanceof PlatformApiError && error.status === 401
}

/** One sentence for a failed save: the sign-in sentence, the server's own, as written, or ours when the call never got there. */
export function saveSentence(error: unknown): string {
  if (isSignedOut(error)) return SIGNED_OUT

  return error instanceof PlatformApiError && error.message.trim() !== '' ? error.message : COULD_NOT_REACH
}
