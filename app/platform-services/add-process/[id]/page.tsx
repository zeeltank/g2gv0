'use client'

/**
 * One process: `/platform-services/add-process/<id>`, with `?tab=steps|map|runs|history`.
 *
 * The page is only a frame: the Platform Services header, the module a tab is pinned to (`?module=`, carried from the hub so "All processes" goes back to the same tab),
 * and the open tab kept in the address. Everything on it is `ProcessWorkspace`, the same screen a department's Process tab mounts.
 */

import { Suspense, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'

import { ProcessWorkspace, WORKSPACE_TABS } from '@/components/domain/process'
import { EmptyState } from '@/components/ui/empty-state'
import { useUrlTab } from '@/components/shared/scaffolds'
import { PlatformShell } from '@/components/shell/platform-shell'
import { MODULE_LABEL, isDecentralizedModule } from '@/lib/platform/access-links'

// A module-level constant: `useUrlTab` takes it as a dependency.
const TAB_IDS: readonly string[] = WORKSPACE_TABS.map((tab) => tab.id)

export default function ProcessPage() {
  return (
    <Suspense fallback={null}>
      <ProcessScreen />
    </Suspense>
  )
}

function ProcessScreen() {
  const params = useParams<{ id: string }>()
  const rawModule = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(rawModule) ? rawModule : null
  const [tab, setTab] = useUrlTab(TAB_IDS)
  // The page's title is the process's own name (the workspace says it once it has read it): the product's name is only the small line above it.
  const [name, setName] = useState<string | null>(null)
  const id = Number(params.id)

  return (
    <PlatformShell
      backHref={`/platform-services/add-process${moduleKey ? `?module=${moduleKey}` : ''}`}
      backLabel={moduleKey ? `${MODULE_LABEL[moduleKey]} processes` : 'All processes'}
      eyebrow={moduleKey ? `${MODULE_LABEL[moduleKey]} · Process builder` : 'Process builder'}
      title={name ?? 'Process'}
    >
      <div className="mt-6">
        {Number.isInteger(id) && id > 0 ? (
          <ProcessWorkspace
            processId={id}
            scope={moduleKey ? 'module' : 'all'}
            moduleKey={moduleKey}
            canManage
            onTitle={setName}
            tab={tab}
            onTabChange={setTab}
            backHref={`/platform-services/add-process${moduleKey ? `?module=${moduleKey}` : ''}`}
            hideBack
            hrefFor={(next) => `/platform-services/add-process/${next}${moduleKey ? `?module=${moduleKey}` : ''}`}
          />
        ) : (
          <EmptyState title="There is no such process" description="The address does not name a process. Go back to the list and open one." />
        )}
      </div>
    </PlatformShell>
  )
}
