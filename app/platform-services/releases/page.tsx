'use client'

/**
 * Releases: what changed in each version of the product, which modules it touches, and the docs of that version. Anyone signed in reads it; platform owners also write and publish.
 *
 * The page itself is only the frame every Platform Services screen shares (`ServiceShell`); the screen, its rules and its tests are in `components/domain/releases/` and
 * `lib/releases/`. The address keeps the version, the tab, the doc and the filters (`?v=&tab=&doc=&module=&kind=`), so a link opens the same place.
 */

import { Suspense } from 'react'

import { ReleasesScreen } from '@/components/domain/releases/releases-screen'

import { ServiceShell } from '../_components/ServiceShell'

export default function ReleasesPage() {
  return (
    <ServiceShell slug="releases" quietHeader>
      <Suspense fallback={null}>
        <ReleasesScreen />
      </Suspense>
    </ServiceShell>
  )
}
