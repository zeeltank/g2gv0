import type { Metadata } from 'next'
import { LoginView } from '@/components/portal/views/login-view'
import { firstValue } from '@/lib/portal/paths'

export const metadata: Metadata = { title: 'Sign in' }

export default async function PortalLoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  return <LoginView next={firstValue(query.next)} reason={firstValue(query.reason)} />
}
