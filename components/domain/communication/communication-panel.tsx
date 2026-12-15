'use client'

import { useState } from 'react'

import { PageTabs, TabPanel } from '@/components/shared/scaffolds'

import { ActivityTab } from './activity-tab'
import { MessagesTab } from './messages-tab'

const TABS = [
  { id: 'messages', label: 'Messages' },
  { id: 'activity', label: 'Activity' },
] as const

/**
 * Messages and Activity for ONE module, to embed in that module's own screen (HR, Learning, Capability, Performance, Recruitment).
 *
 * The module is fixed: it is passed to both tabs, so the Messages list shows only that module's messages and Activity only its history, and neither offers a module
 * filter. The tab is local state, not the address, because the host screen owns the address.
 */
export function CommunicationPanel({ module: moduleKey }: { module: string }) {
  const [active, setActive] = useState<string>(TABS[0].id)

  return (
    <div className="space-y-5">
      <PageTabs tabs={TABS} active={active} onChange={setActive} label="Communication" idPrefix={`communication-panel-${moduleKey}`} />
      <TabPanel id="messages" active={active} idPrefix={`communication-panel-${moduleKey}`}>
        <MessagesTab module={moduleKey} />
      </TabPanel>
      <TabPanel id="activity" active={active} idPrefix={`communication-panel-${moduleKey}`}>
        <ActivityTab module={moduleKey} />
      </TabPanel>
    </div>
  )
}
