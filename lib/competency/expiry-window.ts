/**
 * THE "EXPIRING SOON" WINDOW, AS THE SCREENS USE IT (QF14, 5 Dec 2026; gap GAP13; owner decision: 90 days everywhere).
 *
 * Five screens each defined "expiring soon" for the same credentials with their own number (60, 30, 30, 90, 90). The server now has ONE (`CertificationCompliance::EXPIRING_WINDOW_DAYS`)
 * and sends it with the data (`meta.window_days` on My Certifications, `expiring_window_days` on the register's metrics). A screen reads it from there; this file is what it
 * falls back to ONLY when talking to an older server that does not send it, and the wording around the number.
 *
 * Pure, so the rules are tested without mounting a screen.
 */
export const DEFAULT_EXPIRY_WINDOW_DAYS = 90

/** The window from a server value: a positive whole number, else the default. */
export function expiryWindowDays(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_EXPIRY_WINDOW_DAYS
}

export const withinWindowHint = (windowDays: number): string => `Within the next ${windowDays} days`

/** True for a credential that is still valid but ends inside the window. Expired (negative) and open-ended (null) are not "expiring soon". */
export function isInsideWindow(daysToExpiry: number | null | undefined, windowDays: number): boolean {
  return typeof daysToExpiry === 'number' && daysToExpiry >= 0 && daysToExpiry <= windowDays
}

/** Said under the "Valid Until" field: an empty date is a legitimate answer, not a missing one. */
export const NEVER_EXPIRES_HELP = 'Leave empty if it never expires.'
