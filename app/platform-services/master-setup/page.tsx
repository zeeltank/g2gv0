'use client'

/**
 * Platform Services > Master setup: where an organisation's administrator says, in plain words, how the organisation works (leave first) and sees what each choice does to real
 * people before saving.
 *
 * The list is the page (`/platform-services/master-setup`); `?area=leave.policy` opens one area, and `?module=hrms` pins the page to one module's areas, the way Field settings is
 * pinned. The same console is also mounted as the "Leave policy" tab inside Leave Configuration, on the same server records. The address carries the open area, so the browser's
 * Back button and a shared link both land where the person was.
 *
 * Rights are the server's: a person without the right sees the plain sentence the console writes for a refusal, not a blank page.
 */

import { Suspense } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { MasterSetupConsole } from '@/components/domain/master-setup/master-setup-console'
import { masterSetupHref } from '@/lib/master-setup/address'
import { isDecentralizedModule } from '@/lib/platform/access-links'

import { ServiceShell } from '../_components/ServiceShell'

export default function MasterSetupPage() {
  return (
    <Suspense fallback={null}>
      <MasterSetupHost />
    </Suspense>
  )
}

function MasterSetupHost() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  /** `?module=hrms` etc.: the page pinned to one module. */
  const rawModule = params.get('module')
  const moduleKey = isDecentralizedModule(rawModule) ? rawModule : null

  /** `?area=leave.policy`: one area open. */
  const areaKey = params.get('area')

  const open = (next: string | null) => router.push(masterSetupHref(pathname, { module: moduleKey, area: next }), { scroll: false })

  return (
    <ServiceShell slug="master-setup" quietHeader>
      <div className="mt-6">
        <MasterSetupConsole moduleKey={moduleKey} areaKey={areaKey} onOpenArea={open} />
      </div>
    </ServiceShell>
  )
}
