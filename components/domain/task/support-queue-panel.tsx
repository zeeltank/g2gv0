'use client'

import { useEffect, useState } from 'react'
import { LifeBuoy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  claimFailure,
  claimedMessage,
  pageAfterRefresh,
  shouldShowSupportQueue,
  ticketAge,
  ticketNumber,
  type SupportQueue,
  type SupportTicket,
} from '@/lib/task/support-queue'
import { taskService } from '@/services/task'
import { PriorityBadge } from './priority-badge'

const PER_PAGE = 5

/**
 * "Support tickets waiting for someone", inside My Tasks.
 *
 * Any employee can pick up a ticket nobody holds; the server makes it a task of theirs, linked to the ticket, and exactly one person wins when two try at once. This is a secondary
 * strip on a screen people open all day, so it draws nothing when the feature is off, the queue is empty, or the queue could not be read: My Tasks is then exactly what it was.
 * No new route, no new sidebar entry. `onClaimed` carries the success sentence to My Tasks, which shows it in its own banner and reloads the list.
 */
export function SupportQueuePanel({ onClaimed }: { onClaimed: (message: string) => void }) {
  const [queue, setQueue] = useState<SupportQueue | null>(null)
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [claimingId, setClaimingId] = useState<number | null>(null)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let active = true
    // Deferred so the load's first setState lands after this render.
    queueMicrotask(async () => {
      if (!active) return
      const context = getLaravelContext()
      if (!isLaravelContextReady(context)) return
      try {
        const response = await taskService.getSupportQueue(context, { page, perPage: PER_PAGE })
        if (!active) return
        const data = response.data
        // The last ticket on this page was just picked up and the page is gone: step back to the last page that exists.
        const target = pageAfterRefresh(page, data.meta?.per_page ?? PER_PAGE, data.meta?.total ?? 0)
        if (target < page) { setPage(target); return }
        setQueue(data)
      } catch {
        // A secondary strip: a queue that cannot be read draws nothing, it does not break My Tasks.
        if (active) setQueue(null)
      }
    })
    return () => { active = false }
  }, [page, reloadKey])

  const claim = async (ticket: SupportTicket) => {
    if (claimingId !== null) return
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) { setProblem('Your ERP session is unavailable. Please sign in again.'); return }

    setClaimingId(ticket.id); setProblem('')
    try {
      await taskService.claimSupportTicket(context, ticket.id)
      setReloadKey((value) => value + 1)
      onClaimed(claimedMessage(ticket))
    } catch (reason) {
      const failure = claimFailure(reason)
      setProblem(failure.message)
      if (failure.refreshQueue) setReloadKey((value) => value + 1)
    } finally {
      setClaimingId(null)
    }
  }

  const visible = shouldShowSupportQueue(queue)
  // A refused pick-up of the last waiting ticket empties the list; its sentence must outlive the list.
  if (!visible && !problem) return null

  const meta = queue?.meta
  const tickets = queue?.tickets ?? []
  const total = meta?.total ?? tickets.length
  const lastPage = Math.max(1, Math.ceil(total / (meta?.per_page || PER_PAGE)))
  const busy = claimingId !== null

  return (
    <section
      aria-labelledby={visible ? 'support-queue-heading' : undefined}
      aria-label={visible ? undefined : 'Support tickets waiting for someone'}
      className="rounded-xl border bg-card/40 p-4"
    >
      {visible && (
        <>
          <div className="flex items-center justify-between gap-3">
            <h2 id="support-queue-heading" className="flex items-center gap-2 text-sm font-semibold">
              <LifeBuoy className="size-4 text-muted-foreground" aria-hidden="true" />
              Support tickets waiting for someone
            </h2>
            <span className="text-xs text-muted-foreground">{total} waiting</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Nobody holds these yet. Pick one up and it becomes your task.</p>

          <ul className="mt-3 divide-y rounded-lg border bg-background" aria-busy={busy}>
            {tickets.map((ticket) => {
              const age = ticketAge(ticket.created_at)
              const label = `${ticketNumber(ticket)}: ${ticket.title}`
              return (
                <li key={ticket.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={label}>
                      <span className="mr-2 text-muted-foreground">{ticketNumber(ticket)}</span>{ticket.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {/* A ticket's own words (Normal, High, Urgent): a separate list from the task priorities, so it is printed as it was stored whatever the tasks are called. */}
                      <PriorityBadge priority={ticket.priority} label={ticket.priority ?? undefined} />
                      {ticket.organization && <span>{ticket.organization}</span>}
                      {age && <span>{age}</span>}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0 self-start sm:self-auto"
                    disabled={busy}
                    aria-label={`Pick up ${label}`}
                    onClick={() => void claim(ticket)}
                  >
                    {claimingId === ticket.id ? 'Picking up…' : 'Pick up'}
                  </Button>
                </li>
              )
            })}
          </ul>

          {lastPage > 1 && (
            <div className="mt-3 flex items-center justify-end gap-3 text-xs">
              <Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span>Page {page} of {lastPage}</span>
              <Button variant="outline" size="sm" disabled={page >= lastPage || busy} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
      {problem && <p role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{problem}</p>}
    </section>
  )
}
