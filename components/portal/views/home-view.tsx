'use client'

import { ChevronRight, ClipboardList, LifeBuoy, MessageSquare, Package, Receipt } from 'lucide-react'
import Link from 'next/link'
import { dueText, flag, formatMoney, plural } from '@/lib/portal/format'
import { useDashboard, useMe } from '@/lib/portal/queries'
import type { Dashboard, DashboardAction } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { AllClear, ProductCard, UpdateList } from '../products'
import { FOCUS } from '../ui/controls'
import { PageHeader, Section, SURFACE, TextLink } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'
import { WaitingLink, WaitingOnYou } from '../waiting'

const ICONS = { step: ClipboardList, ticket: MessageSquare, invoice: Receipt }

function actionHref(action: DashboardAction): string {
  const to = (base: string, id: DashboardAction['productId']) => (id != null ? `${base}/${encodeURIComponent(String(id))}` : base)
  if (action.type === 'ticket') return to('/portal/support', action.ticketId)
  if (action.type === 'invoice') return action.invoiceId != null ? to('/portal/billing/invoices', action.invoiceId) : '/portal/billing'
  return to('/portal/products', action.productId)
}

export function HomeView() {
  const dashboard = useDashboard()
  const me = useMe()
  const firstName = me.data?.contact.name.trim().split(/\s+/)[0]
  const header = (
    <PageHeader title={firstName ? `Hello, ${firstName}` : 'Hello'}>
      {me.data && <p className="text-muted-foreground">{me.data.organization.name}</p>}
    </PageHeader>
  )

  if (!dashboard.data) {
    return (
      <>
        {header}
        {dashboard.isError ? (
          <ErrorBlock error={dashboard.error} onRetry={() => dashboard.refetch()} />
        ) : (
          <LoadingBlock label="Loading your page…" rows={4} />
        )}
      </>
    )
  }

  const { products = [], actions = [], updates = [] } = dashboard.data
  const supplier = me.data?.supplier.name ?? 'your supplier'

  return (
    <>
      {header}

      {actions.length > 0 ? (
        <WaitingOnYou count={actions.length}>
          {actions.map((action, index) => (
            <WaitingLink
              key={`${action.type}-${action.ticketId ?? action.invoiceId ?? action.productId ?? ''}-${index}`}
              href={actionHref(action)}
              icon={ICONS[action.type] ?? ClipboardList}
              title={action.title}
              detail={action.detail}
              due={dueText(action.dueDate)}
            />
          ))}
        </WaitingOnYou>
      ) : (
        <AllClear />
      )}

      <Section title="Your products">
        {products.length ? (
          <ul className="space-y-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        ) : (
          <EmptyBlock icon={<Package className="size-6" />} title="Nothing to show yet">
            When {supplier} starts setting up what you bought, you can follow it here.
          </EmptyBlock>
        )}
      </Section>

      {updates.length > 0 && (
        <Section title="Latest news" action={updates.length > 3 ? <TextLink href="/portal/updates">See all news</TextLink> : undefined}>
          <UpdateList updates={updates.slice(0, 3)} showProduct />
        </Section>
      )}

      <Shortcuts dashboard={dashboard.data} tickets={!me.data || flag(me.data.permissions.tickets)} billing={!!me.data && flag(me.data.permissions.billing)} />
    </>
  )
}

function Shortcuts({ dashboard, tickets, billing }: { dashboard: Dashboard; tickets: boolean; billing: boolean }) {
  if (!tickets && !billing) return null
  const open = Number(dashboard.openTickets) || 0
  const unpaid = dashboard.unpaid
  const owed =
    unpaid && Number(unpaid.count) > 0
      ? `${plural(Number(unpaid.count), 'invoice')} to pay: ${unpaid.totals.map((total) => formatMoney(total.amount, total.currency)).join(', ')}`
      : 'No invoices waiting to be paid'

  return (
    <Section title="Help and billing">
      <ul className={cn(SURFACE, 'divide-y divide-border')}>
        {tickets && (
          <Shortcut href="/portal/support" icon={LifeBuoy} title="Support" detail={open ? plural(open, 'open request') : 'Ask us for help'} />
        )}
        {billing && <Shortcut href="/portal/billing" icon={Receipt} title="Billing" detail={owed} />}
      </ul>
    </Section>
  )
}

function Shortcut({ href, icon: Icon, title, detail }: { href: string; icon: typeof Receipt; title: string; detail: string }) {
  return (
    <li>
      <Link href={href} className={cn('flex min-h-16 items-center gap-3 p-4 hover:bg-muted first:rounded-t-2xl', FOCUS, 'focus-visible:ring-inset focus-visible:ring-offset-0')}>
        <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">{detail}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  )
}
