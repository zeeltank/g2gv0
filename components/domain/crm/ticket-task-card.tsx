'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { SectionCard } from '@/components/shared/business/shared'
import { isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { formatDueDay } from '@/lib/task/ongoing-display'
import { reasonText, statusOf } from '@/lib/task/project-link'
import { myTasksTaskHref } from '@/lib/task/task-link'
import { crmService } from '@/services/crm'
import { taskService } from '@/services/task'
import type { CrmTicketTask, CrmTicketTaskState } from '@/types/crm'

/**
 * The task that stands for a support ticket, on the ticket's own page (chain effort W6). The assignment mirror makes a task in the assignee's My Tasks for every assigned open ticket; until now
 * nothing on the ticket said so. This card says it, links to it, and (for a ticket nobody holds) offers the one existing way to take it: the "pick up" of My Tasks, so the claim, the task and
 * the audit trail are exactly what they are there.
 *
 * Drawn only when there is something to say: while linked tasks are off, on any error, on an answer it does not understand, and for a ticket with neither a task nor a way to pick it up it
 * draws NOTHING, so the page is exactly the page it was.
 */

/** The server's answer, read defensively: null (nothing to draw) unless linked tasks are on and the answer has the shape this card draws. */
export function readTicketTask(data: unknown): CrmTicketTaskState | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const raw = data as Record<string, unknown>
  if (raw.enabled !== true) return null
  const found = raw.task
  const task = found && typeof found === 'object' && !Array.isArray(found) && typeof (found as { id?: unknown }).id === 'number' ? (found as CrmTicketTask) : null
  const state: CrmTicketTaskState = { enabled: true, task, canPickUp: raw.canPickUp === true }
  return state.task || state.canPickUp ? state : null
}

const STATUS_WORDS: Record<string, string> = { PENDING: 'Pending', 'IN-PROGRESS': 'In progress', 'ON HOLD': 'On hold', COMPLETED: 'Completed' }

/** A task status in words (the stored value is shouty, `IN-PROGRESS`); a status this card does not know is shown as it was sent. */
export function taskStatusWords(status: string | null | undefined): string {
  const text = (status ?? '').trim()
  return STATUS_WORDS[text.toUpperCase()] ?? (text || 'Pending')
}

/** What a refused pick-up says. A 409 or 404 means the ticket is no longer there to pick up, so the card is read again. */
export function pickUpFailure(reason: unknown): { text: string; reload: boolean } {
  switch (statusOf(reason)) {
    case 409: return { text: 'This ticket has already been picked up by someone else, or it is closed.', reload: true }
    case 404: return { text: 'This ticket is no longer available.', reload: true }
    case 503: return { text: 'Picking up tickets is not switched on yet.', reload: false }
    case 403: return { text: 'You are not allowed to pick up tickets.', reload: false }
    case 401: return { text: 'Your session has ended. Please sign in again.', reload: false }
    default: return { text: `The ticket could not be picked up: ${reasonText(reason)}.`, reload: false }
  }
}

interface Notice {
  tone: 'success' | 'error'
  text: string
}

export function TicketTaskCard({ context, ticketId, refreshKey, myTasksBase, onPickedUp }: {
  context: LaravelContext
  ticketId: string
  /** Changes when the ticket changed under the card (its assignee or its status): the card reads again. */
  refreshKey?: string
  /** My Tasks's own route as the sidebar resolves it (`resolveAccessLink`): the sidebar answers `/dashboard` for a person who has no My Tasks, and the card then draws no link. */
  myTasksBase: string
  /** The ticket was picked up from this card: the page reads the ticket again. */
  onPickedUp?: (message: string) => void
}) {
  const [state, setState] = useState<CrmTicketTaskState | null>(null)
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!isLaravelContextReady(context)) return
    let current = true
    crmService.getTicketTask(context, ticketId)
      .then((response) => { if (current) setState(readTicketTask(response.data)) })
      .catch(() => { if (current) setState(null) })
    return () => { current = false }
  }, [context, ticketId, refreshKey, reload])

  // A ref, not the `busy` state: two presses in the same moment both see the state as it was rendered, and would send two claims (the second answers "already taken").
  const inFlight = useRef(false)
  const pickUp = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(null)
    try {
      const response = await taskService.claimSupportTicket(context, ticketId)
      setNotice({ tone: 'success', text: response.message })
      setReload((n) => n + 1)
      onPickedUp?.(response.message)
    } catch (reason) {
      const failure = pickUpFailure(reason)
      setNotice({ tone: 'error', text: failure.text })
      if (failure.reload) setReload((n) => n + 1)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }, [context, ticketId, onPickedUp])

  // A notice about a pick-up that just worked stays on screen even if the card has nothing else to say now (the task is made a moment later by the claim itself).
  if (!state && !notice) return null

  const task = state?.task ?? null
  const href = task ? myTasksTaskHref(myTasksBase, task.id) : null

  return (
    <SectionCard title="Task">
      <div className="space-y-3" data-ticket-task-card>
        {task && (
          <div className="space-y-2" data-ticket-task>
            <p className="break-words text-sm font-medium text-foreground">{task.title}</p>
            <p className="text-xs text-muted-foreground">
              {[`Status: ${taskStatusWords(task.status)}`, task.priority ? `Priority: ${task.priority}` : null, task.due ? `Due ${formatDueDay(task.due)}` : null, task.assignee ? `With ${task.assignee}` : 'Nobody holds it']
                .filter(Boolean).join(' · ')}
            </p>
            {task.canOpen && href && <Link href={href} data-task-open className={buttonVariants({ variant: 'outline', size: 'sm' })}>Open task</Link>}
            {task.canOpen && !href && <p className="text-xs text-muted-foreground">It is in My Tasks.</p>}
            {!task.canOpen && (
              <p data-task-readonly className="text-xs text-muted-foreground">
                You cannot open this task{task.assignee ? `: it is in ${task.assignee}’s My Tasks` : ''}.
              </p>
            )}
          </div>
        )}

        {state?.canPickUp && (
          <div className="flex flex-wrap items-center gap-3" data-ticket-pick-up>
            <p className="text-sm text-muted-foreground">Nobody has this ticket yet.</p>
            <Button size="sm" disabled={busy} onClick={() => void pickUp()}>
              {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />}
              Pick up this ticket
            </Button>
          </div>
        )}

        {notice && (
          <p role={notice.tone === 'error' ? 'alert' : 'status'} className={notice.tone === 'error' ? 'text-sm text-destructive' : 'text-sm text-success'}>{notice.text}</p>
        )}
      </div>
    </SectionCard>
  )
}
