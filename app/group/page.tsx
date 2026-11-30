'use client'

import { ProtectedLayout } from '@/components/auth/protected-layout'
import { GroupOverviewScreen } from '@/components/domain/group/group-overview'
import { GtgBreadcrumbFromContext } from '@/components/shell/gtg-breadcrumb'
import { GtgPageShell } from '@/components/shell/gtg-page-shell'

/**
 * `/group` - the group overview, for group administrators.
 *
 * Wrapped like `app/dashboard/page.tsx` (ProtectedLayout around a shell), but in
 * `GtgPageShell` rather than `GtgAppShell`, the way `app/ai/layout.tsx` does for a route that
 * is not a row in the menu tree: `GtgAppShell` would resolve `/group` against the menu, find
 * nothing, and light up the first module in the sidebar and draw its breadcrumb. An empty
 * `initialActive` highlights nothing, and the breadcrumb is given explicitly.
 *
 * Anybody who is not a group admin reaches the page and is told so (the server answers 404);
 * the page decides nothing about who may see figures.
 */
export default function GroupOverviewPage() {
  return (
    <ProtectedLayout>
      <GtgPageShell
        initialActive={{ moduleId: '', menuId: '', submenuId: '' }}
        breadcrumbItems={[{ label: 'Home', href: '/' }, { label: 'Group overview' }]}
      >
        <GtgBreadcrumbFromContext />
        <GroupOverviewScreen />
      </GtgPageShell>
    </ProtectedLayout>
  )
}
