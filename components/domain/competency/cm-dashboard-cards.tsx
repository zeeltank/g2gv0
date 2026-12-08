'use client'

import React from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ProgressBar } from '@/components/ui/progress-bar'
import { cn } from '@/lib/utils'
import { nextActions, readiness, trustChip, type ActionTarget, type TrustTone } from '@/lib/competency/dashboard-actions'
import type { CapabilityHealth } from '@/services/competency/command-center'

/**
 * THE THREE QUESTIONS (DA2, the owner's choice "Admin A - three questions"): 1 Are we ready? 2 Can I trust it? 3 What should I do next?
 *
 * Props-only, so it renders and clicks in a test. Every figure is a count the server already gave; what a figure MEANS (the next-action conditions, the trust chip, the sentence under
 * the readiness bar) is decided in lib/competency/dashboard-actions.ts, which has its own test. This file only draws it.
 *
 * Colours are the design system's tokens: a solid success or warning fill takes its own dark foreground token (white on them is 2.3 : 1, see globals.css), the trust bar is primary against
 * warning, the readiness bar is success.
 */

const nf = (n: number) => n.toLocaleString()

/** Opens a real screen by its access link; `query` is appended (e.g. '?tab=requirements'). The container resolves it against the signed-in profile's menu. */
export type OpenScreen = (accessLink: string, query?: string) => void

/** Every access link the dashboard can send someone to from these cards and the gap table. */
export interface DashboardLinks {
  requirements: string
  assessments: string
  gapInbox: string
  /** Where the people below a gap that already has a course are worked (LMS Assignments). */
  assignments: string
  centers: string
}

/** A solid chip: the success / warning fill with its own dark foreground. Badge's default variant turns blue on hover, so the hover colour is pinned. */
export const SOLID_CHIP = {
  success: 'border-transparent bg-success font-semibold text-success-foreground hover:bg-success',
  warning: 'border-transparent bg-warning font-semibold text-warning-foreground hover:bg-warning',
} as const

const CHIP: Record<TrustTone, { variant: 'default' | 'muted'; className?: string }> = {
  'needs-checking': { variant: 'default', className: SOLID_CHIP.warning },
  'mostly-verified': { variant: 'default', className: SOLID_CHIP.success },
  split: { variant: 'muted' },
  none: { variant: 'muted' },
}

function CardLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="text-xs font-medium text-muted-foreground">{children}</h2>
}

/* ---- 1 Are we ready? ---- */

export function ReadyCard({ health }: { health: CapabilityHealth }) {
  const r = readiness(health)

  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="dash-ready">
      <CardLabel>1 · Are we ready?</CardLabel>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-4xl font-semibold leading-none text-foreground">{r.figure}</span>
        <span className="text-sm text-muted-foreground">{r.label}</span>
      </div>
      {/* decorative: the figure and the sentences carry the meaning */}
      <ProgressBar value={r.percent} variant="success" size="lg" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{r.lines.join(' ')}</p>
    </Card>
  )
}

/* ---- 2 Can I trust it? ---- */

function CountRow({ label, value, note, swatch }: { label: string; value: number; note?: string; swatch?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="flex min-w-0 items-center gap-2 text-foreground">
        {swatch && <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', swatch)} />}
        <span className="min-w-0">{label}</span>
      </dt>
      <dd className="shrink-0 font-semibold text-foreground">
        {nf(value)}
        {note && <span className="font-normal text-muted-foreground"> {note}</span>}
      </dd>
    </div>
  )
}

export function TrustCard({ health }: { health: CapabilityHealth }) {
  const e = health.evidence
  const chip = trustChip(e)
  const style = CHIP[chip.tone]
  const selfShare = e.ratings > 0 ? (e.self_reported / e.ratings) * 100 : 0
  const verifiedShare = e.ratings > 0 ? (e.assessor_rated / e.ratings) * 100 : 0

  // Only when this organisation has the switch on AND the server carried the count: an older server, or every switch off, says nothing here.
  const unverified = health.engine?.self_rating_is_unverified ? health.requirements.unverified : undefined
  const staleDays = health.engine?.stale_after_days ?? 0
  const stale = staleDays > 0 ? health.requirements.stale : undefined

  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="dash-trust">
      <CardLabel>2 · Can I trust it?</CardLabel>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge variant={style.variant} className={style.className}>{chip.label}</Badge>
        <span className="text-sm text-muted-foreground">
          {e.ratings > 0 ? `${nf(e.ratings)} ratings behind these figures` : 'No ratings are on record for these people yet, so nobody can be measured.'}
        </span>
      </div>
      <div
        role="img"
        aria-label={e.ratings > 0 ? `${nf(e.self_reported)} of ${nf(e.ratings)} ratings are self-ratings` : 'No ratings yet'}
        className="flex h-3.5 overflow-hidden rounded-full bg-muted"
      >
        {e.ratings > 0 && (
          <>
            <div className="bg-primary" style={{ width: `${verifiedShare}%` }} />
            <div className="bg-warning" style={{ width: `${selfShare}%` }} />
          </>
        )}
      </div>
      <dl className="flex flex-col gap-1 text-sm">
        <CountRow label="Given by an assessor or a test" value={e.assessor_rated} swatch="bg-primary" />
        <CountRow
          label="Self-ratings (unverified)"
          value={e.self_reported}
          note={e.ratings > 0 ? `${Math.round(selfShare)}%` : undefined}
          swatch="bg-warning"
        />
        <CountRow label="Requirements not rated yet" value={health.requirements.unmeasured} />
        {unverified !== undefined && <CountRow label="Requirements resting on self-ratings alone" value={unverified} />}
        {stale !== undefined && <CountRow label={`Requirements with a rating older than ${nf(staleDays)} days`} value={stale} />}
      </dl>
      {e.last_rated_at && <p className="text-xs text-muted-foreground">Latest rating: {String(e.last_rated_at).slice(0, 10)}</p>}
    </Card>
  )
}

/* ---- 3 What should I do next? ---- */

export function NextCard({ health, onOpen, links }: { health: CapabilityHealth; onOpen: OpenScreen; links: DashboardLinks }) {
  const actions = nextActions(health)

  const open = (to: ActionTarget) => {
    if (to === 'requirements') onOpen(links.requirements, '?tab=requirements')
    else if (to === 'assessments') onOpen(links.assessments)
    else onOpen(links.gapInbox)
  }

  return (
    <Card className="flex flex-col gap-3 p-5 md:col-span-2 xl:col-span-1" data-testid="dash-next">
      <CardLabel>3 · What should I do next?</CardLabel>
      {actions.length === 0 ? (
        <p className="text-sm font-medium text-foreground">Nothing needs your attention</p>
      ) : (
        <ul className="flex flex-col">
          {actions.map((a, i) => (
            <li key={a.key} data-action={a.key} className={cn('flex flex-col gap-1 py-3 first:pt-0 last:pb-0', i < actions.length - 1 && 'border-b border-border')}>
              <span className="text-sm font-medium text-foreground">{a.title}</span>
              <span className="text-sm text-muted-foreground">{a.why}</span>
              <Button size="sm" variant={i === 0 ? 'default' : 'outline'} className="mt-1 self-start" onClick={() => open(a.to)}>
                {a.label}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
