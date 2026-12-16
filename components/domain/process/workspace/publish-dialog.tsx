'use client'

import { useState } from 'react'

import { changeSummary, diffGraphs } from '@/lib/process/diff'
import { fetchVersions } from '@/lib/process/client'
import { toRows, type GraphModel } from '@/lib/process/steps'
import type { VersionRow } from '@/lib/process/types'
import { ActionDialog } from '../action-dialog'
import { useSource } from '../people'

const NO_VERSIONS: VersionRow[] = []
const SHOWN = 12

/**
 * "Publish": what changes for the people who use this process, before it does.
 *
 * Publishing makes the steps on screen the version that new runs use; runs already going keep the version they started on. The dialog compares the working copy with the last
 * published version, step by step, so nobody publishes a change they did not mean. The first publish says it is the first. If the copy has unsaved edits they are saved first,
 * and if that fails nothing is published and the dialog says so.
 */
export function PublishDialog({ open, onClose, processId, name, model, onConfirm }: { open: boolean; onClose: () => void; processId: number; name: string; model: GraphModel; onConfirm: () => Promise<string | null> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const versions = useSource(open ? () => fetchVersions(processId) : null, NO_VERSIONS, 'The earlier versions could not be loaded.', `publish-${processId}`)
  const last = versions.value.find((version) => version.is_current) ?? versions.value[0] ?? null
  const changes = last ? diffGraphs({ name: last.name, steps: last.steps, edges: last.edges }, { name, ...toRows(model) }) : []

  const confirm = async () => {
    setBusy(true)
    setError(null)
    const failure = await onConfirm()
    setBusy(false)
    if (failure) setError(failure)
  }

  const heading = versions.loading ? 'Comparing with the last version…' : last ? `Since version ${last.version}: ${changeSummary(changes)}` : 'This will be the first version.'

  return (
    <ActionDialog
      open={open}
      onClose={onClose}
      title="Publish this process"
      description="New runs use the published steps. Runs already going keep the version they started on."
      confirmLabel="Publish"
      busy={busy}
      error={error ?? versions.error}
      canConfirm={!versions.loading}
      onConfirm={() => void confirm()}
    >
      <div aria-live="polite" className="grid gap-2">
        <p className="text-sm font-medium text-foreground">{heading}</p>
        {changes.length > 0 ? (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-sm text-foreground">
            {changes.slice(0, SHOWN).map((change) => (
              <li key={`${change.kind}-${change.key ?? 'process'}-${change.text}`} className="break-words">
                {change.text}
              </li>
            ))}
            {changes.length > SHOWN ? <li className="text-muted-foreground">{`and ${changes.length - SHOWN} more`}</li> : null}
          </ul>
        ) : null}
      </div>
    </ActionDialog>
  )
}
