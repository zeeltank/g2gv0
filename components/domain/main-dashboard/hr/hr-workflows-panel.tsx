'use client'

import { AutomationsPanel } from '@/components/domain/automation/panel/AutomationsPanel'

/** HR's own workflow view, using the same panel and API as the central Workflows screen, pinned to the HRMS module. */
export function HrWorkflowsPanel() {
  return <AutomationsPanel module="hrms" title="HR workflows" quietWhenRefused />
}
