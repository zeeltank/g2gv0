'use client'

import { useCallback, useId, useState } from 'react'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds'
import type { AutomationScopeType } from '@/lib/platform/automations'
import { ClockStrip } from './ClockStrip'
import { HistoryView } from './HistoryView'
import { useLocalHistoryFilters, useLocalWorkflowFilters } from './use-filters'
import { WorkflowsView } from './WorkflowsView'

type View = 'workflows' | 'history'

const VIEWS: ReadonlyArray<{ id: View; label: string }> = [
  { id: 'workflows', label: 'Workflows' },
  { id: 'history', label: 'History' },
]

/**
 * The workflows of ONE module and what they did, for a screen that is about something else (Capability, Learning, HR, Performance): the same list, the same builder and the
 * same history the Workflows page has, with the module fixed, a switch between the list and the history, the clock strip, and the New workflow button.
 *
 * It draws no page chrome (no shell, no title bar of its own beyond the heading the host asks for), so it fits in a card or in a tab at 390 px wide. Its filters live in the
 * panel, not in the address, because the address belongs to the screen it sits in. What the person may see and do is whatever the server says for the module: the panel
 * never decides rights, and `allowedScopes` only narrows what the builder offers (a Capability screen might offer a department and a role but not a person).
 */
export function AutomationsPanel({ module, allowedScopes, title, initialView = 'workflows', quietWhenRefused = false }: {
  /** The module this panel is for. It is fixed: the person cannot change it and nothing from another module is shown. */
  module: string
  allowedScopes?: AutomationScopeType[]
  /** A heading for the panel. Left out, the panel has none and the host's own heading stands. */
  title?: string
  initialView?: View
  /**
   * For a panel drawn inside another module's screen: a person who may not see workflows (the server answers 403) is shown nothing at all, not an error box with a
   * "Try again" that can never work. The server still decides; this only keeps the host screen clean. The central screen keeps its error.
   */
  quietWhenRefused?: boolean
}) {
  const id = useId()
  const [view, setView] = useState<View>(initialView)
  const [refused, setRefused] = useState(false)
  const refuse = useCallback(() => setRefused(true), [])
  const workflowFilters = useLocalWorkflowFilters()
  const historyFilters = useLocalHistoryFilters()

  /** "See it in Run history" from a workflow: switch to History with that workflow picked. */
  const openHistory = (workflowId: number | null) => {
    historyFilters.change({ workflow: workflowId })
    setView('history')
  }

  if (quietWhenRefused && refused) return null

  return (
    <section aria-label={title ?? 'Workflows'} className="space-y-4">
      {title && <h2 className="text-base font-medium text-foreground">{title}</h2>}
      <ClockStrip />
      <PageTabs tabs={VIEWS} active={view} onChange={(next) => setView(next as View)} label="What to show" idPrefix={`${id}-panel`} />
      <TabPanel id="workflows" active={view} idPrefix={`${id}-panel`}>
        <WorkflowsView module={module} control={workflowFilters} allowedScopes={allowedScopes} history={{ open: openHistory }} onRefused={quietWhenRefused ? refuse : undefined} />
      </TabPanel>
      <TabPanel id="history" active={view} idPrefix={`${id}-panel`}>
        <HistoryView module={module} control={historyFilters} />
      </TabPanel>
    </section>
  )
}
