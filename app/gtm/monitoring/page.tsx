import { redirect } from 'next/navigation'

/**
 * GTM Monitoring was removed on 25 Dec 2026: what it said about the clock, the mail gate, the SMTP profile and the SMS gateway is now a read-only report on the server (`php artisan
 * scheduler:preflight --dns`, step 7), and the Command Center holds the live numbers. This address only sends a visitor on. A temporary (307) redirect that stays for ever: a bookmark or a
 * saved link carries it. The menu row behind it is deleted by `gtm:retire-gtm-screens`, never hidden.
 */
export default function GtmMonitoringRedirect(): never {
  redirect('/gtm/command-center')
}
