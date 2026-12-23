'use client'

import { useEffect, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { statusText } from '@/lib/onboarding-guide/guide'
import type { JourneyStep } from '@/services/onboarding-guide/types'
import { VISUAL_META, fillStyle, visualOf } from './onboarding-ui'

/** The id of a step's button, so the screen can put the cursor back on it. */
export const rowId = (key: string) => `onboarding-step-${key}`

/**
 * The journey as a ribbon, after the K12 onboarding screen: one continuous band of chevrons that runs left to right, turns back on itself in a thick hairpin and runs right to
 * left, until it reaches the pill that ends the road.
 *
 * Geometry, which is K12's and is kept because it is the part that is hard to get right:
 *  - segments interlock: a chevron's point reaches NOTCH into the next one, which is pulled back by the same amount, so the band shows no triangular gap at a joint;
 *  - a segment that meets a turn is flat on that side, so the band runs into the arc instead of poking a point into it;
 *  - a row that runs right-to-left is laid out with `flex-row-reverse` and a mirrored clip-path (never `scaleX`, which would turn the words around). The DOM stays in step order,
 *    so the Tab key follows the steps in order whichever way the band runs;
 *  - the turn is an SVG semicircle (in the product's primary blue) stroked at the band's own thickness, the only way to get a true constant-width bend.
 *
 * What differs from K12: the marker above a segment is its NUMBER (K12 repeats the viewer's initials on every segment, which says the same thing eight times); a title may take
 * two lines instead of being cut; and only ONE layout is in the page at a time, so every step's button has one id. Below 640px the band cannot stay legible and the same steps are
 * a stacked list, with the end pill last.
 *
 * Every segment carries an icon and its status as words (in its tooltip and for a screen reader), never colour alone.
 */

const RIBBON_H = 56 // band thickness
const MARKER_ZONE = 44 // room above and below the band for the number and its line
const ROW_H = MARKER_ZONE * 2 + RIBBON_H // 144, also the centre-to-centre span of a turn
const TURN_R = ROW_H / 2 // 72
const TURN_W = TURN_R + RIBBON_H / 2 + 4 // 104
const NOTCH = 20 // chevron point depth
const BAND_TOP = MARKER_ZONE + RIBBON_H / 2 // 72
const SVG_H = BAND_TOP + ROW_H + RIBBON_H / 2 // 244
// The turns are the road, not a step: the product's primary blue taken a good way toward navy, so the blue "Next" segment that so often ends a row does not melt into the turn it runs into.
const TURN_STROKE = 'color-mix(in srgb, var(--primary) 55%, #0f172a)'

const FINISH = 'finish' as const
type Cell = JourneyStep | typeof FINISH

/** Chevron outline. `head` and `tail` flatten the edge that meets a turn (or the end pill). */
function clipPath(pointsLeft: boolean, head: boolean, tail: boolean): string {
  if (pointsLeft) {
    // A row that runs right-to-left ENTERS from a turn on its RIGHT (`head`: flat right edge, point on the left) and LEAVES into a turn, or into the end pill, on its LEFT (`tail`:
    // flat left edge, notch on the right). Ported as K12 writes them, these two were the other way round for this layout: a flat joint instead of interlocking chevrons, and a V cut
    // where the band meets the turn (seen in the first browser look, 23 Dec 2026).
    if (head && tail) return 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'
    if (head) return `polygon(${NOTCH}px 0%, 100% 0%, 100% 100%, ${NOTCH}px 100%, 0% 50%)`
    if (tail) return `polygon(0% 0%, 100% 0%, calc(100% - ${NOTCH}px) 50%, 100% 100%, 0% 100%)`

    return `polygon(${NOTCH}px 0%, 100% 0%, calc(100% - ${NOTCH}px) 50%, 100% 100%, ${NOTCH}px 100%, 0% 50%)`
  }

  if (head && tail) return 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'
  if (head) return `polygon(0% 0%, calc(100% - ${NOTCH}px) 0%, 100% 50%, calc(100% - ${NOTCH}px) 100%, 0% 100%)`
  if (tail) return `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, ${NOTCH}px 50%)`

  return `polygon(0% 0%, calc(100% - ${NOTCH}px) 0%, 100% 50%, calc(100% - ${NOTCH}px) 100%, 0% 100%, ${NOTCH}px 50%)`
}

/** Segments per row: 3 from 1024px, 2 from 640px, 1 (the stacked list) below. Without `matchMedia` (a test, an old browser) the full-width ribbon is drawn. */
function useColumns(): 1 | 2 | 3 {
  const [columns, setColumns] = useState<1 | 2 | 3>(3)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const wide = window.matchMedia('(min-width: 1024px)')
    const medium = window.matchMedia('(min-width: 640px)')
    const sync = () => setColumns(wide.matches ? 3 : medium.matches ? 2 : 1)

    sync()
    wide.addEventListener('change', sync)
    medium.addEventListener('change', sync)

    return () => {
      wide.removeEventListener('change', sync)
      medium.removeEventListener('change', sync)
    }
  }, [])

  return columns
}

/** The number above a segment, joined to the band by a line. */
function Marker({ number }: { number: number }) {
  return (
    <span aria-hidden="true" data-marker className="flex flex-col items-center" style={{ height: MARKER_ZONE }}>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-card text-[11px] font-semibold text-primary tabular-nums">{number}</span>
      <span className="w-px flex-1 bg-foreground/60" />
    </span>
  )
}

function Segment({ step, number, isNext, pointsLeft, head, tail, selected, onSelect }: {
  step: JourneyStep
  number: number
  isNext: boolean
  pointsLeft: boolean
  head: boolean
  tail: boolean
  selected: boolean
  onSelect: (step: JourneyStep) => void
}) {
  const visual = visualOf(step.status, isNext)
  const Icon = VISUAL_META[visual].icon
  const status = statusText(step)

  return (
    <div
      // The focus ring is a shadow of the whole cell, so it follows the chevron: a clip-path would cut an outline off.
      className="relative flex min-w-0 flex-1 flex-col items-center has-[:focus-visible]:[filter:drop-shadow(2px_0_0_var(--primary))_drop-shadow(-2px_0_0_var(--primary))_drop-shadow(0_2px_0_var(--primary))_drop-shadow(0_-2px_0_var(--primary))]"
      data-step={step.key} data-status={step.status} data-visual={visual}>
      <Marker number={number} />
      <button
        type="button"
        id={rowId(step.key)}
        aria-haspopup="dialog"
        aria-current={isNext ? 'step' : undefined}
        data-selected={selected}
        data-reverse={pointsLeft}
        data-visual={visual}
        title={`${step.title}: ${status}`}
        onClick={() => onSelect(step)}
        className="flex w-full touch-manipulation items-center justify-center px-7 text-center transition-[filter] duration-200 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[selected=true]:brightness-110 data-[selected=true]:saturate-150 motion-reduce:transition-none"
        style={{ height: RIBBON_H, clipPath: clipPath(pointsLeft, head, tail), ...fillStyle(visual, pointsLeft) }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon className="size-3.5 shrink-0 opacity-90" aria-hidden="true" />
          <span className="line-clamp-2 text-[13px] leading-tight font-semibold">{step.title}</span>
        </span>
        <span className="sr-only">{`, step ${number}, ${status}`}</span>
      </button>
      <span style={{ height: MARKER_ZONE }} aria-hidden="true" />
    </div>
  )
}

/** Thick 180-degree bend joining one row's band to the next. */
function Turn({ side }: { side: 'left' | 'right' }) {
  const start = BAND_TOP
  const end = BAND_TOP + ROW_H
  // sweep 1 bulges right, sweep 0 bulges left.
  const path = side === 'right'
    ? `M 0 ${start} H 4 A ${TURN_R} ${TURN_R} 0 0 1 4 ${end} H 0`
    : `M ${TURN_W} ${start} H ${TURN_W - 4} A ${TURN_R} ${TURN_R} 0 0 0 ${TURN_W - 4} ${end} H ${TURN_W}`

  return (
    <svg className="pointer-events-none absolute top-0" style={{ width: TURN_W, height: SVG_H, [side]: 0 }} viewBox={`0 0 ${TURN_W} ${SVG_H}`} fill="none" aria-hidden="true" focusable="false">
      <path d={path} style={{ stroke: TURN_STROKE }} strokeWidth={RIBBON_H} strokeLinecap="butt" fill="none" />
    </svg>
  )
}

/** The same steps for a narrow screen: one card each, a numbered disc in the status colour, the end pill last. */
function StackedSteps({ steps, nextKey, selectedKey, onSelect, finish }: {
  steps: readonly JourneyStep[]
  nextKey: string | null
  selectedKey: string | null
  onSelect: (step: JourneyStep) => void
  finish: (pointsLeft: boolean, height: number) => ReactNode
}) {
  return (
    <ol aria-label="Steps" className="space-y-2">
      {steps.map((step, index) => {
        const isNext = step.key === nextKey
        const visual = visualOf(step.status, isNext)
        const Icon = VISUAL_META[visual].icon
        const selected = selectedKey === step.key

        return (
          <li key={step.key} data-step={step.key} data-status={step.status} data-visual={visual}>
            <button
              type="button"
              id={rowId(step.key)}
              aria-haspopup="dialog"
              aria-current={isNext ? 'step' : undefined}
              data-selected={selected}
              onClick={() => onSelect(step)}
              className={cn(
                'flex min-h-12 w-full touch-manipulation items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted',
              )}
            >
              <span data-visual={visual} style={fillStyle(visual, false)} className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium break-words text-foreground">{step.title}</span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  {statusText(step)}
                </span>
              </span>
            </button>
          </li>
        )
      })}
      <li className="pt-1">{finish(false, RIBBON_H)}</li>
    </ol>
  )
}

export function JourneyRibbon({ steps, nextKey, selectedKey, onSelect, finish }: {
  steps: readonly JourneyStep[]
  /** The first step still to do, drawn as "Next". */
  nextKey: string | null
  /** The step whose drawer is open. */
  selectedKey: string | null
  onSelect: (step: JourneyStep) => void
  /** The end pill, drawn after the last step. It is told which way the lane runs and how thick the band is. */
  finish: (pointsLeft: boolean, height: number) => ReactNode
}) {
  const columns = useColumns()

  if (steps.length === 0) return null
  if (columns === 1) return <StackedSteps steps={steps} nextKey={nextKey} selectedKey={selectedKey} onSelect={onSelect} finish={finish} />

  // The end pill is one more cell, so it lands at the end of the last row and the last chevron points straight into it.
  const cells: Cell[] = [...steps, FINISH]

  // A middle row loses width to a turn on BOTH sides, so it holds one segment fewer than the first and the last: with 8 steps at 3 columns the rows are 3, 2, 3 (the pill is the
  // ninth cell). Capacity is carried with the cells so a short last row still divides into the same slots and its segments stay the width of a segment.
  const rows: { cells: Cell[]; capacity: number }[] = []
  for (let index = 0; index < cells.length;) {
    const isFirstRow = rows.length === 0
    const remaining = cells.length - index
    const capacity = isFirstRow || remaining <= columns ? columns : Math.max(1, columns - 1)

    rows.push({ cells: cells.slice(index, index + capacity), capacity })
    index += capacity
  }

  return (
    <div role="group" aria-label="Steps" className="relative">
      {rows.map((row, rowIndex) => {
        const reversed = rowIndex % 2 === 1
        const isLastRow = rowIndex === rows.length - 1
        const slotBasis = `calc((100% + ${(row.capacity - 1) * NOTCH}px) / ${row.capacity})`
        // A row that is not full, or that holds the pill (which takes a slot but only its own compact width), must not grow, or the spare width lands in the segments.
        const fixedWidth = row.cells.length < row.capacity || row.cells.includes(FINISH)
        // A row clears space on BOTH sides a turn attaches to: the one it arrives from and the one it leaves by. Turns alternate sides.
        const leavesRight = !reversed && !isLastRow
        const leavesLeft = reversed && !isLastRow
        const arrivesRight = reversed && rowIndex > 0
        const arrivesLeft = !reversed && rowIndex > 0

        return (
          <div
            key={rowIndex}
            className="relative"
            style={{
              height: ROW_H,
              paddingRight: leavesRight || arrivesRight ? TURN_W : 0,
              paddingLeft: leavesLeft || arrivesLeft ? TURN_W : 0,
              // A turn overhangs into the row beneath it, so earlier rows paint on top.
              zIndex: rows.length - rowIndex,
            }}
          >
            <div className={cn('flex h-full', reversed && 'flex-row-reverse')}>
              {row.cells.map((cell, cellIndex) => {
                const first = cellIndex === 0
                const last = cellIndex === row.cells.length - 1

                if (cell === FINISH) {
                  return (
                    <div key={FINISH} className="flex flex-none items-center" style={{ marginLeft: reversed ? 0 : 10, marginRight: reversed ? 10 : 0 }}>
                      {finish(reversed, RIBBON_H)}
                    </div>
                  )
                }

                return (
                  <div
                    key={cell.key}
                    className="flex min-w-0"
                    style={{
                      flexGrow: fixedWidth ? 0 : 1,
                      flexShrink: 1,
                      flexBasis: fixedWidth ? slotBasis : 0,
                      // Cells after the first are pulled back so the previous chevron's point fills their notch.
                      ...(first ? undefined : reversed ? { marginRight: -NOTCH } : { marginLeft: -NOTCH }),
                    }}
                  >
                    <Segment
                      step={cell}
                      number={steps.indexOf(cell) + 1}
                      isNext={cell.key === nextKey}
                      pointsLeft={reversed}
                      head={first && rowIndex > 0}
                      tail={(last && !isLastRow) || row.cells[cellIndex + 1] === FINISH}
                      selected={selectedKey === cell.key}
                      onSelect={onSelect}
                    />
                  </div>
                )
              })}
            </div>

            {!isLastRow ? <Turn side={reversed ? 'left' : 'right'} /> : null}
          </div>
        )
      })}
    </div>
  )
}
