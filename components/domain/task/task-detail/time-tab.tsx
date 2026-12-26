'use client'

import { useCallback, useEffect, useState } from 'react'
import { Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { formatServerDateTime } from '@/lib/task/server-time'
import { clockText, elapsedSeconds, formatMinutes, startHint, type TimeEntriesData } from '@/lib/task/time-tracking'
import { taskService } from '@/services/task'

/**
 * The time spent on a task: a timer to start and stop, the total, and who worked when.
 *
 * It is a TAB of the task panel, not a row of its properties list: that list is mounted twice (the side column and the folded "Details"), and a running clock mounted twice would
 * tick twice and start two timers from two buttons. The tab body is built only while the tab is open, so the entries are read when it is opened.
 *
 * Start is offered to the person the task is assigned to (`canTrack` is the server's `can.update_status`) and only while the task is not completed. Stop is offered to whoever has a
 * timer of their own running here, as the server allows it: a timer started while the task was theirs can always be closed. The minutes are the server's: the clock below only shows
 * how long the open timer has run.
 */
export function TimeTab({ taskId, canTrack, completed, onChanged }: {
  taskId: string
  canTrack: boolean
  completed: boolean
  /** Called after a start or a stop, so the panel re-reads the task (its logged hours) and its history. */
  onChanged: () => void
}) {
  const [data, setData] = useState<TimeEntriesData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'start' | 'stop' | null>(null)
  const [now, setNow] = useState(() => new Date())

  const load = useCallback(async (): Promise<void> => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      setLoading(false)
      return
    }
    try {
      const response = await taskService.getTaskTimeEntries(context, taskId)
      setData(response.data)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the time entries.')
    } finally {
      setLoading(false)
    }
  }, [taskId])

  useEffect(() => {
    let active = true
    // Deferred so the load's first setState lands after this render, as the other tabs do.
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [load])

  const running = data?.running ?? null

  // The clock ticks only while this person's timer is open.
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [running])

  async function press(kind: 'start' | 'stop') {
    const context = getLaravelContext()
    setBusy(kind); setError('')
    try {
      if (kind === 'start') await taskService.startTaskTimer(context, taskId)
      else await taskService.stopTaskTimer(context, taskId)
      setNow(new Date())
      await load()
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That did not save.')
    } finally {
      setBusy(null)
    }
  }

  const entries = data?.entries ?? []
  const showStart = canTrack && !completed && !running
  const hint = startHint({ canTrack, completed, running: Boolean(running) })

  return (
    <div className="space-y-3 pt-3">
      {loading && <div className="flex h-24 items-center justify-center"><Spinner /></div>}

      {!loading && data && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-card p-3">
          <div>
            <p className="text-xs text-muted-foreground">Total time</p>
            <p className="text-lg font-semibold tabular-nums" data-testid="time-total">{formatMinutes(data.total_minutes)}</p>
          </div>
          {running && (
            <div>
              <p className="text-xs text-muted-foreground">Running</p>
              <p role="timer" aria-label="Time on the running timer" className="text-lg font-semibold tabular-nums">{clockText(elapsedSeconds(running.started_at, now))}</p>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {running && (
              <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void press('stop')}>
                {busy === 'stop' ? <Spinner className="size-4" /> : <Square className="mr-1.5 size-4" aria-hidden="true" />}Stop timer
              </Button>
            )}
            {showStart && (
              <Button type="button" disabled={busy !== null} onClick={() => void press('start')}>
                {busy === 'start' ? <Spinner className="size-4" /> : <Play className="mr-1.5 size-4" aria-hidden="true" />}Start timer
              </Button>
            )}
          </div>
          {hint && <p className="basis-full text-xs text-muted-foreground">{hint}</p>}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}

      {!loading && data && entries.length === 0 && (
        <p className="rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground">
          No time has been tracked on this task yet.
        </p>
      )}

      {entries.length > 0 && (
        <ul aria-label="Time entries" className="space-y-1">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-1 py-1 text-sm hover:bg-accent/50">
              <span className="min-w-0 break-words">
                <span className="font-medium">{entry.user ?? 'Someone'}</span>
                <span className="text-muted-foreground"> · {formatServerDateTime(entry.started_at)}</span>
              </span>
              <span className="tabular-nums">{entry.running ? 'Running' : formatMinutes(entry.minutes)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
