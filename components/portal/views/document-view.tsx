'use client'

import { Download } from 'lucide-react'
import Link from 'next/link'
import { flag, formatDate, formatMoney } from '@/lib/portal/format'
import { useInvoice, useMe, useQuote } from '@/lib/portal/queries'
import type { InvoiceDetail, LineItem, QuoteDetail } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { PortalButton } from '../ui/controls'
import { PageHeader, Section, SURFACE } from '../ui/page'
import { ErrorBlock, LoadingBlock, Notice } from '../ui/states'
import { PaymentBadge, QuoteBadge } from '../ui/status'
import { BillingUnavailable } from './billing-view'

const BACK = { href: '/portal/billing', label: 'Billing' }

/** One invoice or quotation: what it is for, what it comes to, and the PDF. */
export function DocumentView({ kind, id, downloadFailed }: { kind: 'invoice' | 'quote'; id: string; downloadFailed: boolean }) {
  const me = useMe()
  const allowed = !!me.data && flag(me.data.permissions.billing)
  const invoice = useInvoice(id, allowed && kind === 'invoice')
  const quote = useQuote(id, allowed && kind === 'quote')
  const query = kind === 'invoice' ? invoice : quote
  const word = kind === 'invoice' ? 'invoice' : 'quotation'
  const plain = kind === 'invoice' ? 'Invoice' : 'Quotation'

  if (!query.data) {
    const failed = me.isError ? me : query.isError ? query : null
    return (
      <>
        <PageHeader title={plain} back={BACK} />
        {me.data && !allowed ? (
          <BillingUnavailable supplier={me.data.supplier.name} />
        ) : failed ? (
          <ErrorBlock error={failed.error} onRetry={() => failed.refetch()} back={BACK} />
        ) : (
          <LoadingBlock label={`Loading this ${word}…`} />
        )}
      </>
    )
  }

  const data: InvoiceDetail | QuoteDetail = query.data
  const asInvoice = kind === 'invoice' ? (data as InvoiceDetail) : null
  const asQuote = kind === 'quote' ? (data as QuoteDetail) : null
  const money = (value: number) => formatMoney(value, data.currency)
  const canAsk = !!me.data && flag(me.data.permissions.tickets)

  // Paid and left to pay only mean something while the invoice is still being asked for.
  const owing = asInvoice?.stage === 'Sent' ? asInvoice : null

  const facts: [string, string][] = [
    ['Date', formatDate(data.date)],
    ['Due date', formatDate(asInvoice?.dueDate)],
    ['Valid until', formatDate(asQuote?.validTill)],
    ['Total', money(data.total)],
    ['Paid so far', owing ? money(owing.amountPaid) : ''],
    ['Left to pay', owing ? money(owing.balanceDue) : ''],
  ]

  return (
    <>
      <PageHeader
        title={
          <>
            {plain} <span translate="no">{data.number}</span>
          </>
        }
        back={BACK}
        badge={asInvoice ? <PaymentBadge invoice={asInvoice} /> : <QuoteBadge stage={data.stage} />}
      >
        {data.subject && <p className="[overflow-wrap:anywhere]">{data.subject}</p>}
      </PageHeader>

      {downloadFailed && <Notice tone="warning">The PDF could not be downloaded. Please try again.</Notice>}

      <div className={cn(SURFACE, 'space-y-4 p-4')}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
        </dl>
        <PortalButton asChild className="w-full sm:w-auto">
          <a href={`/api/portal/${kind}s/${encodeURIComponent(String(data.id))}/pdf`}>
            <Download aria-hidden="true" />
            Download PDF
          </a>
        </PortalButton>
      </div>

      <Section title="What it is for">
        <Lines items={data.items ?? []} money={money} />
        <Totals data={data} money={money} />
      </Section>

      {data.terms && (
        <Section title="Terms">
          <p className={cn(SURFACE, 'whitespace-pre-line p-4 text-sm [overflow-wrap:anywhere]')}>{data.terms}</p>
        </Section>
      )}

      {canAsk && (
        <PortalButton asChild variant="outline">
          <Link href={`/portal/support/new?${new URLSearchParams({ subject: `Question about ${word} ${data.number}` })}`}>
            Ask about this {word}
          </Link>
        </PortalButton>
      )}
    </>
  )
}

function extras(item: LineItem, money: (value: number) => string): string[] {
  return [
    `${Number(item.quantity)} × ${money(item.unitPrice)}`,
    Number(item.discountPercent) > 0 ? `${Number(item.discountPercent)}% off` : '',
    Number(item.taxPercent) > 0 ? `${item.taxName || 'Tax'} ${Number(item.taxPercent)}%` : '',
  ].filter(Boolean)
}

/** A list on a phone, a table where there is room for columns. Only one of the two is ever shown. */
function Lines({ items, money }: { items: LineItem[]; money: (value: number) => string }) {
  if (!items.length) return <p className="text-muted-foreground">No lines are listed.</p>
  return (
    <>
      <ul className={cn(SURFACE, 'divide-y divide-border sm:hidden')}>
        {items.map((item, index) => (
          <li key={index} className="space-y-1 p-4">
            <p className="font-medium [overflow-wrap:anywhere]">{item.description}</p>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                {extras(item, money).map((text) => (
                  <span key={text}>{text}</span>
                ))}
              </span>
              <span className="font-semibold tabular-nums">{money(item.total)}</span>
            </p>
          </li>
        ))}
      </ul>
      <div className={cn(SURFACE, 'hidden overflow-x-auto sm:block')}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th scope="col" className="p-3 font-medium">Item</th>
              <th scope="col" className="p-3 text-right font-medium">Quantity</th>
              <th scope="col" className="p-3 text-right font-medium">Price</th>
              <th scope="col" className="p-3 text-right font-medium">Discount</th>
              <th scope="col" className="p-3 text-right font-medium">Tax</th>
              <th scope="col" className="p-3 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {items.map((item, index) => (
              <tr key={index}>
                <td className="p-3 align-top [overflow-wrap:anywhere]">{item.description}</td>
                <td className="p-3 text-right align-top">{Number(item.quantity)}</td>
                <td className="p-3 text-right align-top">{money(item.unitPrice)}</td>
                <td className="p-3 text-right align-top">{Number(item.discountPercent) > 0 ? `${Number(item.discountPercent)}%` : 'None'}</td>
                <td className="whitespace-nowrap p-3 text-right align-top">{Number(item.taxPercent) > 0 ? `${item.taxName || 'Tax'} ${Number(item.taxPercent)}%` : 'None'}</td>
                <td className="p-3 text-right align-top font-semibold">{money(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Totals({ data, money }: { data: InvoiceDetail | QuoteDetail; money: (value: number) => string }) {
  const rows: [string, string][] = [['Subtotal', money(data.subtotal)]]
  if (Number(data.discountAmount)) rows.push(['Discount', `-${money(data.discountAmount)}`])
  if (Number(data.taxTotal)) rows.push(['Tax', money(data.taxTotal)])
  if (Number(data.shipping)) rows.push(['Shipping', money(data.shipping)])
  if (Number(data.adjustment)) rows.push(['Adjustment', money(data.adjustment)])

  return (
    <dl className={cn(SURFACE, 'space-y-2 p-4 tabular-nums sm:ml-auto sm:w-80')}>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t border-border pt-2 text-lg font-bold">
        <dt>Total</dt>
        <dd>{money(data.total)}</dd>
      </div>
    </dl>
  )
}
