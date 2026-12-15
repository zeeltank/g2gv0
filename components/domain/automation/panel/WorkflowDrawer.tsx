'use client'

import { useCallback, useEffect, useState } from 'react'
import { Pencil, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { getAutomation, listAutomationRuns, type AutomationDetail, type AutomationRow, type AutomationRun } from '@/lib/platform/automations'
import { errorInfo, type ErrorInfo } from '@/lib/automation/errors'
import { attentionLine, ownerLine, rowActions, whenIntro, type RowActionId } from '@/lib/automation/rows'
import { settingsLines } from '@/lib/automation/settings-words'
import { runStatusLook, workflowStatusLook } from '@/lib/automation/status'
import { formatInZone } from '@/lib/automation/time'
import type { ActionNotice } from './use-workflow-actions'
import { HistoryAnchor, TEXT_LINK, type HistoryLink } from './HistoryAnchor'
import { BUTTON_TOUCH } from './look'
import { Notice, SignInAgain } from './Notice'
import { StatusChip } from './StatusChip'

const RECENT = 5

interface Loaded {
  detail: AutomationDetail | null
  runs: AutomationRun[] | null
  detailError: ErrorInfo | null
  runsError: string | null
}

/**
 * One workflow in a drawer: the sentence, when it runs next, how its last runs went, who changed it when, how it behaves in words, and, for a draft, what is still to do.
 * The buttons are the row's, from the server's `can`, and a change made here is read back, so the drawer never shows a status the workflow no longer has.
 */
export function WorkflowDrawer({ row, notice, busy, history, leftTheList, onAction, onEdit, onClose }: {
  row: AutomationRow
  notice: ActionNotice | undefined
  busy: boolean
  history: HistoryLink
  /** Why the workflow is no longer among the rows of the list (a filter no longer matches it), or null while it is. The drawer stays open and says so. */
  leftTheList: string | null
  /** Runs the action and settles when it is done: true when what the server holds changed (the change was accepted, or the workflow was not what the row said), so the drawer reads the workflow again. */
  onAction: (action: Exclude<RowActionId, 'edit'>, row: AutomationRow) => Promise<boolean>
  onEdit: (row: AutomationRow) => void
  onClose: () => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    queueMicrotask(async () => {
      const [detail, runs] = await Promise.allSettled([getAutomation(row.id), listAutomationRuns({ automation_id: row.id, limit: RECENT })])
      if (!alive) return
      setLoaded({
        detail: detail.status === 'fulfilled' ? detail.value : null,
        runs: runs.status === 'fulfilled' ? runs.value.rows : null,
        detailError: detail.status === 'rejected' ? errorInfo(detail.reason, 'This workflow could not be loaded. Check your connection and try again.') : null,
        runsError: runs.status === 'rejected' ? errorInfo(runs.reason, 'Its recent runs could not be loaded.').message : null,
      })
    })

    return () => { alive = false }
  }, [row.id, attempt])

  const reread = useCallback(() => setAttempt((value) => value + 1), [])
  const act = useCallback(async (action: Exclude<RowActionId, 'edit'>) => {
    const changed = await onAction(action, row)
    // An archived workflow is gone: reading it again would only answer "no such workflow" while the drawer is closing.
    if (changed && action !== 'archive') reread()
  }, [onAction, row, reread])

  // What is drawn is the freshest of the two: the list's row until the detail arrives, then the detail (which carries the same fields and is read again after a change).
  const current: AutomationRow = loaded?.detail ?? row
  const actions = rowActions(current)
  const zone = current.zone
  const attention = attentionLine(current)
  const detail = loaded?.detail ?? null

  return (
    <RecordDrawer
      open
      onClose={onClose}
      title={row.name}
      description={`${current.scope_label}. Owner: ${ownerLine(current)}.`}
      width="lg"
      busy={busy}
      footer={(requestClose) => (
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" className={BUTTON_TOUCH} onClick={requestClose} disabled={busy}>Close</Button>
          {actions.some((a) => a.id === 'archive') && <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} onClick={() => void act('archive')}>Archive</Button>}
          {actions.some((a) => a.id === 'pause') && <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} onClick={() => void act('pause')}>Pause</Button>}
          {actions.some((a) => a.id === 'resume') && <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} onClick={() => void act('resume')}>Start again</Button>}
          {actions.some((a) => a.id === 'run') && (
            <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} aria-busy={busy || undefined} onClick={() => void act('run')}>
              <Play className="size-4" strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Working…' : 'Run now'}
            </Button>
          )}
          {actions.some((a) => a.id === 'edit') && (
            <Button type="button" className={BUTTON_TOUCH} disabled={busy} onClick={() => onEdit(current)}>
              <Pencil className="size-4" strokeWidth={1.5} aria-hidden="true" />
              Edit
            </Button>
          )}
        </div>
      )}
    >
      <div className="space-y-6">
        {notice && (
          <Notice tone={notice.tone}>
            <span className="min-w-0 break-words">{notice.text}</span>
            {notice.signedOut && <SignInAgain />}
          </Notice>
        )}

        {leftTheList && <Notice tone="info"><span className="min-w-0 break-words">{leftTheList}</span></Notice>}

        <section className="space-y-2" aria-label="What it does">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip look={workflowStatusLook(current.status)} />
          </div>
          {current.sentence.trim() !== '' && <p className="break-words text-sm text-foreground">{current.sentence}</p>}
          {current.description && <p className="break-words text-sm text-muted-foreground">{current.description}</p>}
          {attention && <p className="break-words text-sm text-foreground">{attention}</p>}
        </section>

        {loaded === null && (
          <div role="status" aria-label="Loading this workflow" className="space-y-3">
            <Skeleton className="h-16 rounded-lg motion-reduce:animate-none" />
            <Skeleton className="h-24 rounded-lg motion-reduce:animate-none" />
          </div>
        )}

        {loaded?.detailError && (
          <ErrorState
            className="py-8"
            title="This workflow could not be loaded"
            description={loaded.detailError.message}
            action={loaded.detailError.signedOut ? <SignInAgain /> : <Button type="button" className={BUTTON_TOUCH} onClick={reread}>Try again</Button>}
          />
        )}

        {detail && (
          <>
            {detail.problems && Object.keys(detail.problems).length > 0 && (
              <section className="space-y-2" aria-labelledby={`still-${row.id}`}>
                <h3 id={`still-${row.id}`} className="text-sm font-medium text-foreground">Still to do</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                  {Object.entries(detail.problems).map(([where, sentence]) => <li key={where} className="break-words">{sentence}</li>)}
                </ul>
              </section>
            )}

            <section className="space-y-2" aria-labelledby={`when-${row.id}`}>
              <h3 id={`when-${row.id}`} className="text-sm font-medium text-foreground">When</h3>
              <p className="text-sm text-muted-foreground">{whenIntro(detail)}</p>
              {detail.status === 'active' && detail.trigger_kind === 'schedule' && detail.next_runs.length > 0 && (
                <ol className="space-y-1 text-sm text-foreground">
                  {detail.next_runs.map((time) => <li key={time.utc}>{time.label}</li>)}
                </ol>
              )}
            </section>

            <section className="space-y-2" aria-labelledby={`recent-${row.id}`}>
              <h3 id={`recent-${row.id}`} className="text-sm font-medium text-foreground">Recent runs</h3>
              {loaded?.runsError && <p className="text-sm text-foreground">{loaded.runsError}</p>}
              {loaded?.runs && loaded.runs.length === 0 && <p className="text-sm text-muted-foreground">It has not run yet.</p>}
              {loaded?.runs && loaded.runs.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {loaded.runs.map((run) => (
                    <li key={run.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3 text-sm">
                      <StatusChip look={runStatusLook(run.status, run.status_label)} />
                      <span className="min-w-0 flex-1 break-words text-foreground">{run.summary || run.reason || run.why}</span>
                      <span className="break-words text-xs text-muted-foreground">{run.finished_at?.label ?? run.created_at?.label ?? ''}</span>
                    </li>
                  ))}
                </ul>
              )}
              <HistoryAnchor link={history} workflowId={row.id} className={TEXT_LINK}>See all in Run history</HistoryAnchor>
            </section>

            <section className="space-y-2" aria-labelledby={`how-${row.id}`}>
              <h3 id={`how-${row.id}`} className="text-sm font-medium text-foreground">How it behaves</h3>
              <dl className="space-y-2 text-sm">
                {settingsLines(detail.definition.settings, detail.schedule, detail.trigger_kind).map((line) => (
                  <div key={line.label}>
                    <dt className="text-muted-foreground">{line.label}</dt>
                    <dd className="break-words text-foreground">{line.text}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="space-y-2" aria-labelledby={`versions-${row.id}`}>
              <h3 id={`versions-${row.id}`} className="text-sm font-medium text-foreground">Versions</h3>
              {detail.versions.length === 0
                ? <p className="text-sm text-muted-foreground">{detail.is_draft ? 'Nothing has been published yet. It is still a draft.' : 'No earlier versions.'}</p>
                : (
                  <ul className="space-y-2 text-sm">
                    {detail.versions.map((version) => (
                      <li key={version.version} className="break-words">
                        <span className="font-medium text-foreground">Version {version.version}</span>
                        <span className="text-muted-foreground">
                          {' '}by {version.by ?? 'someone'}{version.at ? `, ${formatInZone(version.at, zone) ?? ''}` : ''}
                        </span>
                        {version.summary && <p className="text-foreground">{version.summary}</p>}
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          </>
        )}
      </div>
    </RecordDrawer>
  )
}
