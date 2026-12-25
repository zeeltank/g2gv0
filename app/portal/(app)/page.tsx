import type { Metadata } from 'next'
import { HomeView } from '@/components/portal/views/home-view'

export const metadata: Metadata = { title: 'Home' }

export default function PortalHomePage() {
  return <HomeView />
}
