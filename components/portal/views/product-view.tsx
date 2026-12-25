'use client'

import { Circle, CircleCheck, CirclePause, CircleDot, ClipboardList, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { dueText, flag, formatDate, isPast, plural } from '@/lib/portal/format'
import { productTitle, readyStory } from '@/lib/portal/product'
import { useMe, useProduct } from '@/lib/portal/queries'
import type { ProductDetail, ProductStep, StepState } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { UpdateList } from '../products'
import { PortalButton } from '../ui/controls'
import { StepMeter } from '../ui/meter'
import { PageHeader, Section, SURFACE, TextLink } from '../ui/page'
import { ErrorBlock, LoadingBlock, Notice } from '../ui/states'
import { ProductStatusBadge, WaitingBadge } from '../ui/status'
import { WaitingLink, WaitingOnYou } from '../waiting'

const BACK = { href: '/portal/products', label: 'All products' }

/** The link that opens a new request with this product and a title already filled in. */
function requestHref(product: ProductDetail, subject?: string): string {
  const query = new URLSearchParams({ productId: String(product.id) })
  if (subject) query.set('subject', subject.slice(0, 191))
  return `/portal/support/new?${query}`
}

export function ProductView({ id }: { id: string }) {
  const product = useProduct(id)
  const me = useMe()

  if (!product.data) {
    return (
      <>
        <PageHeader title="Product" back={BACK} />
        {product.isError ? (
          <ErrorBlock error={product.error} onRetry={() => product.refetch()} back={BACK} />
        ) : (
          <LoadingBlock label="Loading this product…" />
        )}
      </>
    )
  }

  const data = product.data
  const steps = data.steps ?? []
  const supplier = me.data?.supplier.name ?? 'your supplier'
  const canAsk = !me.data || flag(me.data.permissions.tickets)
  const waiting = steps.filter((step) => flag(step.needsYou) && step.state !== 'done')
  const name = productTitle(data)

  return (
    <>
      <PageHeader title={name} back={BACK} badge={<ProductStatusBadge status={data.status} label={data.statusLabel} />} />

      {(waiting.length > 0 || flag(data.waitingOnYou)) && (
        <WaitingOnYou count={waiting.length || undefined}>
          {waiting.map((step) => (
            <WaitingLink
              key={step.id}
              href={canAsk ? requestHref(data, `About: ${step.title}`) : '#all-steps'}
              icon={ClipboardList}
              title={step.title}
              detail={step.note ?? (canAsk ? 'Tap to send it or ask about it.' : `Please contact ${supplier} about this.`)}
              due={dueText(step.dueDate)}
            />
          ))}
          {waiting.length === 0 && (
            <WaitingLink
              href={canAsk ? requestHref(data, `About ${name}`) : '#all-steps'}
              icon={ClipboardList}
              title={`${supplier} is waiting for something from you`}
              detail={canAsk ? 'Tap to ask what is needed.' : `Please contact ${supplier}.`}
            />
          )}
        </WaitingOnYou>
      )}

      <ReadyPanel product={data} />
      <HappeningNow product={data} />

      {steps.length > 0 && (
        <div id="all-steps">
          <Section title="All steps">
            <ol className={cn(SURFACE, 'divide-y divide-border')}>
              {steps.map((step) => (
                <Step key={step.id} step={step} />
              ))}
            </ol>
          </Section>
        </div>
      )}

      {data.updates?.length > 0 && (
        <Section title="News about this">
          <UpdateList updates={data.updates} />
        </Section>
      )}

      <Section title="Questions?">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {canAsk && (
            <PortalButton asChild variant="outline">
              <Link href={requestHref(data)}>Ask about this product</Link>
            </PortalButton>
          )}
          <TextLink href={data.productName ? `/portal/help?product=${encodeURIComponent(data.productName)}` : '/portal/help'}>
            Common questions
          </TextLink>
        </div>
      </Section>
    </>
  )
}

/** When will it be ready? The promised date stays beside the current one, with the reason when it moved. */
function ReadyPanel({ product }: { product: ProductDetail }) {
  const story = readyStory(product)
  const reason = product.delayReason?.trim()
  const late =
    (story.kind === 'date' && isPast(story.date)) || (story.kind === 'moved' && isPast(story.expected))

  return (
    <Section title={story.kind === 'live' || story.kind === 'cancelled' ? 'Where it stands' : 'When will it be ready?'}>
      <div className={cn(SURFACE, 'space-y-4 p-4')}>
        {story.kind === 'moved' && (
          // Side by side where both dates fit on one line each; one under the other on the narrowest phones.
          <dl className="flex flex-wrap gap-2">
            <div className="min-w-max flex-1 py-3 pr-2">
              <dt className="text-sm text-muted-foreground">Promised</dt>
              <dd className="mt-1 text-lg font-semibold">{formatDate(story.promised)}</dd>
            </div>
            <div className="min-w-max flex-[2] rounded-xl bg-primary/10 p-3">
              <dt className="text-sm font-semibold">Now expected</dt>
              <dd className="mt-1 text-xl font-bold leading-tight sm:text-2xl">{formatDate(story.expected)}</dd>
              <dd className="mt-1 text-sm">
                {plural(Math.abs(story.days), 'day')} {story.days > 0 ? 'later' : 'earlier'}
              </dd>
            </div>
          </dl>
        )}
        {story.kind === 'date' && (
          <p>
            <span className="block text-sm text-muted-foreground">Ready by</span>
            <span className="text-3xl font-bold leading-tight">{formatDate(story.date)}</span>
          </p>
        )}
        {story.kind === 'live' && (
          <p>
            <span className="block text-sm text-muted-foreground">{story.date ? 'Live since' : 'This is'}</span>
            <span className="text-3xl font-bold leading-tight">{story.date ? formatDate(story.date) : 'Live'}</span>
          </p>
        )}
        {story.kind === 'cancelled' && <p>This was cancelled.</p>}
        {story.kind === 'unknown' && <p>There is no ready date yet. It appears here once setup starts.</p>}

        {reason && story.kind === 'moved' && (
          <p className="[overflow-wrap:anywhere]">
            <span className="font-semibold">Why the date moved: </span>
            {reason}
          </p>
        )}
        {late && <Notice tone="warning">This date has passed and it is not live yet.</Notice>}

        <StepMeter
          done={Number(product.progress?.done) || 0}
          total={Number(product.progress?.total) || 0}
          states={product.steps?.map((step) => step.state)}
        />

        {(product.purchasedOn || product.startDate) && (
          <p className="text-sm text-muted-foreground">
            {product.purchasedOn && `Bought on ${formatDate(product.purchasedOn)}. `}
            {product.startDate && `Setup started on ${formatDate(product.startDate)}.`}
          </p>
        )}
      </div>
    </Section>
  )
}

function HappeningNow({ product }: { product: ProductDetail }) {
  if (product.status === 'cancelled') return null
  const steps = product.steps ?? []
  const current = steps.filter((step) => step.state === 'in_progress' || step.state === 'on_hold')
  const next = steps.find((step) => step.state === 'upcoming')

  let message: string | null = null
  if (!current.length) {
    if (product.status === 'live') message = 'Everything is set up.'
    else if (product.status === 'not_started') message = 'Setup has not started yet.'
    else if (product.status === 'on_hold') message = 'Work is on hold.'
    else if (next) message = `Next up: ${next.title}.`
    else if (product.nextStep) message = `Next up: ${product.nextStep.title}.`
    else message = 'Setup is under way.'
  }

  return (
    <Section title="What is happening now">
      <div className={cn(SURFACE, 'p-4')}>
        {message ? (
          <p>{message}</p>
        ) : (
          <ul className="space-y-3">
            {current.map((step) => (
              <li key={step.id} className="[overflow-wrap:anywhere]">
                <p className="font-semibold">
                  {step.title}
                  {step.state === 'on_hold' ? ' (on hold)' : ''}
                </p>
                {step.note && <p className="whitespace-pre-line text-muted-foreground">{step.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  )
}

const STATE: Record<StepState, { label: string; icon: LucideIcon; ink: string }> = {
  done: { label: 'Done', icon: CircleCheck, ink: 'text-[color-mix(in_oklab,var(--success)_65%,var(--foreground))]' },
  in_progress: { label: 'Happening now', icon: CircleDot, ink: 'text-primary' },
  on_hold: { label: 'On hold', icon: CirclePause, ink: 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]' },
  upcoming: { label: 'Coming up', icon: Circle, ink: 'text-muted-foreground' },
}

function Step({ step }: { step: ProductStep }) {
  const { label, icon: Icon, ink } = STATE[step.state] ?? STATE.upcoming
  const due = step.state === 'done' ? null : dueText(step.dueDate)
  return (
    <li className="flex gap-3 p-4">
      <Icon aria-hidden="true" className={cn('mt-0.5 size-6 shrink-0', ink)} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className="font-semibold">{step.title}</p>
        <p className="text-sm text-muted-foreground">
          {label}
          {step.state === 'done' && step.doneOn ? ` on ${formatDate(step.doneOn)}` : ''}
          {due ? <span className={cn(due.overdue && 'font-semibold text-destructive')}>, {due.text}</span> : null}
        </p>
        {step.note && <p className="mt-1 whitespace-pre-line text-sm">{step.note}</p>}
        {flag(step.needsYou) && step.state !== 'done' && (
          <p className="mt-2">
            <WaitingBadge label="Needs you" />
          </p>
        )}
      </div>
    </li>
  )
}
