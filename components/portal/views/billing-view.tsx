'use client'

import { ChevronRight, Receipt } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { flag, formatDate, formatMoney, plural } from '@/lib/portal/format'
import { useInvoices, useMe, useQuotes } from '@/lib/portal/queries'
import type { Id, Invoice } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { FOCUS } from '../ui/controls'
import { PageHeader, Section, SURFACE } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'
import { PaymentBadge, QuoteBadge } from '../ui/status'

export function BillingUnavailable({ supplier }: { supplier: string }) {
  return (
    <EmptyBlock icon={<Receipt className="size-6" />} title="Billing is not part of your account">
      Ask {supplier} if you need to see quotations and invoices.
    </EmptyBlock>
  )
}

/**
 * What is still to pay, per currency. Only an invoice at "Sent" is still being asked for, the same rule as the
 * dashboard's total: "Paid" is settled and a credit note is money the other way.
 */
export function amountsDue(invoices: Invoice[]) {
  const totals = new Map<string, { currency: string | null; amount: number; count: number; overdue: number }>()
  for (const invoice of invoices) {
    const balance = Number(invoice.balanceDue) || 0
    if (invoice.stage !== 'Sent' || balance <= 0) continue
    const key = invoice.currency ?? ''
    const entry = totals.get(key) ?? { currency: invoice.currency, amount: 0, count: 0, overdue: 0 }
    entry.amount += balance
    entry.count += 1
    if (flag(invoice.overdue)) entry.overdue += 1
    totals.set(key, entry)
  }
  return [...totals.values()]
}

export function BillingView() {
  const me = useMe()
  const allowed = !!me.data && flag(me.data.permissions.billing)
  const invoices = useInvoices(allowed)
  const quotes = useQuotes(allowed)
  const header = <PageHeader title="Billing" />

  if (!me.data) {
    return (
      <>
        {header}
        {me.isError ? <ErrorBlock error={me.error} onRetry={() => me.refetch()} /> : <LoadingBlock label="Loading billing…" />}
      </>
    )
  }
  if (!allowed) {
    return (
      <>
        {header}
        <BillingUnavailable supplier={me.data.supplier.name} />
      </>
    )
  }

  const due = amountsDue(invoices.data ?? [])

  return (
    <>
      {header}

      {invoices.data && (
        <div className={cn(SURFACE, 'p-4')}>
          {due.length ? (
            <dl className="space-y-3">
              {due.map((total) => (
                <div key={total.currency ?? ''}>
                  <dt className="text-sm text-muted-foreground">To pay, across {plural(total.count, 'invoice')}</dt>
                  <dd className="text-3xl font-bold leading-tight [overflow-wrap:anywhere]">{formatMoney(total.amount, total.currency)}</dd>
                  {total.overdue > 0 && (
                    <dd className="font-semibold text-destructive">{plural(total.overdue, 'invoice is', 'invoices are')} overdue.</dd>
                  )}
                </div>
              ))}
            </dl>
          ) : (
            <p className="font-medium">No invoices are waiting to be paid.</p>
          )}
        </div>
      )}

      <Section title="Invoices">
        {!invoices.data ? (
          invoices.isError ? (
            <ErrorBlock error={invoices.error} onRetry={() => invoices.refetch()} />
          ) : (
            <LoadingBlock label="Loading invoices…" rows={2} />
          )
        ) : invoices.data.length ? (
          <ul className={cn(SURFACE, 'divide-y divide-border overflow-hidden')}>
            {invoices.data.map((invoice) => (
              <DocumentRow
                key={invoice.id}
                href={documentHref('invoices', invoice.id)}
                title={`Invoice ${invoice.number}`}
                subject={invoice.subject}
                amount={formatMoney(invoice.total, invoice.currency)}
                meta={[
                  invoice.dueDate ? `Due ${formatDate(invoice.dueDate)}` : invoice.date ? `Dated ${formatDate(invoice.date)}` : '',
                  invoice.stage === 'Sent' && invoice.paymentStatus === 'Partially Paid'
                    ? `${formatMoney(invoice.balanceDue, invoice.currency)} left`
                    : '',
                ]}
                badge={<PaymentBadge invoice={invoice} />}
              />
            ))}
          </ul>
        ) : (
          <EmptyBlock title="No invoices yet">Invoices sent to you appear here.</EmptyBlock>
        )}
      </Section>

      <Section title="Quotations">
        {!quotes.data ? (
          quotes.isError ? (
            <ErrorBlock error={quotes.error} onRetry={() => quotes.refetch()} />
          ) : (
            <LoadingBlock label="Loading quotations…" rows={2} />
          )
        ) : quotes.data.length ? (
          <ul className={cn(SURFACE, 'divide-y divide-border overflow-hidden')}>
            {quotes.data.map((quote) => (
              <DocumentRow
                key={quote.id}
                href={documentHref('quotes', quote.id)}
                title={`Quotation ${quote.number}`}
                subject={quote.subject}
                amount={formatMoney(quote.total, quote.currency)}
                meta={[
                  quote.date ? `Dated ${formatDate(quote.date)}` : '',
                  quote.validTill ? `Valid until ${formatDate(quote.validTill)}` : '',
                ]}
                badge={<QuoteBadge stage={quote.stage} />}
              />
            ))}
          </ul>
        ) : (
          <EmptyBlock title="No quotations yet">Quotations sent to you appear here.</EmptyBlock>
        )}
      </Section>
    </>
  )
}

const documentHref = (kind: 'invoices' | 'quotes', id: Id) => `/portal/billing/${kind}/${encodeURIComponent(String(id))}`

function DocumentRow({
  href,
  title,
  subject,
  amount,
  meta,
  badge,
}: {
  href: string
  title: string
  subject: string | null
  amount: string
  meta: string[]
  badge: ReactNode
}) {
  return (
    <li>
      <Link href={href} className={cn('flex items-center gap-3 p-4 hover:bg-muted', FOCUS, 'focus-visible:ring-inset focus-visible:ring-offset-0')}>
        <span className="min-w-0 flex-1 space-y-2">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold [overflow-wrap:anywhere]">{title}</span>
            <span className="text-lg font-bold tabular-nums">{amount}</span>
          </span>
          {subject && <span className="block text-sm [overflow-wrap:anywhere]">{subject}</span>}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {badge}
            {meta.filter(Boolean).map((text) => (
              <span key={text}>{text}</span>
            ))}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  )
}
