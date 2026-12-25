import type { Metadata } from 'next'
import { BillingView } from '@/components/portal/views/billing-view'

export const metadata: Metadata = { title: 'Billing' }

export default function PortalBillingPage() {
  return <BillingView />
}
