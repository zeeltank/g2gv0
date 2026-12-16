'use client'

/**
 * Process builder: `/platform-services/add-process`.
 *
 * The hub of every process in the organisation: one table, a column of places, a search, and one button to make a new one. The address is kept from the old Add process
 * screen on purpose, because every module's own tab already links here as `?module=<key>`; with a module in the address the page is that module's tab and shows only its
 * processes. A row opens the process at `/platform-services/add-process/<id>`, and a run at `/platform-services/add-process/runs/<id>`.
 *
 * The search, the place, the group, the status and the page are kept in the address, so a refresh, the Back button and a pasted link all open the same view.
 */

import { Suspense, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'

import { ProcessHub, type HubQuery } from '@/components/domain/process'
import { useListQuery, type ListQueryConfig } from '@/components/shared/scaffolds'
import { isDecentralizedModule } from '@/lib/platform/access-links'

import { ServiceShell } from '../_components/ServiceShell'

// A module-level constant: `useListQuery` takes it as a dependency.
const QUERY: ListQueryConfig = {
  filters: {
    where: { default: 'all' },
    group: { default: '' },
    status: { default: '', allowed: ['', 'draft', 'active', 'archived'] },
  },
}

export default function AddProcessPage() {
  return (
    <Suspense fallback={null}>
      <AddProcessConsole />
    </Suspense>
  )
}

function AddProcessConsole() {
  const rawModule = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(rawModule) ? rawModule : null
  const { query, setQuery } = useListQuery(QUERY)

  const hubQuery: HubQuery = { q: query.q, page: query.page, where: query.filters.where, group: query.filters.group, status: query.filters.status }

  const change = useCallback(
    (patch: Partial<HubQuery>) => {
      const filters: Record<string, string> = {}
      if (patch.where !== undefined) filters.where = patch.where
      if (patch.group !== undefined) filters.group = patch.group
      if (patch.status !== undefined) filters.status = patch.status

      setQuery({ ...(patch.q !== undefined ? { q: patch.q } : {}), ...(patch.page !== undefined ? { page: patch.page } : {}), filters })
    },
    [setQuery],
  )

  return (
    <ServiceShell slug="add-process">
      <div className="mt-6">
        <ProcessHub scope={moduleKey ? 'module' : 'all'} moduleKey={moduleKey} canManage query={hubQuery} onQueryChange={change} />
      </div>
    </ServiceShell>
  )
}
