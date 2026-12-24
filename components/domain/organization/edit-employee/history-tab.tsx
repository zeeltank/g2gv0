'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { getLaravelContext } from '@/lib/laravel-context'
import { employeeRecordService, type EmployeeHistory, type HistoryGroup, type HistoryItem } from '@/services/organization/employee-record'
import { changeLine, GROUPS, groupLabel, rowsOf, sinceLine } from './profile/history-model'
import type { DrawerEmployee } from './profile/employee-model'
import { Loading, PlainState, Purpose } from './profile/parts'
import { dataOf, readProblem, sentenceOf, statusOf } from './profile/shared'
import { useLoaded } from './profile/use-loaded'

export const HISTORY_REFUSED = "You do not have access to this person's record."

type More = { key: string; items: HistoryItem[]; next: string | null }

/**
 * What changed about the person, newest first, as a register: the date and time down the left (the date once for each day), what happened and who did it on the right.
 * Personal details the server hides are said to have changed, with no values. The page is 30; "Show more" reads the next. Nothing is read from before recording began,
 * and the last line says when that was.
 */
export function HistoryTab({ employee, refreshKey = 0 }: {
  employee: DrawerEmployee
  /** Changes whenever the shell saved something, so the list reads again. */
  refreshKey?: number
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const employeeId = Number(employee.id)
  const [group, setGroup] = useState<HistoryGroup | null>(null)
  const key = `history-${employeeId}-${group ?? 'all'}-${refreshKey}`

  const first = useLoaded<EmployeeHistory>(key, async () => dataOf(await employeeRecordService.history(context, employeeId, { group })))

  // The pages after the first, kept with the key they were read for: a new group, a new person or a save makes them stale at once, with no effect to clear them.
  const [more, setMore] = useState<More | null>(null)
  const [reading, setReading] = useState(false)
  const [moreProblem, setMoreProblem] = useState('')
  const extra = more !== null && more.key === key ? more : null

  const readMore = async (cursor: string) => {
    if (reading) return
    setReading(true)
    setMoreProblem('')
    try {
      const page = dataOf(await employeeRecordService.history(context, employeeId, { cursor, group }))
      setMore((previous) => ({ key, items: [...(previous !== null && previous.key === key ? previous.items : []), ...page.items], next: page.next_cursor }))
    } catch (cause) {
      setMoreProblem(sentenceOf(cause, 'More could not be loaded'))
    } finally {
      setReading(false)
    }
  }

  const filters = (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
      {[{ id: null, label: groupLabel(null) }, ...GROUPS].map((entry) => {
        const current = entry.id === group
        return (
          <button
            key={entry.id ?? 'all'}
            type="button"
            aria-pressed={current}
            onClick={() => setGroup(entry.id)}
            className={cn(
              'h-7 cursor-pointer rounded-lg px-3 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              current ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            {entry.label}
          </button>
        )
      })}
    </div>
  )

  const head = <><Purpose>What changed about this person, newest first.</Purpose>{filters}</>

  if (first.state.status === 'loading') return <div className="space-y-4">{head}<Loading>Loading history…</Loading></div>

  if (first.state.status === 'failed') {
    return (
      <div className="space-y-4">
        {head}
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={first.reload}>Try again</Button>}>
          {statusOf(first.state.cause) === 403 ? HISTORY_REFUSED : readProblem(first.state.cause, 'History could not be loaded')}
        </PlainState>
      </div>
    )
  }

  const page = first.state.value
  const items = [...page.items, ...(extra?.items ?? [])]
  const next = extra ? extra.next : page.next_cursor
  const rows = rowsOf(items)
  const since = sinceLine(page.recorded_since, group)

  return (
    <div className="space-y-4" aria-busy={first.refreshing}>
      {head}

      {rows.length === 0 ? (
        <PlainState>{group === null ? 'Nothing has been recorded for this person yet.' : `Nothing recorded under ${groupLabel(group)} yet.`}</PlainState>
      ) : (
        <ol className="border-t border-border">
          {rows.map(({ item, day, time, startsDay }) => (
            <li key={item.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 border-b border-border py-3">
              <div className="text-xs tabular-nums leading-5 text-muted-foreground">
                {startsDay && <time dateTime={item.occurred_at} className="block">{day}</time>}
                {time && <span className="block">{time}</span>}
              </div>
              <div className="min-w-0 space-y-1">
                <p className="break-words text-sm font-medium text-foreground">{item.title}</p>
                {item.changes.map((change, index) => (
                  <p key={`${change.label}-${index}`} className="break-words text-sm text-muted-foreground">{changeLine(change)}</p>
                ))}
                {item.note && <p className="break-words text-sm text-muted-foreground">Reason: {item.note}</p>}
                {item.actor && <p className="text-xs text-muted-foreground">by {item.actor.name}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {next && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => { void readMore(next) }}>{reading ? 'Loading…' : 'Show more'}</Button>
          {moreProblem && <p role="alert" className="text-sm text-destructive">{moreProblem}</p>}
        </div>
      )}

      {since && <p className="text-xs tabular-nums text-muted-foreground">{since}</p>}
    </div>
  )
}
