'use client'

import { GtgAppShell } from '@/components/shell/gtg-app-shell'
import { LegacyModuleRedirect } from '@/components/shell/legacy-module-redirect'
import { ProtectedLayout } from '@/components/auth/protected-layout'

export default function ModuleMenuPage() {
  return (
    <ProtectedLayout>
      <LegacyModuleRedirect />
      <GtgAppShell />
    </ProtectedLayout>
  )
}
