'use client'

/**
 * Support > Customer Products - /module/crm/support/customer-products. The screen works before it has a menu row (the sidebar then only opens Support); with
 * one, the breadcrumb, the highlight and Role & Permissions follow that row like every other screen.
 */

import { Suspense } from 'react'
import { ProtectedLayout } from '@/components/auth/protected-layout'
import { ContentGate } from '@/components/shell/content-gate'
import { BreadcrumbItemsProvider, GtgBreadcrumbFromContext } from '@/components/shell/gtg-breadcrumb'
import { GtgPageShell } from '@/components/shell/gtg-page-shell'
import { CustomerProductsListView } from '@/components/domain/customer-products/customer-products-list-view'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { resolveBreadcrumb } from '@/lib/gtg-navigation'

const CUSTOMER_PRODUCTS_ACCESS_LINK = '/module/crm/support/customer-products'

export default function CustomerProductsRoute() {
  const { parseRoutePath, resolveAccessLink, modules } = useSidebarNavigation()
  const hasRow = resolveAccessLink(CUSTOMER_PRODUCTS_ACCESS_LINK) !== '/dashboard'
  const own = hasRow ? parseRoutePath(CUSTOMER_PRODUCTS_ACCESS_LINK) : null
  const activeNav = own ?? { moduleId: parseRoutePath('/module/crm/support/tickets')?.moduleId ?? '199', menuId: '', submenuId: '' }
  const breadcrumbItems = own
    ? resolveBreadcrumb(own, modules)
    : [{ label: 'Home', href: '/' }, { label: 'Support' }, { label: 'Customer Products' }]

  return (
    <ProtectedLayout>
      <GtgPageShell initialActive={activeNav}>
        <BreadcrumbItemsProvider items={breadcrumbItems}>
          <GtgBreadcrumbFromContext />
          <ContentGate accessLink={CUSTOMER_PRODUCTS_ACCESS_LINK} screenName="Customer Products" homeHref="/dashboard">
            {/* The list keeps its search and filters in the address (useSearchParams), which needs a boundary. */}
            <Suspense fallback={null}>
              <CustomerProductsListView />
            </Suspense>
          </ContentGate>
        </BreadcrumbItemsProvider>
      </GtgPageShell>
    </ProtectedLayout>
  )
}
