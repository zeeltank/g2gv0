import { redirect } from 'next/navigation'

/**
 * The Consent & Preferences page was a placeholder ("Full UI coming soon") and was removed on 25 Dec 2026. A lead's, contact's or organization's consent is read on its own page
 * and filtered on the Leads list; the consent ledger (`crm_consent_preferences`) and the `/api/consent/*` checks behind them are untouched. This address only sends a visitor
 * on. A temporary (307) redirect that stays for ever: a bookmark or a saved link carries it.
 */
export default function CrmConsentRedirect(): never {
  redirect('/module/crm/marketing/leads')
}
