'use client'

import { AutomationsPanel } from '@/components/domain/automation/panel/AutomationsPanel'

/** Capability Intelligence's own workflow view, using the same panel and API as the central Workflows screen, pinned to the Capability module. */
export function CapabilityWorkflowsPanel() {
  return <AutomationsPanel module="competency" title="Capability workflows" quietWhenRefused />
}
