'use client'

/**
 * The System jobs tab: what the server runs by itself, for administrators. It is the body of the old Schedules page, so the Schedules route renders this too, and
 * `?module=` still narrows it to one module's jobs exactly as it did there.
 *
 * Which people get the tab is the page's decision, not this file's. Needs a Suspense boundary above it (it reads the address); the page has one.
 */

import { useSearchParams } from 'next/navigation'
import { ClockStrip } from '@/components/domain/automation/panel/ClockStrip'
import { SystemJobsView } from '@/components/domain/automation/panel/SystemJobsView'
import { isDecentralizedModule } from '@/lib/platform/access-links'

export function SystemJobsTab() {
  const raw = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(raw) ? raw : null

  return (
    <div className="space-y-4">
      <ClockStrip />
      <SystemJobsView moduleKey={moduleKey} />
    </div>
  )
}
