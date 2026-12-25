import type { Metadata } from 'next'
import { ActivateView } from '@/components/portal/views/activate-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Set your password' }

export default async function PortalActivatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  return <ActivateView token={firstValue(query.token)} />
}
