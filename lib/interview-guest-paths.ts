/**
 * The public page of an OUTSIDE GUEST INTERVIEWER (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5): `/interview?id=IV-ABCD2345`.
 *
 * Its own address, asked about in more than one place (the root layout's boundary, the tests), so the answer lives here. No imports: it is loaded by code that must not reach anything else.
 * It is NOT a protected route (proxy.ts never guards it: a guest has no sign-in cookie), and it is NOT the Customer Portal: it only borrows that area's rule that a page for people outside
 * the organisation gets the bare page, with none of the employee app's providers, the AI field assistant or analytics.
 */
export const GUEST_INTERVIEW_HOME = '/interview'

export function isGuestInterviewPath(pathname: string): boolean {
  return pathname === GUEST_INTERVIEW_HOME || pathname.startsWith(`${GUEST_INTERVIEW_HOME}/`)
}
