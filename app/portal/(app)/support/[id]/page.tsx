import type { Metadata } from 'next'
import { TicketView } from '@/components/portal/views/ticket-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Request' }

export default async function PortalRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  return (
    <TicketView key={id} id={id} sent={firstValue(query.sent) === '1'} downloadFailed={firstValue(query.download) === 'failed'} />
  )
}
