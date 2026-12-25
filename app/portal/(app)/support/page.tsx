import type { Metadata } from 'next'
import { SupportView, type TicketFilter } from '@/components/portal/views/support-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Support' }

export default async function PortalSupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const show = firstValue((await searchParams).show)
  const filter: TicketFilter = show === 'closed' || show === 'all' ? show : 'open'
  return <SupportView show={filter} />
}
