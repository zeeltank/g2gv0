'use client'

import { motion } from 'framer-motion'
import { EASE } from '@/lib/motion/variants'
import { Swatch } from '@/components/shared/dashboard/chart-parts'
import { SCALE_TOP, levelBarsSummary, type LevelBar } from './capability-figures'
import { STATUS_LABEL } from './competency-model'
import { useCalm, useFirstView } from './use-first-view'

const LEVELS = Array.from({ length: SCALE_TOP }, (_, index) => index + 1)

/**
 * Where each competency stands against the level the role asks for: one bar per competency on the five-level scale, the level reached as the filled part and the target as a
 * tick. The bars grow from nothing the first time the chart is on screen (not at all for a person who asked for less motion). The names and numbers are written out beside every
 * bar, so the drawing is only the picture: it is hidden from assistive technology and the list says the same thing. A competency nobody has rated gets its words and no bar,
 * never a bar of zero.
 */
export function LevelBarsChart({ bars, total }: { bars: ReadonlyArray<LevelBar>; total: number }) {
  const calm = useCalm()
  const { ref, seen } = useFirstView<HTMLDivElement>()
  const drawn = seen || calm

  return (
    <figure ref={ref} aria-label="Level reached against target, by competency" className="m-0 flex flex-col gap-3">
      <p className="sr-only">{levelBarsSummary(bars)}</p>

      <ul className="flex flex-col gap-3">
        {bars.map((bar, index) => (
          <li key={bar.id} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className="min-w-0 break-words text-sm text-foreground">{bar.name}</span>
              {/* A real space between the two spans: in the flex row it takes no room, but copied text and some screen readers would otherwise run the name into the level. */}
              {' '}
              <span className="text-xs tabular-nums text-muted-foreground">
                {bar.reachedText ? `Level ${bar.reachedText}` : STATUS_LABEL.not_assessed}
                {' · '}
                {bar.targetText ? `Target ${bar.targetText}` : 'No target'}
              </span>
            </div>
            <div aria-hidden="true" className="relative h-2 rounded-full bg-muted">
              {bar.reached !== null && (
                <motion.div
                  className={bar.status === 'mandatory_below' ? 'absolute inset-y-0 left-0 rounded-full bg-destructive' : 'absolute inset-y-0 left-0 rounded-full bg-primary'}
                  initial={calm ? false : { width: 0 }}
                  animate={{ width: drawn ? `${bar.reached * 100}%` : 0 }}
                  transition={calm ? { duration: 0 } : { duration: 0.8, ease: EASE, delay: index * 0.06 }}
                />
              )}
              {bar.target !== null && (
                <motion.span
                  className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
                  style={{ left: `${bar.target * 100}%` }}
                  initial={calm ? false : { opacity: 0 }}
                  animate={{ opacity: drawn ? 1 : 0 }}
                  transition={calm ? { duration: 0 } : { duration: 0.4, ease: EASE, delay: 0.5 + index * 0.06 }}
                />
              )}
            </div>
          </li>
        ))}
      </ul>

      <div aria-hidden="true" className="relative h-4 text-xs tabular-nums text-muted-foreground">
        {LEVELS.map((level) => (
          <span key={level} className="absolute -translate-x-1/2" style={{ left: `${(level / SCALE_TOP) * 100}%` }}>{level}</span>
        ))}
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5"><Swatch color="var(--primary)" /><span>Level reached</span></li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-0.5 rounded-full bg-foreground" /><span>Target for the role</span></li>
        <li className="flex items-center gap-1.5"><Swatch color="var(--destructive)" /><span>Mandatory below target</span></li>
      </ul>

      {total > bars.length && <p className="text-xs text-muted-foreground">Showing {bars.length} of {total} competencies, mandatory and largest gaps first. The list below has all of them.</p>}
    </figure>
  )
}
