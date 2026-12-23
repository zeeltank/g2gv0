'use client'

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { briefWeek, hasWorkingDay, normaliseWeek, personSchedule } from '@/lib/hrms/shift-schedule'
import { scheduleService, type DriftChoice, type ScheduleHistoryRow, type ScheduleOverviewRow } from '@/services/hrms/schedules'
import { ScheduleSummary } from './schedule-summary'
import { WeekStrip } from './week-strip'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

const SOURCE_LABEL: Record<string, string> = {
  baseline: 'Before the change',
  shift_assign: 'Put on a shift',
  hr_directory: 'Set by HR',
  department_apply: 'Department apply',
  employee_request: 'Employee request',
  hire: 'At hire',
  import: 'Import',
}

function dateText(value: string | null) {
  return value ? value.slice(0, 10) : null
}

type PersonScheduleSheetProps = {
  row: ScheduleOverviewRow | null
  onOpenChange: (open: boolean) => void
  /** Open the assign dialog for this person. */
  onChange: (row: ScheduleOverviewRow) => void
  /** Something was written; the list behind the sheet should be read again. */
  onChanged: (message: string) => void | Promise<void>
}

/**
 * One person's schedule: what they are on now, how it came about, and, when their hours no longer
 * match their shift, the two honest ways to settle it.
 *
 * Drift is SHOWN and never auto-fixed. "Use the shift's hours" writes the shift's week over theirs;
 * "Keep these hours" keeps what they have as hours of their own and takes them off the shift. Either way
 * the change is recorded, and it appears in the list below.
 */
export function PersonScheduleSheet({ row, onOpenChange, onChange, onChanged }: PersonScheduleSheetProps) {
  return (
    <Sheet open={row !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        {/* Keyed by the person: opening another one starts from a clean history and no leftover message. */}
        {row ? (
          <PersonBody key={row.user_id} row={row} onChange={onChange} onChanged={onChanged} />
        ) : (
          <div className="border-b border-border px-5 py-4 pr-12">
            <SheetTitle>Schedule</SheetTitle>
            <SheetDescription className="sr-only">One person&apos;s schedule</SheetDescription>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

function PersonBody({
  row,
  onChange,
  onChanged,
}: Pick<PersonScheduleSheetProps, 'onChange' | 'onChanged'> & { row: ScheduleOverviewRow }) {
  const { user } = useAuth()
  const [history, setHistory] = React.useState<ScheduleHistoryRow[] | null>(null)
  const [historyError, setHistoryError] = React.useState('')
  const [busy, setBusy] = React.useState<DriftChoice | null>(null)
  const [error, setError] = React.useState('')

  const userId = row.user_id

  const loadHistory = React.useCallback(async () => {
    setHistoryError('')
    try {
      const response = await scheduleService.history(getLaravelContext(user), userId)
      setHistory(response.data ?? [])
    } catch (cause) {
      setHistory([])
      setHistoryError(toMessage(cause, 'Could not load the history.'))
    }
  }, [user, userId])

  React.useEffect(() => {
    const handle = setTimeout(() => void loadHistory(), 0)
    return () => clearTimeout(handle)
  }, [loadHistory])

  async function resolve(choice: DriftChoice) {
    setBusy(choice)
    setError('')
    try {
      const response = await scheduleService.resolveDrift(getLaravelContext(user), userId, choice)
      await onChanged(response.message || (choice === 'use_shift' ? 'Now on the shift’s hours.' : 'Their own hours are kept.'))
      await loadHistory()
    } catch (cause) {
      setError(toMessage(cause, 'Could not settle this.'))
    } finally {
      setBusy(null)
    }
  }

  const schedule = personSchedule(
    {
      kind: row.kind,
      shift_id: row.shift_id,
      shift_name: row.shift_name,
      color: row.shift_color,
      category: row.category,
      week: row.week,
      drift: row.drift,
      drift_detail: row.drift_detail,
      since: row.since,
    },
    null,
  )

  return (
    <>
      <div className="border-b border-border px-5 py-4 pr-12">
        <SheetTitle>{row.name}</SheetTitle>
        <SheetDescription className="mt-1.5">
          {[row.employee_code, row.department_name].filter(Boolean).join(' · ') || 'No department'}
        </SheetDescription>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <ScheduleSummary schedule={schedule} onChange={() => onChange(row)} />

        {row.pending_request && (
          <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
            They have asked for a change. It is in Requests.
          </p>
        )}

        {row.drift && (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <p className="text-sm font-medium text-foreground">Settle the difference</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void resolve('use_shift')} disabled={busy !== null}>
                {busy === 'use_shift' ? 'Saving…' : 'Use the shift’s hours'}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void resolve('keep_hours')} disabled={busy !== null}>
                {busy === 'keep_hours' ? 'Saving…' : 'Keep these hours'}
              </Button>
            </div>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <section aria-label="History">
          <h3 className="mb-2 text-sm font-medium text-foreground">History</h3>
          {history === null ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : historyError ? (
            <p className="text-sm text-destructive">{historyError}</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has been changed since this was set up.</p>
          ) : (
            <ol className="flex flex-col">
              {history.map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 border-t border-border py-2.5 first:border-t-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-foreground">
                      {entry.kind === 'shift'
                        ? entry.shift_name ?? 'A shift'
                        : !hasWorkingDay(normaliseWeek(entry.week))
                          ? 'Not set'
                          : entry.kind === 'baseline' ? 'Hours before the change' : 'Own hours'}
                    </p>
                    {hasWorkingDay(normaliseWeek(entry.week)) && (
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{briefWeek(entry.week)}</p>
                    )}
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {dateText(entry.valid_from) ?? '—'} to {dateText(entry.valid_to) ?? 'now'}
                      {entry.source ? ` · ${SOURCE_LABEL[entry.source] ?? entry.source}` : ''}
                      {entry.set_by_name ? ` · ${entry.set_by_name}` : ''}
                    </p>
                    {entry.note && <p className="mt-0.5 text-xs text-muted-foreground">“{entry.note}”</p>}
                  </div>
                  <WeekStrip week={entry.week} size="sm" labels={false} muted={entry.valid_to !== null} className="shrink-0" />
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  )
}
