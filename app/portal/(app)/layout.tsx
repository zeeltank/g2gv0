import type { ReactNode } from 'react'
import { PortalApp } from '@/components/portal/portal-app'

export default function SignedInPortalLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <PortalApp>{children}</PortalApp>
}
