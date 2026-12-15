'use client'

/**
 * My workflows: the page of an ordinary employee who has been given the personal right (menu row `/platform-services/my-workflows`, off for everyone until an
 * administrator ticks it per role in Role and Permissions).
 *
 * It is the same list, builder and history the Workflows page has, fixed to personal workflows: a personal workflow uses only the core steps (remind, make a task, wait), so
 * it is always filed under the "platform" module, and the builder is limited to the personal scope. What the person may see and do is whatever the server says; this page
 * decides no rights. Platform Services pages are real routes inside `layout.tsx`, which gives the frame.
 */

import { AutomationsPanel } from '@/components/domain/automation/panel/AutomationsPanel'

const ONLY_PERSONAL = ['personal'] as const

export default function MyWorkflowsPage() {
  return (
    <div className="mt-6 space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-medium text-foreground">My workflows</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Reminders and small routines that run for you on their own, at a time you choose. Only you and your administrator can see them.
        </p>
      </header>
      <AutomationsPanel module="platform" allowedScopes={[...ONLY_PERSONAL]} />
    </div>
  )
}
