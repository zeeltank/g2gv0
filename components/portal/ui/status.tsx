import { Circle, CircleCheck, CirclePause, CircleX, Clock3, Hand, MessageSquare, Reply, Wrench, type LucideIcon } from 'lucide-react'
import { StatusBadge } from '@/components/ui/status-badge'
import type { ProductStatus, TicketStatus } from '@/lib/portal/types'
import { flag } from '@/lib/portal/format'
import type { Invoice } from '@/lib/portal/types'

/* Every status carries words and an icon; colour is never the only sign. */

type Variant = 'success' | 'processing' | 'warning' | 'inactive' | 'error'

function Pill({ variant, icon: Icon, label }: { variant: Variant; icon: LucideIcon; label: string }) {
  return (
    <StatusBadge variant={variant} className="shrink-0 py-1 text-sm">
      <Icon aria-hidden="true" className="size-4" />
      {label}
    </StatusBadge>
  )
}

const PRODUCT: Record<ProductStatus, { variant: Variant; icon: LucideIcon }> = {
  not_started: { variant: 'inactive', icon: Circle },
  in_progress: { variant: 'processing', icon: Wrench },
  on_hold: { variant: 'warning', icon: CirclePause },
  live: { variant: 'success', icon: CircleCheck },
  cancelled: { variant: 'error', icon: CircleX },
}

export function ProductStatusBadge({ status, label }: { status: ProductStatus; label: string }) {
  return <Pill {...(PRODUCT[status] ?? PRODUCT.not_started)} label={label} />
}

const TICKET: Record<TicketStatus, { variant: Variant; icon: LucideIcon; label: string }> = {
  Open: { variant: 'processing', icon: MessageSquare, label: 'Open' },
  'Wait For Response': { variant: 'warning', icon: Reply, label: 'Waiting for your reply' },
  Closed: { variant: 'inactive', icon: CircleCheck, label: 'Closed' },
}

export function TicketStatusBadge({ status, label }: { status: TicketStatus; label?: string }) {
  const known = TICKET[status] ?? TICKET.Open
  return <Pill variant={known.variant} icon={known.icon} label={label || known.label} />
}

export function PaymentBadge({ invoice }: { invoice: Pick<Invoice, 'stage' | 'paymentStatus' | 'overdue'> }) {
  if (invoice.stage === 'Credit Invoice') return <Pill variant="inactive" icon={Circle} label="Credit note" />
  // The stage is what the supplier says; the amounts alone can lag behind it.
  if (invoice.stage === 'Paid' || invoice.paymentStatus === 'Paid') return <Pill variant="success" icon={CircleCheck} label="Paid" />
  if (flag(invoice.overdue)) return <Pill variant="error" icon={Clock3} label="Overdue" />
  if (invoice.paymentStatus === 'Partially Paid') return <Pill variant="warning" icon={Clock3} label="Part paid" />
  return <Pill variant="warning" icon={Clock3} label="Not paid yet" />
}

const QUOTE: Record<string, { variant: Variant; icon: LucideIcon; label: string }> = {
  Sent: { variant: 'processing', icon: MessageSquare, label: 'Sent to you' },
  Accepted: { variant: 'success', icon: CircleCheck, label: 'Accepted' },
  Rejected: { variant: 'error', icon: CircleX, label: 'Declined' },
  Revised: { variant: 'inactive', icon: Circle, label: 'Revised' },
  Expired: { variant: 'inactive', icon: Clock3, label: 'Expired' },
}

export function QuoteBadge({ stage }: { stage: string }) {
  const known = QUOTE[stage] ?? { variant: 'inactive' as const, icon: Circle, label: stage }
  return <Pill {...known} />
}

/** The loudest mark in the portal: something only the customer can move. */
export function WaitingBadge({ label = 'Waiting on you' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning px-3 py-1 text-sm font-semibold text-warning-foreground">
      <Hand aria-hidden="true" className="size-4" />
      {label}
    </span>
  )
}
