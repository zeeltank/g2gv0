import { redirect } from 'next/navigation'

/**
 * The GTM Deals screen was retired on 25 Dec 2026: a deal is an opportunity, and the Opportunities board (with its AI Coach tab) is where it is worked. This address only
 * sends a visitor on. A temporary (307) redirect that stays for ever: a bookmark, a saved link or an agent message carries it. The menu row behind it (`/gtm/deals`) stays in the
 * database, and so do the `/api/gtm/deals` API and the `gtm_deals` table that the Opportunities screens, the AI Coach and the task and insight deep links still read.
 */
export default function GtmDealsRedirect(): never {
  redirect('/module/crm/sales/opportunities')
}
