'use client'

/**
 * The Tickets tab of a project that has a customer: the tickets linked to it, who owns each, and whether each has a task.
 *
 * A ticket is LINKED here, never copied: it stays where it is, and this project shows it. "Link ticket" lists the tickets the project may take, the customer's own first; "New ticket" opens the
 * product's own ticket form (it is not written again here). With linked tasks switched off, a ticket is a row with a status and gets no bar, and the tab says so once, plainly.
 *
 * States: a skeleton while loading, an empty state that says what to do next, an error with Retry, and, for a person who may not link, the buttons disabled with the reason. A person without the
 * right to read tickets still sees that a ticket is linked and what state it is in, but not its number or its title: the server sends them nothing, and this tab says "Support ticket".
 * Against a back end that does not have the route yet (a 404) the tab says it is not available and nothing else on the page changes.
 */

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { CircleCheck, Plus, Ticket, Unlink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import { isMissingRoute, projectLinksService } from '@/services/task/project-links'
import type { SupportProjectTicket, SupportProjectTicketsData } from '@/types/project-links'
import type { ProjectRecord } from '@/types/task-management'
import type { CrmPicklistValue } from '@/types/crm'
import { cn } from '@/lib/utils'
import { LinkTicketButton } from './link-ticket-popover'
import { customerOf } from './project-form-model'
import { ticketHref } from './project-link'
import { CONTROL_TOUCH, LINK, NOTE, TABLE_FRAME, TD, TH } from './project-look'
import { Person } from './project-marks'
import { NoticeRegion, type Notice } from './project-notices'
import { PRODUCT_PARTS, type TicketsParts } from './project-parts'
import { explain, NO_VALUE, plural } from './project-words'

type Phase = 'loading' | 'ready' | 'error' | 'unavailable'

const NO_PICKLISTS = { status: [] as CrmPicklistValue[], priority: [] as CrmPicklistValue[], severity: [] as CrmPicklistValue[], category: [] as CrmPicklistValue[] }

export const LINK_NEEDS_TICKETS_REASON = 'Linking a ticket needs the right to manage this project and to read Tickets.'
export const ARCHIVED_REASON = 'This project is archived, so tickets cannot be added to it.'
export const UNAVAILABLE_TEXT = 'Linked tickets are not available yet. Everything else on this project works as it did.'

/** Why tickets cannot be linked here, in words; null when they can. */
export function linkReason(allowed: boolean, archived: boolean): string | null {
  if (archived) return ARCHIVED_REASON
  return allowed ? null : LINK_NEEDS_TICKETS_REASON
}

export function ProjectTicketsTab({ project, version = 0, canLink, archived, parts = PRODUCT_PARTS, onChanged, onOpenTask }: {
  project: ProjectRecord
  /** Changes when something elsewhere on the page changed what this tab shows. */
  version?: number
  /** The person holds the rights to link (manage this project, view Tickets). */
  canLink: boolean
  archived: boolean
  /** The product's ticket form; the real one unless a test puts a stand-in here. */
  parts?: TicketsParts
  /** The header's counts are stale after a link or an unlink. */
  onChanged: () => void
  onOpenTask: (taskId: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const projectId = String(project.id)
  const customer = customerOf(project)
  const [phase, setPhase] = useState<Phase>('loading')
  const [data, setData] = useState<SupportProjectTicketsData | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [picklists, setPicklists] = useState(NO_PICKLISTS)
  const [forceOpen, setForceOpen] = useState(0)
  const [local, setLocal] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const { confirm, confirmDialog } = useConfirm()
  const reason = linkReason(canLink, archived)
  // A disabled control says why in its tooltip for the pointer and, through this, to a screen reader (a disabled button takes no focus and its tooltip is not read).
  const reasonId = useId()

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setError('Your sign-in has run out. Sign in again to see the tickets.'); setPhase('error'); return }
      projectLinksService.getTickets(context, projectId)
        .then((response) => { if (active) { setData(response.data); setError(''); setPhase('ready') } })
        .catch((cause: unknown) => {
          if (!active) return
          // A server that does not know the route is not a failure of this page: the tab says so, and the rest of the project is untouched.
          if (isMissingRoute(cause)) { setPhase('unavailable'); return }
          setError(explain(cause, 'The tickets could not be loaded.'))
          setPhase('error')
        })
    })
    return () => { active = false }
  }, [context, projectId, version, attempt, local])

  // The ticket form needs the organisation's picklists; they are fetched when it is first opened, like the Tickets screen does.
  useEffect(() => {
    if (!formOpen || !isLaravelContextReady(context)) return
    let active = true
    crmService.getPicklistValues(context, 'tickets')
      .then((response) => {
        if (!active) return
        const tickets = response.data.tickets
        setPicklists({ status: tickets?.status ?? [], priority: tickets?.priority ?? [], severity: tickets?.severity ?? [], category: tickets?.category ?? [] })
      })
      .catch(() => { /* the form still works with empty dropdowns */ })
    return () => { active = false }
  }, [formOpen, context])

  const refresh = useCallback(() => { setLocal((value) => value + 1); onChanged() }, [onChanged])

  const unlink = async (ticket: SupportProjectTicket) => {
    const name = ticket.ticket_no ?? 'this ticket'
    const yes = await confirm({
      title: `Unlink ${name}?`,
      description: 'The ticket stays where it is. It only leaves this project, and its task, if it has one, leaves the timeline.',
      confirmLabel: 'Unlink ticket',
      tone: 'default',
    })
    if (!yes) return
    try {
      await projectLinksService.unlinkTicket(context, projectId, ticket.id)
      setNotice({ tone: 'success', text: `${name === 'this ticket' ? 'The ticket' : name} is no longer linked to this project.` })
      refresh()
    } catch (cause) {
      setNotice({ tone: 'problem', text: explain(cause, 'The ticket could not be unlinked.') })
    }
  }

  const saved = async (message: string, created?: { id: string | number }) => {
    if (!created) {
      // The form did not hand the new ticket back, so the person picks it from the list (the customer's own come first): one press more, never a ticket left unlinked and unsaid.
      setNotice({ tone: 'success', text: `${message} Choose it in Link ticket to add it to this project.` })
      setForceOpen((value) => value + 1)
      return
    }
    try {
      await projectLinksService.linkTicket(context, projectId, created.id)
      setNotice({ tone: 'success', text: `${message} It is linked to this project.` })
      refresh()
    } catch (cause) {
      setNotice({ tone: 'problem', text: `The ticket was created, but could not be linked to this project. ${explain(cause, 'Choose it in Link ticket to try again.')}` })
      setForceOpen((value) => value + 1)
    }
  }

  const tickets = data?.tickets ?? []
  const organisationName = customer?.name ?? null

  if (phase === 'unavailable') {
    return (
      <div className="space-y-3 pt-4">
        <p role="status" className={NOTE}>
          <Ticket className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{UNAVAILABLE_TEXT}</span>
        </p>
      </div>
    )
  }

  const buttons = (
    <>
      <LinkTicketButton
        projectId={projectId}
        organisationName={organisationName}
        disabledReason={reason}
        forceOpen={forceOpen}
        onLinked={(message) => { setNotice({ tone: 'success', text: message }); refresh() }}
      />
      <Button type="button" className={CONTROL_TOUCH} onClick={() => setFormOpen(true)} disabled={!!reason} title={reason ?? undefined} aria-describedby={reason ? reasonId : undefined}>
        <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
        New ticket
      </Button>
    </>
  )

  return (
    <div className="space-y-3 pt-4">
      {reason && (phase !== 'ready' || tickets.length > 0) && <span id={reasonId} className="sr-only">{reason}</span>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">
          Linked tickets
          {phase === 'ready' && <span className="ml-2 text-xs font-normal tabular-nums text-muted-foreground">{tickets.length} {plural(tickets.length, 'ticket')}</span>}
        </h2>
        {(phase !== 'ready' || tickets.length > 0) && <div className="flex flex-wrap items-center gap-2">{buttons}</div>}
      </div>

      <NoticeRegion notice={notice} onDismiss={() => setNotice(null)} />

      {phase === 'ready' && data?.task_links_enabled === false && (
        <p className={NOTE}>
          <Ticket className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>A ticket appears here as a row. It gets a bar on the timeline once someone owns it and linked tasks are turned on for your organisation.</span>
        </p>
      )}

      {phase === 'loading' && (
        <div className={TABLE_FRAME} aria-busy="true">
          <p role="status" className="sr-only">Loading the tickets…</p>
          <div className="space-y-px p-3">{[0, 1, 2].map((index) => <Skeleton key={index} className="h-10 w-full" />)}</div>
        </div>
      )}

      {phase === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="text-foreground">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => { setPhase('loading'); setAttempt((value) => value + 1) }}>Retry</Button>
        </div>
      )}

      {phase === 'ready' && tickets.length === 0 && (
        <EmptyState
          icon={<Ticket className="size-8" strokeWidth={1.5} aria-hidden="true" />}
          title="No tickets linked yet"
          description={reason ?? `Link a ticket that belongs to ${organisationName ?? 'this customer'}, or raise a new one from here. Linked tickets show on the timeline.`}
          action={reason ? undefined : <div className="flex flex-wrap items-center justify-center gap-2">{buttons}</div>}
        />
      )}

      {phase === 'ready' && tickets.length > 0 && (
        <div className={TABLE_FRAME}>
          <Table className="min-w-[44rem]" aria-label="Linked tickets">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className={cn(TH, 'min-w-72')}>Ticket</TableHead>
                <TableHead className={TH}>Status</TableHead>
                <TableHead className={TH}>Owner</TableHead>
                <TableHead className={TH}>Task</TableHead>
                <TableHead className={cn(TH, 'w-12')}><span className="sr-only">Unlink</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tickets.map((ticket) => (
                <TableRow key={String(ticket.id)} className="hover:bg-muted/50">
                  <TableCell className={TD}>
                    <span className="flex items-baseline gap-2">
                      <span translate="no" className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">{ticket.redacted ? NO_VALUE : ticket.ticket_no ?? NO_VALUE}</span>
                      {ticket.redacted
                        ? <span className="text-sm text-muted-foreground">Support ticket</span>
                        : <Link href={ticketHref(ticket.id)} className={cn(LINK, 'min-w-0 truncate text-sm text-foreground')}>{ticket.title ?? 'Support ticket'}</Link>}
                    </span>
                  </TableCell>
                  <TableCell className={cn(TD, 'text-sm text-foreground')}>{ticket.status || NO_VALUE}</TableCell>
                  <TableCell className={TD}><Person name={ticket.owner?.name} empty="No owner yet" /></TableCell>
                  <TableCell className={TD}>
                    {ticket.has_task && ticket.task_id !== null
                      ? (
                        <button type="button" data-task-open={String(ticket.task_id)} onClick={() => onOpenTask(String(ticket.task_id))} className={cn(LINK, 'inline-flex items-center gap-1.5 text-sm text-foreground')}>
                          <CircleCheck className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                          Has a task
                        </button>
                      )
                      : <span className="text-sm text-muted-foreground">No task yet</span>}
                  </TableCell>
                  <TableCell className={cn(TD, 'text-right')}>
                    <button
                      type="button"
                      disabled={!!reason}
                      title={reason ?? undefined}
                      aria-label={`Unlink ${ticket.ticket_no ?? 'ticket'}`}
                      aria-describedby={reason ? reasonId : undefined}
                      onClick={() => void unlink(ticket)}
                      className="inline-grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
                    >
                      <Unlink className="size-4" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <parts.TicketForm
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        initialOrganizationId={customer ? customer.id : null}
        ticketStatuses={picklists.status}
        ticketPriorities={picklists.priority}
        ticketSeverities={picklists.severity}
        ticketCategories={picklists.category}
        onSaved={(message, created) => { void saved(message, created) }}
      />
      {confirmDialog}
    </div>
  )
}
