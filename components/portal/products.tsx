import { CalendarClock, ChevronRight, CircleCheck, Megaphone } from 'lucide-react'
import Link from 'next/link'
import { dueText, formatDate } from '@/lib/portal/format'
import { productTitle, readyStory } from '@/lib/portal/product'
import type { PortalUpdate, ProductSummary } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { StepMeter } from './ui/meter'
import { SURFACE } from './ui/page'
import { ProductStatusBadge, WaitingBadge } from './ui/status'

/** The ready date in one line, for a list. The promised date stays next to a date that has moved. */
export function ReadyLine({ product }: { product: ProductSummary }) {
  const story = readyStory(product)
  if (story.kind === 'live') {
    return <>{story.date ? <>Live since <strong>{formatDate(story.date)}</strong></> : 'Live'}</>
  }
  if (story.kind === 'cancelled') return <>This was cancelled.</>
  if (story.kind === 'unknown') return <>Ready date not set yet.</>
  if (story.kind === 'date') return <>Ready by <strong>{formatDate(story.date)}</strong></>
  return (
    <>
      Now expected <strong>{formatDate(story.expected)}</strong> (promised {formatDate(story.promised)})
    </>
  )
}

export function ProductCard({ product, heading: Heading = 'h3' }: { product: ProductSummary; heading?: 'h2' | 'h3' }) {
  const next = product.nextStep
  const due = dueText(next?.dueDate)
  const waiting = Number(product.waitingOnYou) || 0
  return (
    <li className={cn(SURFACE, 'relative p-4 hover:border-primary/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-2')}>
      <Heading className="text-lg font-semibold [overflow-wrap:anywhere]">
        {/* The link covers the whole card, so a tap anywhere opens the product. */}
        <Link href={`/portal/products/${encodeURIComponent(String(product.id))}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl">
          {productTitle(product)}
        </Link>
      </Heading>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <ProductStatusBadge status={product.status} label={product.statusLabel} />
        {waiting > 0 && <WaitingBadge label={waiting > 1 ? `Waiting on you: ${waiting} steps` : undefined} />}
      </div>
      <div className="mt-3">
        <StepMeter done={Number(product.progress?.done) || 0} total={Number(product.progress?.total) || 0} />
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {next && product.status !== 'live' && product.status !== 'cancelled' && (
            <p className="[overflow-wrap:anywhere]">
              <span className="text-muted-foreground">Next:</span> {next.title}
              {due ? <span className={due.overdue ? 'text-destructive' : 'text-muted-foreground'}> ({due.text})</span> : null}
            </p>
          )}
          <p>
            <ReadyLine product={product} />
          </p>
          {product.latestUpdate && (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {['Latest news', formatDate(product.latestUpdate.date)].filter(Boolean).join(', ')}: {product.latestUpdate.title}
            </p>
          )}
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </div>
    </li>
  )
}

export function UpdateList({
  updates,
  showProduct,
  heading: Heading = 'h3',
}: {
  updates: PortalUpdate[]
  showProduct?: boolean
  heading?: 'h2' | 'h3'
}) {
  return (
    <ul className={cn(SURFACE, 'divide-y divide-border')}>
      {updates.map((update) => {
        const moved = update.kind === 'date_change'
        const Icon = moved ? CalendarClock : Megaphone
        return (
          <li key={update.id} className="flex gap-3 p-4">
            <Icon aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" />
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <Heading className="font-semibold">{update.title}</Heading>
              <p className="text-sm text-muted-foreground">
                {moved ? 'Date change. ' : ''}
                {[formatDate(update.date), showProduct ? update.productName : ''].filter(Boolean).join(', ')}
              </p>
              {update.body && <p className="mt-1 whitespace-pre-line">{update.body}</p>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function AllClear() {
  return (
    <p className="flex items-center gap-2 rounded-2xl border border-success/40 bg-success/10 p-4 font-medium">
      <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-[color-mix(in_oklab,var(--success)_55%,var(--foreground))]" />
      Nothing is waiting on you right now.
    </p>
  )
}
