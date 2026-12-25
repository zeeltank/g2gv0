import type { Metadata } from 'next'
import { AccountView } from '@/components/portal/views/account-view'

export const metadata: Metadata = { title: 'Your account' }

export default function PortalAccountPage() {
  return <AccountView />
}
