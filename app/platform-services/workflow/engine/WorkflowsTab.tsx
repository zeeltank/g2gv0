'use client'

/**
 * The Workflows tab of the Workflows page: the clock strip, then the list, with its filters kept in the address (`?status=paused&mine=1`).
 *
 * This file only puts the pieces together; the list, its rows, the drawer and the words are in components/domain/automation/panel and lib/automation. `moduleKey` is the
 * module the page is pinned to (`?module=`), or null for the central view. Needs a Suspense boundary above it, like anything that reads the address; the page has one.
 */

import { usePathname, useSearchParams } from 'next/navigation'
import { ClockStrip } from '@/components/domain/automation/panel/ClockStrip'
import { useUrlWorkflowFilters } from '@/components/domain/automation/panel/use-filters'
import { WorkflowsView } from '@/components/domain/automation/panel/WorkflowsView'
import type { DecentralizedModuleKey } from '@/lib/platform/access-links'
import { historyHref } from '@/lib/automation/links'

export function WorkflowsTab({ moduleKey }: { moduleKey: DecentralizedModuleKey | null }) {
  const control = useUrlWorkflowFilters()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <div className="space-y-4">
      <ClockStrip />
      <WorkflowsView
        module={moduleKey}
        control={control}
        history={{ href: (workflowId) => historyHref(pathname, new URLSearchParams(searchParams.toString()), workflowId) }}
      />
    </div>
  )
}
