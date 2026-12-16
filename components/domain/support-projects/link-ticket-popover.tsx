'use client'

/**
 * "Link ticket": a small panel under the button that lists the tickets a Support Project may take, the customer's own first.
 *
 * Linking never copies a ticket and never creates a task (CONTRACT D3): the ticket stays where it is and is shown in this project, and its owner's task, if it has one, is drawn on the timeline. A
 * ticket that already belongs to another project is listed but cannot be taken, and says where it is. The list is the SERVER's (`ticket-options`): it is searched there, narrowed there, and says when
 * it was cut at fifty, so a short list is never mistaken for all the tickets there are.
 *
 * It is a popover and not a dialog: it escapes the Gantt's scrolling box, and nothing about choosing a ticket needs to hold the person's attention.
 */

import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Ticket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { supportProjectsService } from '@/services/support-projects'
import type { SupportProjectTicketOption } from '@/types/support-projects'
import { cn } from '@/lib/utils'
import { CONTROL_TOUCH } from './look'
import { explain, NO_VALUE } from './words'

type Phase = 'loading' | 'ready' | 'error'

/** The customer's own tickets first, the rest after them; each group keeps the server's order. */
export function groupOptions(tickets: readonly SupportProjectTicketOption[]): { same: SupportProjectTicketOption[]; other: SupportProjectTicketOption[] } {
  return { same: tickets.filter((ticket) => ticket.same_customer === true), other: tickets.filter((ticket) => ticket.same_customer !== true) }
}

export function LinkTicketButton({ projectId, organisationName, disabledReason, onLinked, forceOpen = 0, label = 'Link ticket' }: {
  projectId: string
  organisationName: string | null
  /** Why it cannot be used, said in words; the button is then drawn disabled with this beside it. */
  disabledReason?: string | null
  onLinked: (message: string) => void
  /** Changes to open the panel from outside (after a new ticket was raised and could not be linked by itself). */
  forceOpen?: number
  label?: string
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('loading')
  const [text, setText] = useState('')
  const [typed, setTyped] = useState('')
  const [tickets, setTickets] = useState<SupportProjectTicketOption[]>([])
  const [capped, setCapped] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [linking, setLinking] = useState<string | null>(null)
  const [linkError, setLinkError] = useState('')
  const reasonId = useId()
  const [lastForce, setLastForce] = useState(forceOpen)

  // Opened from outside (render-phase, so there is no flash of a closed panel).
  if (forceOpen !== lastForce) {
    setLastForce(forceOpen)
    if (forceOpen > 0 && !disabledReason) setOpen(true)
  }

  // What was typed is sent after a short pause.
  useEffect(() => {
    const timer = setTimeout(() => setTyped(text.trim()), 250)
    return () => clearTimeout(timer)
  }, [text])

  useEffect(() => {
    if (!open) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setError('Your sign-in has run out. Sign in again to link a ticket.'); setPhase('error'); return }
      setPhase('loading')
      supportProjectsService.getTicketOptions(context, { search: typed, projectId })
        .then((response) => { if (active) { setTickets(response.data.tickets); setCapped(response.data.capped === true); setPhase('ready') } })
        .catch((reason: unknown) => { if (active) { setError(explain(reason, 'The tickets could not be loaded.')); setPhase('error') } })
    })
    return () => { active = false }
  }, [open, typed, projectId, context, attempt])

  const close = useCallback((next: boolean) => {
    setOpen(next)
    if (!next) { setText(''); setTyped(''); setLinking(null); setLinkError('') }
  }, [])

  const link = async (ticket: SupportProjectTicketOption) => {
    if (linking) return
    setLinking(String(ticket.id))
    setLinkError('')
    try {
      const response = await supportProjectsService.linkTicket(context, projectId, ticket.id)
      close(false)
      onLinked(response.data.already_linked ? 'That ticket was already linked to this project.' : `${ticket.ticket_no ? `Ticket ${ticket.ticket_no}` : 'The ticket'} is linked to this project.`)
    } catch (reason) {
      // Said in the panel, where the person is looking: the server's own sentence ("the ticket belongs to another organisation").
      setLinking(null)
      setLinkError(explain(reason, 'The ticket could not be linked.'))
    }
  }

  const { same, other } = groupOptions(tickets)

  return (
    <Popover open={open} onOpenChange={close}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className={CONTROL_TOUCH} disabled={!!disabledReason} title={disabledReason ?? undefined} aria-describedby={disabledReason ? reasonId : undefined}>
          <Ticket className="size-4" strokeWidth={1.5} aria-hidden="true" />
          {label}
        </Button>
      </PopoverTrigger>
      {disabledReason && <span id={reasonId} className="sr-only">{disabledReason}</span>}
      <PopoverContent align="end" className="w-[min(28rem,calc(100vw-2rem))] space-y-3 p-3">
        <input
          type="search"
          name="ticket-search"
          autoComplete="off"
          spellCheck={false}
          aria-label="Search tickets by number or title"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search by number or title…"
          className="h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 sm:h-8"
        />

        {linkError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">{linkError}</p>}

        {phase === 'loading' && (
          <div role="status" aria-label="Looking for tickets" className="space-y-2">
            {[0, 1, 2].map((index) => <Skeleton key={index} className="h-10 w-full" />)}
          </div>
        )}

        {phase === 'error' && (
          <div role="alert" className="space-y-2 text-sm">
            <p className="text-foreground">{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
          </div>
        )}

        {phase === 'ready' && (
          <div className="max-h-72 space-y-3 overflow-y-auto overscroll-contain">
            {tickets.length === 0 && (
              <p className="px-1 py-4 text-center text-sm text-muted-foreground">
                {typed === '' ? 'No ticket is free to link. Raise one with New ticket and it will be here.' : 'No ticket matches that.'}
              </p>
            )}
            <TicketGroup title={organisationName ? `${organisationName}'s tickets` : 'Tickets for this customer'} tickets={same} linking={linking} onPick={link} show={same.length > 0} />
            <TicketGroup title={same.length > 0 ? 'Other tickets' : 'Tickets'} tickets={other} linking={linking} onPick={link} show={other.length > 0} />
            {capped && <p className="px-1 text-xs text-muted-foreground">Showing the first {tickets.length}. Type a number or a word to narrow it down.</p>}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

function TicketGroup({ title, tickets, linking, onPick, show }: { title: string; tickets: SupportProjectTicketOption[]; linking: string | null; onPick: (ticket: SupportProjectTicketOption) => void; show: boolean }): ReactNode {
  if (!show) return null
  return (
    <section aria-label={title} className="space-y-1">
      <h3 className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="space-y-0.5">
        {tickets.map((ticket) => {
          const taken = ticket.linked_project !== null && ticket.linked_project !== undefined
          const busy = linking === String(ticket.id)
          return (
            <li key={String(ticket.id)}>
              <button
                type="button"
                disabled={taken || linking !== null}
                onClick={() => onPick(ticket)}
                className={cn('flex min-h-10 w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent')}
              >
                <span translate="no" className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{ticket.ticket_no ?? NO_VALUE}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground">{ticket.title ?? 'Support ticket'}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {busy ? 'Linking…' : taken ? `Already in ${ticket.linked_project?.name ?? 'another project'}` : `${ticket.status}${ticket.organization?.name ? ` · ${ticket.organization.name}` : ''}`}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
