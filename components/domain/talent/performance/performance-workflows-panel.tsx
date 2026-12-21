'use client'

import { AutomationsPanel } from '@/components/domain/automation/panel/AutomationsPanel'

/**
 * The Performance centre's own workflow view, using the same panel and API as the central Workflows screen. Performance belongs to the Talent module, so
 * the panel is pinned to it: a recurring "review your team's goals" reminder is a schedule workflow of that module.
 */
export function PerformanceWorkflowsPanel() {
  return <AutomationsPanel module="talent" title="Performance workflows" quietWhenRefused />
}
