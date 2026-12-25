'use client'

import { ChevronRight, LifeBuoy, Plus } from 'lucide-react'
import Link from 'next/link'
import { flag, formatDate } from '@/lib/portal/format'
import { useMe, useTickets } from '@/lib/portal/queries'
import type { TicketSummary } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton } from '../ui/controls'
import { PageHeader, Section, SURFACE } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'
import { TicketStatusBadge } from '../ui/status'
import { WaitingOnYou } from '../waiting'

export type TicketFilter = 'open' | 'closed' | 'all'

const FILTERS: { value: TicketFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
]

export function SupportUnavailable({ supplier }: { supplier: string }) {
  return (
    <EmptyBlock icon={<LifeBuoy className="size-6" />} title="Support requests are not part of your account">
      Please contact {supplier} directly when you need help.
    </EmptyBlock>
  )
}

export function SupportView({ show }: { show: TicketFilter }) {
  const me = useMe()
  const allowed = !me.data || flag(me.data.permissions.tickets)
  const tickets = useTickets(show, allowed)

  if (!allowed) {
    return (
      <>
        <PageHeader title="Support" />
        <SupportUnavailable supplier={me.data?.supplier.name ?? 'your supplier'} />
      </>
    )
  }

  const list = tickets.data ?? []
  const needsReply = list.filter((ticket) => flag(ticket.needsYou))
  const others = list.filter((ticket) => !flag(ticket.needsYou))

  return (
    <>
      <PageHeader title="Support">
        <p className="text-muted-foreground">Ask for help and follow what happens to your requests.</p>
      </PageHeader>
      <PortalButton asChild className="w-full sm:w-auto">
        <Link href="/portal/support/new">
          <Plus aria-hidden="true" />
          New request
        </Link>
      </PortalButton>

      <nav aria-label="Show requests">
        <ul className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1 sm:inline-grid sm:w-80">
          {FILTERS.map((filter) => (
            <li key={filter.value}>
              <Link
                href={`/portal/support?show=${filter.value}`}
                aria-current={show === filter.value ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center justify-center rounded-xl font-medium',
                  FOCUS,
                  show === filter.value ? 'bg-card font-bold shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {filter.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {!tickets.data ? (
        tickets.isError ? (
          <ErrorBlock error={tickets.error} onRetry={() => tickets.refetch()} />
        ) : (
          <LoadingBlock label="Loading your requests…" />
        )
      ) : list.length === 0 ? (
        <EmptyBlock
          icon={<LifeBuoy className="size-6" />}
          title={show === 'closed' ? 'No closed requests' : show === 'open' ? 'No open requests' : 'No requests yet'}
        >
          When something is not working, or you have a question, send us a new request.
        </EmptyBlock>
      ) : (
        <>
          {needsReply.length > 0 && (
            <WaitingOnYou count={needsReply.length}>
              {needsReply.map((ticket) => (
                <TicketRow key={ticket.id} ticket={ticket} />
              ))}
            </WaitingOnYou>
          )}
          {others.length > 0 && (
            <Section title={needsReply.length ? 'Your other requests' : 'Your requests'}>
              <ul className={cn(SURFACE, 'divide-y divide-border overflow-hidden')}>
                {others.map((ticket) => (
                  <TicketRow key={ticket.id} ticket={ticket} />
                ))}
              </ul>
            </Section>
          )}
        </>
      )}
    </>
  )
}

function TicketRow({ ticket }: { ticket: TicketSummary }) {
  return (
    <li>
      <Link
        href={`/portal/support/${encodeURIComponent(String(ticket.id))}`}
        className={cn('flex items-center gap-3 p-4 hover:bg-muted', FOCUS, 'focus-visible:ring-inset focus-visible:ring-offset-0')}
      >
        <span className="min-w-0 flex-1 space-y-2">
          <span className="block font-semibold [overflow-wrap:anywhere]">{ticket.subject}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <TicketStatusBadge status={ticket.status} label={ticket.statusLabel} />
            <span>
              Request <span translate="no">{ticket.number}</span>
            </span>
            {ticket.productName && <span>{ticket.productName}</span>}
            {(ticket.updatedAt ?? ticket.createdAt) && <span>Updated {formatDate(ticket.updatedAt ?? ticket.createdAt)}</span>}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  )
}
