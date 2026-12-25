import type { Metadata } from 'next'
import { HelpView } from '@/components/portal/views/help-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Help' }

export default async function PortalHelpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return <HelpView product={firstValue((await searchParams).product)} />
}
