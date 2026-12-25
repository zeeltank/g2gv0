'use client'

/**
 * Talent > Administration: who is on the hiring team, and the offer letter templates. Nothing else.
 *
 * The page used to carry six tabs. Workflows, Audit, Integrations and Configuration are gone from it because each already has a home of its own that every module shares:
 * Platform Services > Workflows, the central Audit Log, Communication and Master Setup. What stays is what exists only here.
 *
 * The page asks for nothing itself, so it has no refusal of its own: each panel reads its own data and says "You do not have access to this." when the server refuses it.
 *
 * The open tab is read from the address once, when the page opens (?tab=hiring-team or ?tab=templates, the way the Employee Directory and the Onboarding steps link here; an
 * address that names no tab, or one that does not exist, opens Hiring team), and written back when the person picks a tab, so a refresh and a copied link keep it.
 */

import * as React from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { PageTabs, tabButtonId, tabPanelId } from '@/components/shared/scaffolds/page-tabs'
import { readTab, writeTab } from '@/components/shared/scaffolds/url-tab'
import { HiringTeamPanel } from './hiring-team-panel'
import { OfferTemplatesPanel } from './offer-templates-panel'

export const ADMIN_TABS = [
  { id: 'hiring-team', label: 'Hiring team' },
  { id: 'templates', label: 'Templates' },
] as const

type AdminTab = (typeof ADMIN_TABS)[number]['id']

const ADMIN_TAB_IDS: readonly string[] = ADMIN_TABS.map((tab) => tab.id)

/** The first tab. The plain address opens it, so choosing it takes ?tab= out of the address. */
const DEFAULT_TAB: AdminTab = 'hiring-team'

const ID_PREFIX = 'adm'

export function AdminCenter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // Read once, as the initial state: from then on the person's own clicks own the tab, and the address only follows them.
  const [activeTab, setActiveTab] = React.useState<AdminTab>(() => readTab(searchParams, ADMIN_TAB_IDS, DEFAULT_TAB) as AdminTab)

  const openTab = (id: string) => {
    setActiveTab(id as AdminTab)
    const query = writeTab(new URLSearchParams(searchParams.toString()), id, DEFAULT_TAB).toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  return (
    <div className="flex h-full flex-col gap-6 bg-background">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-medium text-foreground">Administration</h1>
        <p className="text-sm text-muted-foreground">Manage who is on the hiring team and the offer letter templates.</p>
      </header>

      <PageTabs tabs={ADMIN_TABS} active={activeTab} onChange={openTab} label="Administration sections" idPrefix={ID_PREFIX} />

      {/* One panel for whichever tab is open, named by its tab; the panel is built only while its tab is open, so each one loads its data when it is opened. */}
      <div
        role="tabpanel"
        id={tabPanelId(ID_PREFIX, activeTab)}
        aria-labelledby={tabButtonId(ID_PREFIX, activeTab)}
        tabIndex={0}
        className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {activeTab === 'templates' ? (
          <OfferTemplatesPanel />
        ) : (
          <HiringTeamPanel />
        )}
      </div>
    </div>
  )
}
