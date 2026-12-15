'use client'

/**
 * Communication: where messages are sent from, what they say, what happened to them, and the rules around all of it.
 *
 * One page, four tabs (`?tab=accounts|messages|activity|rules`), with a strip above them that says whether the delivery clock is running and whether the safety
 * floor or the organisation's mode changes what a person should expect. It replaces the earlier console, which kept its log in the browser: everything here is read
 * from and written to the Communication API, and `lib/communication/` holds the rules that can be tested without a browser.
 *
 * `?module=` pins the page to one module, exactly as on the other consoles; absent is the central view. Only `?tab=` and `?module=` are in the address: the filters of
 * Activity and the search of Messages are local, because `useListQuery` reserves `q`, `sort`, `dir` and `page` for lists that own the whole address.
 */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'

import { PageTabs, TabPanel, useUrlTab } from '@/components/shared/scaffolds'
import { AccountsTab } from '@/components/domain/communication/accounts-tab'
import { ActivityTab } from '@/components/domain/communication/activity-tab'
import { CommunicationStrip } from '@/components/domain/communication/communication-strip'
import { MessagesTab } from '@/components/domain/communication/messages-tab'
import { RulesTab } from '@/components/domain/communication/rules-tab'
import { isDecentralizedModule } from '@/lib/platform/access-links'

import { ServiceShell } from '../_components/ServiceShell'

const ID_PREFIX = 'communication'

const TABS = [
  { id: 'accounts', label: 'Accounts' },
  { id: 'messages', label: 'Messages' },
  { id: 'activity', label: 'Activity' },
  { id: 'rules', label: 'Rules' },
] as const

// A module-level constant: `useUrlTab` takes it as a dependency.
const TAB_IDS: readonly string[] = TABS.map((tab) => tab.id)

export default function CommunicationPage() {
  return (
    <Suspense fallback={null}>
      <CommunicationConsole />
    </Suspense>
  )
}

function CommunicationConsole() {
  const rawModule = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(rawModule) ? rawModule : undefined
  const [active, setActive] = useUrlTab(TAB_IDS)

  return (
    <ServiceShell slug="communication">
      <div className="mt-6 space-y-6">
        <CommunicationStrip module={moduleKey} />

        <PageTabs tabs={TABS} active={active} onChange={setActive} label="Communication sections" idPrefix={ID_PREFIX} />

        {/* Keyed by the module, so moving between two modules never shows the first one's accounts or messages under the second one's name. */}
        <TabPanel id="accounts" active={active} idPrefix={ID_PREFIX}>
          <AccountsTab key={moduleKey ?? 'all'} module={moduleKey} />
        </TabPanel>
        <TabPanel id="messages" active={active} idPrefix={ID_PREFIX}>
          <MessagesTab key={moduleKey ?? 'all'} module={moduleKey} />
        </TabPanel>
        <TabPanel id="activity" active={active} idPrefix={ID_PREFIX}>
          <ActivityTab key={moduleKey ?? 'all'} module={moduleKey} />
        </TabPanel>
        <TabPanel id="rules" active={active} idPrefix={ID_PREFIX}>
          <RulesTab key={moduleKey ?? 'all'} module={moduleKey} />
        </TabPanel>
      </div>
    </ServiceShell>
  )
}
