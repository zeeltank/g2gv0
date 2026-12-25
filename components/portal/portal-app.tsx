'use client'

import type { ReactNode } from 'react'
import { PortalQueryProvider } from './portal-query'
import { PortalShell } from './shell'

/** Everything a signed-in portal page sits inside. */
export function PortalApp({ children }: { children: ReactNode }) {
  return (
    <PortalQueryProvider>
      <PortalShell>{children}</PortalShell>
    </PortalQueryProvider>
  )
}
