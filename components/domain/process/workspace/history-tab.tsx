'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { useConfirm } from '@/components/shared/scaffolds'
import { fetchVersions, restoreVersion } from '@/lib/process/client'
import { changeSummary, diffGraphs } from '@/lib/process/diff'
import { messageOf } from '@/lib/process/errors'
import { formatDateTime } from '@/lib/process/format'
import type { VersionRow } from '@/lib/process/types'
import { Notice } from '../notice'
import { useLoad } from '../use-load'

/**
 * What changed in a version: the one sentence above the list, and the list itself. The list is the server's own when it sent sentences, otherwise the step-by-step comparison
 * with the version before it. The sentence is the server's own when it sent one ("3 steps changed."), otherwise it is counted from that comparison.
 */
function changesOf(versions: VersionRow[], index: number): { summary: string; lines: string[] } {
  const version = versions[index]
  if (version.changes) return { summary: version.changes.length === 0 ? 'No changes' : `${version.changes.length} ${version.changes.length === 1 ? 'change' : 'changes'}`, lines: version.changes }

  const earlier = versions[index + 1]
  const found = diffGraphs(earlier ? { name: earlier.name, steps: earlier.steps, edges: earlier.edges } : null, { name: version.name, steps: version.steps, edges: version.edges })

  return { summary: version.summary ?? (earlier ? changeSummary(found) : 'The first version'), lines: found.map((change) => change.text) }
}

/**
 * The History tab: every published version, newest first, each compared step by step with the one before, and a way to restore an earlier one.
 *
 * Restoring does not rewrite history: the old steps become the working copy and the process stays published, and the version number goes on rising when it is published
 * again. Runs already going are never touched.
 */
export function HistoryTab({ processId, canRestore, onRestored }: { processId: number; canRestore: boolean; onRestored: () => void }) {
  const versions = useLoad(() => fetchVersions(processId), 'The versions could not be loaded.', String(processId))
  const { confirm, confirmDialog } = useConfirm()
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const list = versions.data ?? []

  const restore = async (version: VersionRow) => {
    const yes = await confirm({
      title: `Restore version ${version.version}?`,
      description: `The steps of version ${version.version} come back as the working copy, nothing is published, and runs already going are not affected.`,
      confirmLabel: 'Restore version',
      tone: 'default',
    })
    if (!yes) return
    setBusy(version.version)
    setError(null)

    try {
      await restoreVersion(processId, version.version)
      onRestored()
    } catch (cause) {
      setError(messageOf(cause, 'The version could not be restored.'))
    } finally {
      setBusy(null)
    }
  }

  if (versions.error && !versions.data) return <ErrorState title="The versions could not be loaded" description={versions.error} retry={versions.reload} className="py-12" />

  if (versions.loading && !versions.data) {
    return (
      <div role="status" aria-label="Loading versions" className="space-y-2">
        {Array.from({ length: 3 }, (_value, index) => (
          <Skeleton key={index} className="h-16 w-full" />
        ))}
      </div>
    )
  }

  if (list.length === 0) return <EmptyState title="Not published yet" description="Each time you publish, the steps are kept here as a numbered version." className="py-12" />

  return (
    <div className="space-y-3">
      {error ? <Notice tone="error">{error}</Notice> : null}
      <ol className="space-y-2">
        {list.map((version, index) => {
          const { summary, lines } = changesOf(list, index)

          return (
            <li key={version.version} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h3 className="text-sm font-medium text-foreground">Version {version.version}</h3>
                {version.is_current ? (
                  <StatusBadge variant="active" size="sm">
                    Current
                  </StatusBadge>
                ) : null}
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  {[formatDateTime(version.created_at), version.created_by_name ? `by ${version.created_by_name}` : ''].filter(Boolean).join(' ')}
                </p>
                {canRestore && !version.is_current ? (
                  <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void restore(version)} aria-label={`Restore version ${version.version}`}>
                    {busy === version.version ? 'Restoring…' : 'Restore this version'}
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-foreground/80">{summary}</p>
              {lines.length > 0 ? (
                <details className="mt-2">
                  <summary className="cursor-pointer rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">What changed</summary>
                  <ul className="mt-2 space-y-1 text-sm text-foreground">
                    {lines.map((line) => (
                      <li key={line} className="break-words">
                        {line}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          )
        })}
      </ol>
      {confirmDialog}
    </div>
  )
}
