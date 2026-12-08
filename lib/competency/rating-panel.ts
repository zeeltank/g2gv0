/**
 * WHICH RATING PANEL THE EMPLOYEE PROFILES "COMPETENCY RATINGS" TAB MOUNTS (QF7, 5 Dec 2026; owner point 20, decision DEC8 = A).
 *
 * The tab used to mount the HR rating panel for everyone. That panel calls `/competency/kasba-rating`, which is HR/admin only, so an employee opening their own profile
 * saw a red "You do not have permission to perform this action" (seen in the browser as users 63 and 42). The screen that WORKS for an employee is the self-rating panel
 * inside My Capability, which takes no person id and can only ever show and save the caller's own ratings.
 *
 *   own record (anyone, HR and admin included)  -> 'self'    the self-rating panel; HR does not rate their own record through the HR path
 *   someone else's record, viewer is HR/admin    -> 'others'  the HR rating panel
 *   someone else's record, any other viewer      -> 'none'    a plain sentence, never a permission error
 *   no person selected                           -> 'none'
 *
 * Pure so it can be tested for every role without mounting the screen. The server enforces the same rule (KasbaRatingController refuses a rating whose subject is the
 * caller) - this only decides what to draw.
 */
export type RatingPanelKind = 'self' | 'others' | 'none'

export function ratingPanelFor(args: {
  viewerId?: string | number | null
  subjectId?: string | number | null
  canRateOthers: boolean
}): RatingPanelKind {
  const viewer = String(args.viewerId ?? '').trim()
  const subject = String(args.subjectId ?? '').trim()
  if (!subject) return 'none'
  if (viewer && subject === viewer) return 'self'
  return args.canRateOthers ? 'others' : 'none'
}
