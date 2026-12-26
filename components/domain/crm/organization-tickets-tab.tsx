'use client'

/**
 * The Tickets tab of an organization (chain effort W6): the support tickets of this customer, on the customer's own page, so a person who is looking at the organization does not have to leave it
 * and search the Tickets list. It is the Tickets list filtered to this organization (the list's own `organization_id` filter; the first 100, newest first as the list sorts them), with the same
 * SLA badges, and every row opens the ticket's page.
 *
 * The tab is shown only to a person who holds the Support Tickets menu row (the server enforces the same row on the list), and it can be opened from the "Open tickets: N" chip of a bought
 * product, in which case it shows only that product's open tickets until the person asks for all of them.
 */

import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LifeBuoy, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SectionCard } from '@/components/shared/business/shared'
import { ListSkeleton, NoRight } from '@/components/domain/customer-products/states'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { errorMessage, isForbidden, SESSION_GONE } from '@/lib/customer-products/format'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import type { CrmTicket, Organization } from '@/types/crm'
import { menuRightsFrom, useRawMenu, type PeopleRights } from './people/people-rights'
import { TicketFinishBadge, TicketSlaBadge } from './ticket-sla-badge'

/** The menu row of the Tickets screen: the tab is there for a person who holds it (its `can_view`), and the server asks for the same row on every ticket read. */
export const TICKETS_ACCESS_LINKS: readonly string[] = ['/module/crm/support/tickets']

/** The rights the raw menu answer gives on the Tickets row. Pure. */
export function ticketRightsFrom(nodes: Parameters<typeof menuRightsFrom>[0]): PeopleRights {
  return menuRightsFrom(nodes, TICKETS_ACCESS_LINKS)
}

/** The signed-in person's rights on tickets (no request of its own: the menu is the one the shell already holds). */
export function useTicketRights(): PeopleRights & { loading: boolean } {
  const { nodes, loading } = useRawMenu()
  const rights = useMemo(() => ticketRightsFrom(nodes), [nodes])
  return { ...rights, loading }
}

/** Which tickets the tab shows when it was opened from a product: only that product's, and only the ones not Closed. */
export interface TicketsFilter {
  customerProductId: string
  productName: string | null
  open: boolean
}

/**
 * How a product's "Open tickets: N" chip asks the page to open this tab on that product's tickets. The page provides it only to a person who may see tickets; without it (another screen
 * that shows a product, or a person with no Tickets row) the chip stays the plain label it was.
 */
export const OpenProductTicketsContext = createContext<((product: { id: string; name: string | null }) => void) | null>(null)

/** The line above the list that says which tickets it is: all of the organization's, or one product's open ones. */
export function filterSentence(filter: TicketsFilter | null): string | null {
  if (!filter) return null
  const product = filter.productName?.trim() || 'this product'
  return `${filter.open ? 'Open tickets' : 'Tickets'} about ${product}.`
}

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; rows: CrmTicket[]; total: number }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

const PAGE = 100

export function OrganizationTicketsTab({ organization, filter = null, onClearFilter }: {
  organization: Pick<Organization, 'id' | 'name'>
  filter?: TicketsFilter | null
  /** "Show all tickets": the page drops the product filter. */
  onClearFilter?: () => void
}) {
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const context = useMemo(() => getLaravelContext(), [])
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const customerProductId = filter?.customerProductId
  const openOnly = filter?.open === true

  useEffect(() => {
    if (!isLaravelContextReady(context)) { queueMicrotask(() => setState({ phase: 'error', message: SESSION_GONE })); return }
    let current = true
    queueMicrotask(() => { if (current) setState({ phase: 'loading' }) })
    crmService.getTickets(context, { organizationId: organization.id, perPage: PAGE, ...(customerProductId ? { customerProductId } : {}), ...(openOnly ? { open: true } : {}) })
      .then((response) => { if (current) setState({ phase: 'ready', rows: response.data.items, total: response.data.pagination?.total ?? response.data.items.length }) })
      .catch((error: unknown) => { if (current) setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'The tickets could not be loaded.') }) })
    return () => { current = false }
  }, [context, organization.id, customerProductId, openOnly, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const sentence = filterSentence(filter)
  const ticketsPage = resolveAccessLink('/module/crm/support/tickets')

  return (
    <SectionCard title="Tickets" description={`Support tickets of ${organization.name}.`}>
      <div className="space-y-3" data-organization-tickets>
        {sentence && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground" data-tickets-filter>
            <span className="min-w-0 break-words">{sentence}</span>
            {onClearFilter && <Button size="sm" variant="outline" onClick={onClearFilter}><X className="mr-1 size-3.5" aria-hidden="true" />Show all tickets</Button>}
          </div>
        )}

        {state.phase === 'loading' && <ListSkeleton label="Loading tickets" />}
        {state.phase === 'forbidden' && <NoRight title="You cannot see tickets" body="Your role does not include View on Tickets. Ask an administrator to give it in Role & Permissions." />}
        {state.phase === 'error' && <ErrorState title="Tickets not loaded" description={state.message} retry={retry} />}

        {state.phase === 'ready' && state.rows.length === 0 && (
          <EmptyState
            icon={<LifeBuoy className="size-8" aria-hidden="true" />}
            title={filter ? 'No tickets for this product' : 'No tickets yet'}
            description={filter ? 'Nothing matches. Show all tickets to see the rest.' : 'Tickets raised for this organization will show up here.'}
          />
        )}

        {state.phase === 'ready' && state.rows.length > 0 && (
          <>
            <div className="divide-y divide-border rounded-lg border border-border">
              {state.rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  data-ticket-row={row.id}
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-muted/50"
                  onClick={() => router.push(`${ticketsPage}/${row.id}`)}
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <LifeBuoy className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{row.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[row.ticketNo, row.status, row.priority, row.assignedToName ?? 'Unassigned'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="shrink-0 space-y-1 text-right">
                    <TicketSlaBadge status={row.slaStatus} dueAt={row.slaDueAt} escalatedAt={row.slaEscalatedAt} />
                    <div><TicketFinishBadge status={row.slaResolutionStatus} dueAt={row.slaResolutionDueAt} /></div>
                  </div>
                </button>
              ))}
            </div>
            {state.total > state.rows.length && (
              <p className="text-xs text-muted-foreground" data-tickets-more>Showing the first {state.rows.length} of {state.total} tickets. Open Tickets in Support to see the rest.</p>
            )}
          </>
        )}
      </div>
    </SectionCard>
  )
}
