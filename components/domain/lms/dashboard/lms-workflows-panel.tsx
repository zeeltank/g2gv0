'use client'

import { AutomationsPanel } from '@/components/domain/automation/panel/AutomationsPanel'

/** The LMS module's own workflow view, using the same panel and API as the central Workflows screen. */
export function LmsWorkflowsPanel() {
  return <AutomationsPanel module="lms" title="Learning workflows" quietWhenRefused />
}
