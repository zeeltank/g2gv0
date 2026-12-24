'use client'

import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { Info } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { DURATION, EASE } from '@/lib/motion/variants'
import type { CapabilityKpi } from './capability-figures'
import { useCalm } from './use-first-view'

/**
 * A small info button that shows one short sentence. It opens on hover, on keyboard focus and on a tap, and closes on Escape or when it loses focus; the sentence is joined to the
 * button with aria-describedby while it is open. It is drawn inside its card, not in a layer over the page, so the drawer cannot clip it or trap focus away from it.
 */
function HintButton({ label, hint }: { label: string; hint: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="relative shrink-0" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info aria-hidden="true" className="size-3.5" />
      </button>
      {open && (
        <span id={id} role="tooltip" className="absolute right-0 top-full z-10 mt-1 w-44 rounded-md border border-border bg-card px-2.5 py-1.5 text-left text-xs font-normal text-foreground shadow-card">
          {hint}
        </span>
      )}
    </span>
  )
}

/**
 * The key figures of the Capability tab: four cards, two across on a phone and four across from the small breakpoint up. Each has a plain label, one figure, what it counts and a
 * hint button. The cards rise in one after another the first time they are drawn (not at all for a person who asked for less motion).
 */
export function CapabilityKpis({ kpis }: { kpis: ReadonlyArray<CapabilityKpi> }) {
  const calm = useCalm()
  return (
    <ul aria-label="Capability at a glance" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {kpis.map((kpi, index) => (
        <motion.li
          key={kpi.id}
          className="min-w-0"
          initial={calm ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={calm ? { duration: 0 } : { duration: DURATION.slow, ease: EASE, delay: index * 0.06 }}
        >
          <Card className="flex h-full flex-col gap-1 p-4">
            <span className="flex items-start justify-between gap-1">
              <span className="text-xs text-muted-foreground">{kpi.label}</span>
              <HintButton label={kpi.label} hint={kpi.hint} />
            </span>
            <span className="text-2xl font-medium leading-8 tabular-nums text-foreground">{kpi.value}</span>
            <span className="text-xs text-muted-foreground">{kpi.caption}</span>
          </Card>
        </motion.li>
      ))}
    </ul>
  )
}
