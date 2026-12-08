'use client'

import React from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ringGeometry } from '@/lib/competency/progress-ring'

/**
 * THE STAT CARDS OF THE PLAN WORKSPACE (UI-1, 7 Dec 2026; owner decisions 4 and 5), as small props-only parts so they are tested without a server.
 *
 * `TrendNote` shows a direction only when there IS a change, and colours it by what the change means (`better`): a rise in completed plans is good, a rise in a plain count is neither.
 * The words carry the information in the foreground colour, so the arrow is a second cue and never the only one. `ProgressRing` draws its arc from its own radius
 * (lib/competency/progress-ring.ts). The old cards drew a green up-arrow whatever the delta and a ring that over-drew from 50 percent.
 */
export type BetterWhen = 'up' | 'down' | 'none'

export function TrendNote({ delta, better = 'up' }: { delta: number | null | undefined; better?: BetterWhen }) {
  const change = typeof delta === 'number' && Number.isFinite(delta) ? delta : 0

  if (change === 0) {
    return (
      <p data-testid="trend" data-trend="flat" className="text-xs text-muted-foreground">
        <span aria-hidden="true">— </span>no change vs last month
      </p>
    )
  }

  const up = change > 0
  const good = better === 'none' ? null : up === (better === 'up')
  const Icon = up ? TrendingUp : TrendingDown

  return (
    <p data-testid="trend" data-trend={up ? 'up' : 'down'} className="flex items-center gap-1 text-xs text-foreground">
      <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', good === null ? 'text-muted-foreground' : good ? 'text-success' : 'text-destructive')} />
      <span className="tabular-nums">
        {up ? '+' : '−'}
        {Math.abs(change)} vs last month
      </span>
    </p>
  )
}

export function KpiCard({
  label,
  value,
  delta,
  loading,
  better = 'up',
}: {
  label: string
  value: number
  delta: number
  loading: boolean
  better?: BetterWhen
}) {
  return (
    <Card className="shadow-sm">
      <CardContent className="flex h-full flex-col gap-1 p-5">
        <p className="text-sm text-muted-foreground">{label}</p>
        {loading ? (
          <Skeleton className="mt-1 h-7 w-20" />
        ) : (
          <>
            <p className="text-2xl font-semibold leading-none text-foreground tabular-nums">{value}</p>
            <TrendNote delta={delta} better={better} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

const RING_SIZE = 56
const RING_STROKE = 4

export function ProgressRing({ percent, size = RING_SIZE }: { percent: number; size?: number }) {
  const { radius, circumference, offset, percent: shown } = ringGeometry(percent, size, RING_STROKE)
  const rounded = Math.round(shown)

  return (
    <div
      data-testid="ring"
      role="img"
      aria-label={`${rounded} percent`}
      className="relative flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size }}
    >
      <svg className="absolute inset-0 -rotate-90" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} className="fill-none stroke-muted" strokeWidth={RING_STROKE} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="fill-none stroke-primary"
          strokeWidth={RING_STROKE}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="z-10 text-xs font-semibold text-foreground tabular-nums">{rounded}%</span>
    </div>
  )
}

/** The "Plans in progress" card: the number on the left and the ring on the right, both from the same percent. */
export function RingCard({ label, value, percent, loading }: { label: string; value: number; percent: number; loading: boolean }) {
  return (
    <Card className="shadow-sm">
      <CardContent className="flex h-full items-center justify-between p-5">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-1 h-7 w-16" /> : <p className="mt-1 text-2xl font-semibold leading-none text-foreground tabular-nums">{value}</p>}
        </div>
        {!loading && <ProgressRing percent={percent} />}
      </CardContent>
    </Card>
  )
}
