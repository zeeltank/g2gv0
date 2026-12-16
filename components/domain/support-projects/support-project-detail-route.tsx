'use client'

/**
 * /module/crm/support/projects/[id]: the page around a Support Project, like `app/module/crm/support/tickets/[id]`. The content map only matches exact addresses, so a record's page is a route of its
 * own, and it brings its own shell and breadcrumb. "Support" is a menu row whose id is not the same on every connection, so the sidebar's open row is resolved from the address
 * (`parseRoutePath`), never written down.
 */

import { useCallback, useState } from 'react'
import { useParams } from 'next/navigation'
import { ProtectedLayout } from '@/components/auth/protected-layout'
import { BreadcrumbItemsProvider, GtgBreadcrumbFromContext } from '@/components/shell/gtg-breadcrumb'
import { GtgPageShell } from '@/components/shell/gtg-page-shell'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { resolveBreadcrumb } from '@/lib/gtg-navigation'
import { PROJECTS_PATH } from './routes'
import { SupportProjectDetailView } from './support-project-detail-view'

export function SupportProjectDetailRoute() {
  const params = useParams<{ id: string }>()
  const projectId = params?.id ?? ''
  const { parseRoutePath, modules } = useSidebarNavigation()
  const activeNav = parseRoutePath(PROJECTS_PATH) ?? { moduleId: '199', menuId: '', submenuId: '' }
  const [name, setName] = useState<string | null>(null)
  const onLoaded = useCallback((next: string | null) => setName(next), [])

  // Built on every render, like the sibling record routes: it is a short list and the shell reads it only to draw the breadcrumb.
  const items = [...resolveBreadcrumb(activeNav, modules), { label: name ?? '…' }]

  return (
    <ProtectedLayout>
      <GtgPageShell initialActive={activeNav}>
        <BreadcrumbItemsProvider items={items}>
          <GtgBreadcrumbFromContext />
          <div className="p-4 sm:p-6">
            <SupportProjectDetailView projectId={projectId} onLoaded={onLoaded} />
          </div>
        </BreadcrumbItemsProvider>
      </GtgPageShell>
    </ProtectedLayout>
  )
}
