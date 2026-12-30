'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { getLaravelContext } from '@/lib/laravel-context'
import { dutyLinksService, type DutyDecision, type DutyProposal } from '@/services/task/duty-links'

/**
 * THE "DUTY LINKS" LIST: tasks that were made without a job-role duty, each with the duty it looks like, for a manager to say yes or no to (S1, 30 Dec 2026, item B).
 *
 * NOTHING IS LINKED ON ITS OWN. The list is read-only until a person presses Approve (one row, or the ticked rows together) or Skip; each Approve links ONE task to ONE duty, with an audit entry, and a
 * task that got a duty some other way in the meantime says so instead of being overwritten. A row stays in place and shows what happened ("Linked", "Skipped"), so the list does not jump while somebody works
 * down it. The server decides who may see this (managers and HR, for the people they reach): anybody else is told so in a plain sentence.
 */

type Row = { state: 'open' | 'busy' | 'linked' | 'skipped' | 'already' | 'refused'; note?: string }

const PAGE = 25
const WORDS: Record<string, string> = {
  not_found: 'This task is not there any more.',
  no_task: 'This task is not there any more.',
  forbidden: 'This task belongs to somebody you do not manage.',
  no_duty: 'That duty is not on your organisation\'s list.',
}

/** What a decision from the server means for a row. */
export function rowFor(decision: DutyDecision | undefined): Row {
  if (!decision) return { state: 'refused', note: 'No answer for this task.' }
  if (decision.status === 'linked') return { state: 'linked' }
  if (decision.status === 'skipped') return { state: 'skipped' }
  if (decision.status === 'already') return { state: 'already', note: 'It already has a duty.' }
  return { state: 'refused', note: WORDS[decision.status] ?? 'This could not be done.' }
}

const dueWords = (day: string | null) => (day ? `due ${day}` : 'no due date')

export function DutyLinksView({ onOpenTask }: { onOpenTask?: (taskId: string) => void }) {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'refused' | 'failed'>('loading')
  const [items, setItems] = useState<DutyProposal[]>([])
  const [more, setMore] = useState(false)
  const [next, setNext] = useState(0)
  const [rows, setRows] = useState<Record<number, Row>>({})
  const [picked, setPicked] = useState<readonly number[]>([])
  const [notice, setNotice] = useState('')
  const started = useRef(false)

  const load = useCallback(async (offset: number) => {
    try {
      const response = await dutyLinksService.proposals(getLaravelContext(), { limit: PAGE, offset })
      setItems((previous) => (offset === 0 ? response.data : [...previous, ...response.data]))
      setMore(Boolean(response.meta?.more))
      setNext(Number(response.meta?.next_offset ?? offset + response.data.length))
      setPhase('ready')
    } catch (cause) {
      setPhase((cause as { status?: number })?.status === 403 ? 'refused' : 'failed')
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    void load(0)
  }, [load])

  const settle = (decisions: DutyDecision[]) => {
    setRows((previous) => {
      const merged = { ...previous }
      for (const decision of decisions) merged[decision.task_id] = rowFor(decision)
      return merged
    })
    setPicked((previous) => previous.filter((id) => !decisions.some((decision) => decision.task_id === id)))
  }

  const decide = async (taskIds: number[], approve: boolean) => {
    if (taskIds.length === 0) return
    setNotice('')
    setRows((previous) => ({ ...previous, ...Object.fromEntries(taskIds.map((id) => [id, { state: 'busy' } as Row])) }))
    try {
      const context = getLaravelContext()
      const response = approve
        ? await dutyLinksService.approve(context, taskIds.map((id) => ({ task_id: id, duty_id: items.find((item) => item.task_id === id)?.duty_id ?? 0 })))
        : await dutyLinksService.skip(context, taskIds.map((id) => ({ task_id: id })))
      settle(response.data)
      const linked = response.data.filter((decision) => decision.status === 'linked').length
      setNotice(approve ? `${linked} task${linked === 1 ? '' : 's'} linked to a duty.` : `${taskIds.length} skipped.`)
    } catch (cause) {
      // One row the server refused (403, 404, 422) arrives as an error carrying its own sentence; anything else is a failed call.
      const note = cause instanceof Error && cause.message ? cause.message : 'Could not be saved. Try again.'
      setRows((previous) => ({ ...previous, ...Object.fromEntries(taskIds.map((id) => [id, { state: 'refused', note } as Row])) }))
    }
  }

  if (phase === 'loading') {
    return <div role="status" aria-busy="true" className="space-y-3"><span className="sr-only">Loading the duty links</span>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
  }
  if (phase === 'refused') {
    return <p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Duty links are for managers and HR.</p>
  }
  if (phase === 'failed') {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <span>The duty links could not be loaded.</span>
        <Button type="button" variant="outline" size="sm" onClick={() => { setPhase('loading'); void load(0) }}>Try again</Button>
      </div>
    )
  }

  const open = items.filter((item) => (rows[item.task_id]?.state ?? 'open') === 'open')

  return (
    <section aria-label="Duty links" className="space-y-4">
      <p className="text-sm text-muted-foreground">
        These tasks were made without a job-role duty. Each looks like one duty of its person&apos;s role. <span className="text-foreground">Nothing is linked until you approve it.</span>
      </p>

      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/5 p-2 text-sm text-success">{notice}</p>}

      {items.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Nothing to link: no task of the people you manage looks like a duty of their role.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={picked.length === 0} onClick={() => void decide([...picked], true)}>Approve selected{picked.length > 0 ? ` (${picked.length})` : ''}</Button>
            <Button type="button" size="sm" variant="outline" disabled={picked.length === 0} onClick={() => void decide([...picked], false)}>Skip selected</Button>
            <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => { setRows({}); setPicked([]); setNotice(''); setPhase('loading'); void load(0) }}><RefreshCw className="size-3.5" aria-hidden="true" />Refresh list</Button>
          </div>

          <ul className="divide-y rounded-2xl border bg-card">
            {items.map((item) => {
              const row = rows[item.task_id] ?? { state: 'open' as const }
              const busy = row.state === 'busy'
              const done = row.state === 'linked' || row.state === 'skipped' || row.state === 'already'
              return (
                <li key={item.task_id} data-duty-row={item.task_id} aria-busy={busy || undefined} className={`grid gap-x-4 gap-y-2 px-4 py-3 @2xl:grid-cols-[auto_1fr_auto] ${done ? 'bg-muted/40' : ''}`}>
                  <div className="flex items-start pt-1">
                    {row.state === 'open' || row.state === 'refused'
                      ? <Checkbox size="sm" checked={picked.includes(item.task_id)} onCheckedChange={() => setPicked((previous) => (previous.includes(item.task_id) ? previous.filter((id) => id !== item.task_id) : [...previous, item.task_id]))} aria-label={`Select ${item.title}`} />
                      : done ? <Check className="size-4 text-muted-foreground" aria-hidden="true" /> : <span className="size-4" />}
                  </div>
                  <div className="min-w-0 space-y-1">
                    {onOpenTask
                      ? <button type="button" onClick={() => onOpenTask(String(item.task_id))} className="block max-w-full truncate rounded-sm text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" title={item.title}>{item.title}</button>
                      : <p className="truncate text-sm font-medium" title={item.title}>{item.title}</p>}
                    <p className="text-xs text-muted-foreground">{[item.assignee || `Person ${item.assignee_id}`, dueWords(item.due_date), item.status.toLowerCase() || 'pending'].join(' · ')}</p>
                    <p className="text-sm"><span className="text-muted-foreground">Looks like the duty: </span><span className="break-words">{item.duty}</span><span className="text-xs text-muted-foreground"> · {item.jobrole} · {Math.round(item.score * 100)}% alike</span></p>
                    {row.note && <p role="alert" className="text-xs text-destructive">{row.note}</p>}
                  </div>
                  <div className="flex items-start gap-2 @2xl:justify-end">
                    {row.state === 'linked' && <span className="text-sm text-muted-foreground">Linked</span>}
                    {row.state === 'skipped' && <span className="text-sm text-muted-foreground">Skipped</span>}
                    {row.state === 'already' && <span className="text-sm text-muted-foreground">Already linked</span>}
                    {(row.state === 'open' || row.state === 'busy' || row.state === 'refused') && (
                      <>
                        <Button type="button" size="sm" variant="outline" aria-disabled={busy} aria-label={`Skip ${item.title}`} onClick={() => { if (!busy) void decide([item.task_id], false) }}>Skip</Button>
                        <Button type="button" size="sm" aria-disabled={busy} aria-label={`Approve the duty for ${item.title}`} onClick={() => { if (!busy) void decide([item.task_id], true) }}>{busy ? 'Saving…' : 'Approve'}</Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{open.length} of {items.length} shown still to decide</span>
            {more && <Button type="button" variant="outline" size="sm" onClick={() => void load(next)}>Show more</Button>}
          </div>
        </>
      )}
    </section>
  )
}
