import type { Metadata } from 'next'
import { NewRequestView } from '@/components/portal/views/new-request-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'New request' }

export default async function PortalNewRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  const productId = firstValue(query.productId)
  const subject = firstValue(query.subject).slice(0, 191)
  // A new starting point is a new form: without the key, typed text would carry over between products.
  return <NewRequestView key={`${productId}:${subject}`} productId={productId} subject={subject} />
}
