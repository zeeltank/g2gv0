'use client'

import { Suspense, lazy, useMemo, useState } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { fetchRun, fetchRuns } from '@/lib/process/client'
import { mapFrameHeight, mapSentences } from '@/lib/process/map-layout'
import { fromDetail, listSteps, type GraphModel } from '@/lib/process/steps'
import type { RunStepState } from '@/lib/process/types'
import { useLoad } from '../use-load'

// The picture library is large and only this tab uses it, so it is fetched when the tab is first opened.
const ProcessMap = lazy(() => import('./process-map').then((loaded) => ({ default: loaded.ProcessMap })))

/**
 * The Map tab: the process as a picture, read-only, with the same thing written out as text under it.
 *
 * Choosing a run in progress draws that run's own steps and colours each by where it has got to: done, now, next, upcoming. The text is for anyone who cannot see the
 * picture, and for anyone who would rather read.
 */
export function MapTab({ processId, model }: { processId: number; model: GraphModel }) {
  const [runId, setRunId] = useState('')
  const running = useLoad(() => fetchRuns({ process_id: processId, status: 'running', limit: 20 }), 'The runs could not be loaded.', String(processId))
  const chosen = useLoad(() => (runId ? fetchRun(Number(runId)) : Promise.resolve(null)), 'That run could not be loaded.', runId)

  const run = runId ? chosen.data : null
  const shown = useMemo(() => (run ? fromDetail(run.definition) : model), [run, model])
  const states = useMemo(() => (run ? (Object.fromEntries(run.steps.map((step) => [step.node_key, step.state])) as Record<string, RunStepState>) : null), [run])
  const options = running.data?.rows ?? []

  return (
    <div className="space-y-4">
      {options.length > 0 ? (
        <div className="max-w-sm">
          <Field label="Show the progress of a run" error={chosen.error ?? undefined}>
            {(control) => (
              <NativeSelect {...control} value={runId} onChange={(event) => setRunId(event.target.value)}>
                <option value="">No run, just the steps</option>
                {options.map((option) => (
                  <option key={option.id} value={String(option.id)}>
                    {option.subject_label || option.name || `Run ${option.id}`}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
      ) : null}

      <Suspense fallback={<Skeleton style={{ height: mapFrameHeight(listSteps(shown).length) }} className="w-full" />}>
        <ProcessMap model={shown} states={states} />
      </Suspense>

      <details className="rounded-lg border border-border bg-card px-4 py-3">
        <summary className="cursor-pointer rounded-sm text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Read this map as text</summary>
        <ol className="mt-3 space-y-2 text-sm text-foreground">
          {mapSentences(shown).map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}
