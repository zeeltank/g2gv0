'use client'

/**
 * Workflows.
 *
 * One page for what a business wants to happen without chasing it: the workflows people and departments set up, started by hand, by an event or by a schedule
 * (Workflows), who signs a request off (Approvals), what actually ran (Run history), what Sales & Marketing does on its own (Sales automations and Sales runs), and what
 * the server runs by itself (System jobs, the old Schedules page). This file is only the shell: the header comes from the service registry, the tabs from `WorkflowTabs`,
 * and each tab is a folder of its own beside it.
 *
 * `?module=` pins the page to one module. The central view, which has no module, carries all six tabs; Sales & Marketing (`crm`) five; every other module Workflows,
 * Approvals and Run history (lib/platform/workflow-tabs.ts). The two Sales tabs read the tenant's GTM engine, which has no split by module, and say so.
 */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'

import { usePlatformServicesAccess } from '@/hooks/use-platform-services-access'
import { isDecentralizedModule } from '@/lib/platform/access-links'

import { ServiceShell } from '../_components/ServiceShell'
import { ApprovalsTab } from './_components/approvals'
import { AutomationsTab, RunsTab } from './_components/automations'
import { WorkflowTabs } from './_components/WorkflowTabs'
import { HistoryTab } from './engine/HistoryTab'
import { SystemJobsTab } from './engine/SystemJobsTab'
import { WorkflowsTab } from './engine/WorkflowsTab'

export default function WorkflowPage() {
  return (
    <Suspense fallback={null}>
      <WorkflowConsole />
    </Suspense>
  )
}

function WorkflowConsole() {
  /** `?module=hrms` etc. pins the page to one module. Absent on the central hub, which shows every module's approvals. */
  const rawModuleKey = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(rawModuleKey) ? rawModuleKey : null
  /** System jobs are for people who hold a Platform Services right; the server refuses its answers to anyone else, so the tab is not drawn for them. */
  const access = usePlatformServicesAccess()

  return (
    <ServiceShell slug="workflow" quietHeader>
      <div className="mt-6">
        <WorkflowTabs
          moduleKey={moduleKey}
          showSystem={access.anyModule}
          panels={{
            // Keyed by the module, so moving between two modules never shows the first one's workflows, approvals or history under the second one's name.
            workflows: <WorkflowsTab key={moduleKey ?? 'all'} moduleKey={moduleKey} />,
            approvals: <ApprovalsTab key={moduleKey ?? 'all'} moduleKey={moduleKey} />,
            history: <HistoryTab key={moduleKey ?? 'all'} moduleKey={moduleKey} />,
            automations: <AutomationsTab />,
            runs: <RunsTab />,
            system: <SystemJobsTab />,
          }}
        />
      </div>
    </ServiceShell>
  )
}
