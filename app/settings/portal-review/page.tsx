import { redirect } from 'next/navigation'

/**
 * `/settings/portal-review` is an old address, kept so an old bookmark still lands somewhere sensible.
 *
 * It used to be a 461-line "Portal Review" page in which almost nothing was real (every number came from a store nothing wrote to, "Go Live" and "Save as Draft" did
 * nothing), then a redirect to the Guided Setup wizard. Guided Setup was removed on 22 Dec 2026 (owner decision), so the address now goes to the Settings hub.
 */
export default function PortalReviewRedirect() {
  redirect('/settings')
}
