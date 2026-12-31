/**
 * The public "Book a call" page: `/book/<token>` (Outreach, 31 Dec 2026). A person opens it from the button of an Outreach e-mail.
 *
 * Its own address, asked about in more than one place (the root layout's boundary, the tests), so the answer lives here. No imports: it is loaded by code that must not reach anything else.
 * It is NOT a protected route (proxy.ts never guards it: the visitor has no sign-in cookie), and it is NOT the Customer Portal: it only borrows that area's rule that a page for people outside
 * the organisation gets the bare page, with none of the employee app's providers, the AI field assistant or analytics. The address carries a secret, so next.config.mjs gives it the headers of
 * every secret-link page (no cache, no referrer, no index, no frame).
 */
export const BOOKING_HOME = '/book'

export function isBookingPath(pathname: string): boolean {
  return pathname === BOOKING_HOME || pathname.startsWith(`${BOOKING_HOME}/`)
}
