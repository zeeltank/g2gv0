'use client'

/**
 * One run of a process: `/platform-services/add-process/runs/<id>`.
 *
 * Reachable by anyone who holds a step of the run (this is where a task's "From process" chip leads), so the page asks for nothing but a signed-in person: what each
 * person sees and may do is decided by `ProcessRunView` from what the server says about them. The page is only a frame around it.
 */

import { Suspense, useState } from 'react'
import { useParams } from 'next/navigation'

import { ProcessRunView } from '@/components/domain/process'
import { MY_TASKS_HREF } from '@/components/domain/process/no-access'
import { EmptyState } from '@/components/ui/empty-state'
import { PlatformShell } from '@/components/shell/platform-shell'
import { usePlatformServicesAccess } from '@/hooks/use-platform-services-access'

export default function RunPage() {
  return (
    <Suspense fallback={null}>
      <RunScreen />
    </Suspense>
  )
}

function RunScreen() {
  const params = useParams<{ runId: string }>()
  const id = Number(params.runId)
  // The run's title is who or what it is about (or, failing that, its process): the run view says it once it has read the run.
  const [title, setTitle] = useState<string | null>(null)
  // A person who only holds a step of a run has no right to the Process builder's own pages: a link to a door that is shut would be a dead end, so they are sent to their tasks.
  const access = usePlatformServicesAccess()
  const mayOpenHub = access.anyModule || access.processBuilder

  return (
    <PlatformShell
      backHref={access.loading ? undefined : mayOpenHub ? '/platform-services/add-process' : MY_TASKS_HREF}
      backLabel={mayOpenHub ? 'All processes' : 'My tasks'}
      eyebrow="Process builder"
      title={title ?? 'Process run'}
    >
      <div className="mt-6">
        {Number.isInteger(id) && id > 0 ? <ProcessRunView runId={id} onTitle={setTitle} /> : <EmptyState title="There is no such run" description="The address does not name a run. Open one from a task or from the process it belongs to." />}
      </div>
    </PlatformShell>
  )
}
