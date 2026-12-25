import type { Metadata } from 'next'
import { DocumentView } from '@/components/portal/views/document-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Quotation' }

export default async function PortalQuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  return <DocumentView kind="quote" id={id} downloadFailed={firstValue(query.download) === 'failed'} />
}
