'use client'

import type { ProfileCapability } from '@/lib/competency/profile-capability'

/**
 * THE THREE-STEP READINESS BAR of the Employee Profile's summary card (UI-2, 7 Dec 2026; audit UX4 change 2).
 *
 * It replaces the ring, which said the same thing a second time as an empty grey circle until somebody was met. The bar is one strip cut into Met, Below target and Not rated yet, each part as wide as
 * its share of the person's required competencies (COUNTS, never levels: the rule `profile-capability.ts` states). Requirements the engine will not yet call met or short are the rest of the strip
 * (the track). The numbers beside it carry the meaning, so the strip says it in words too, to a screen reader. Nothing is drawn until the requirements have loaded: no bar is better than a bar of zeros.
 */
const percent = (count: number, total: number) => `${Number(((count / total) * 100).toFixed(2))}%`

export function ReadinessBar({ capability }: { capability: ProfileCapability }) {
  if (capability.kind !== 'ready' || capability.total === 0) return null
  const { met, below, notRated, notConfirmed, total } = capability
  const words = `${met} met, ${below} below target, ${notRated} not rated yet${notConfirmed > 0 ? `, ${notConfirmed} not confirmed` : ''}`
  const segments = [
    { key: 'met', count: met, color: 'bg-success' },
    { key: 'below', count: below, color: 'bg-warning' },
    { key: 'not-rated', count: notRated, color: 'bg-muted-foreground' },
  ]

  return (
    <div role="img" aria-label={words} data-testid="readiness-bar" className="flex h-2 w-full min-w-40 overflow-hidden rounded-full bg-muted">
      {segments.map((segment) => (
        <div key={segment.key} data-segment={segment.key} className={segment.color} style={{ width: percent(segment.count, total) }} />
      ))}
    </div>
  )
}
