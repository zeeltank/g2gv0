import { redirect } from 'next/navigation'

/**
 * GTM Customers (Customer Success) was removed on 25 Dec 2026: an organization is the customer, and its page holds the people, opportunities, quotes and invoices. This
 * address only sends a visitor on. A temporary (307) redirect that stays for ever: a bookmark or a saved link carries it. The menu row behind it is deleted by
 * `gtm:retire-gtm-screens`, never hidden.
 */
export default function GtmCustomersRedirect(): never {
  redirect('/module/crm/marketing/organizations')
}
