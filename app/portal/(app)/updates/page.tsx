import type { Metadata } from 'next'
import { UpdatesView } from '@/components/portal/views/updates-view'

export const metadata: Metadata = { title: 'News' }

export default function PortalUpdatesPage() {
  return <UpdatesView />
}
