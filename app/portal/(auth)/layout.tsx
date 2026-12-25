import type { ReactNode } from 'react'
import { AuthFrame } from '@/components/portal/auth-frame'
import { PortalQueryProvider } from '@/components/portal/portal-query'

export default function PortalAuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <PortalQueryProvider>
      <AuthFrame>{children}</AuthFrame>
    </PortalQueryProvider>
  )
}
