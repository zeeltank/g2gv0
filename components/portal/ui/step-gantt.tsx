'use client'

import { Check, Flag } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { scrollLeftToCenter } from '@/components/domain/gantt/scroll-math'
import { MONDAY, formatShort, weekday } from '@/lib/gantt/dates'
import { PX_PER_DAY, SCALES, buildHeader, createTimeline, dayCenterX, dayToX, fitToRange, todayMarker, weekendBands, type GanttScale, type Timeline } from '@/lib/gantt/scale'
import { plural } from '@/lib/portal/format'
import { datesText, dayText, rowSentence, type Plan, type PlanMilestone, type PlanRow } from '@/lib/portal/timeline'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton } from './controls'
import { SURFACE, TextLink } from './page'
import { WaitingBadge } from './status'
import { STEP_STATE } from './step-state'

/**
 * THE CUSTOMER'S GANTT: the steps of one product on a timeline, drawn the way the team's own project Gantt is (a sticky left column, months over weeks or days, weekend bands, a Today line, one
 * neutral bar whose state is an outline and a word, never a colour alone). It only reads: no dragging, no editing, nothing internal (no names, no tasks). The numbers come from lib/portal/timeline.
 *
 * ONE SCROLL CONTAINER, sideways only: the page scrolls down as usual, the chart scrolls left and right natively (wheel, touch, keyboard), so nothing asks for a drag. Every bar is a real button with
 * the whole story in its name; the card under the chart shows the same story for the one being pointed at or pressed. The list of steps on the same page is the table of the same data.
 */

const LEFT_WIDE = 264
const LEFT_COMPACT = 132
/** A chart narrower than this has no Due column: the date goes under the step's name, in a taller row. */
const COMPACT_BELOW = 560
const ROW_HEIGHT = 52
const COMPACT_ROW_HEIGHT = 60
const HEADER_HEIGHT = 52
/** Before the chart is measured (and in a server render). */
const DEFAULT_WIDTH = 704
/** The room the words of a go-live or promised mark need beside it; without it the mark is drawn alone (the date is in the Due column and the card). */
const LABEL_ROOM = 112
const SCALE_WORD: Record<GanttScale, string> = { day: 'Days', week: 'Weeks', month: 'Months' }
/** Red text that still reads on a tinted row or a weekend band: plain red is under 4.5 to 1 there. */
const LATE_INK = 'text-[color-mix(in_oklab,var(--destructive)_80%,var(--foreground))]'

/** The days to draw and how wide a day is: the plan's own days stretched to the screen (never narrower than a readable day), or the scale that was chosen. */
function timelineFor(plan: Plan, visible: number, compact: boolean, choice: GanttScale | null): Timeline {
  const days = plan.last - plan.first + 1
  const pxPerDay = choice ? PX_PER_DAY[choice] : fitToRange(days, visible, { minPxPerDay: compact ? 14 : 8 }).pxPerDay
  // Weeks from 7 px a day (a week's "14 Dec" still fits), so a two month plan is not drawn as two months.
  const scale: GanttScale = choice ?? (pxPerDay >= 28 ? 'day' : pxPerDay >= 7 ? 'week' : 'month')
  // On a phone there is no Due column, so the go-live words get their room after the last day; the chart scrolls there anyway.
  const lastMark = compact && plan.milestones.length > 0 ? Math.max(...plan.milestones.map((mark) => mark.day)) + Math.ceil(LABEL_ROOM / pxPerDay) : plan.last
  // A chart narrower than its place gets more days after the plan, not a blank edge.
  const endDay = Math.max(plan.last, lastMark, plan.first + Math.floor(visible / pxPerDay) - 1)
  return createTimeline({ scale, startDay: plan.first, endDay, pxPerDay })
}

const smooth = (): ScrollBehavior => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

function barPaint(row: Pick<PlanRow, 'state' | 'lateDays'>): string {
  if (row.lateDays > 0) return 'border-2 border-destructive bg-card'
  switch (row.state) {
    case 'done':
      return 'border border-muted-foreground/80 bg-muted'
    case 'in_progress':
      return 'border border-primary bg-primary/15'
    case 'on_hold':
      return 'border border-dashed border-muted-foreground bg-muted-foreground/15'
    default:
      return 'border border-muted-foreground/80 bg-muted-foreground/15'
  }
}

function diamondPaint(row: PlanRow): string {
  if (row.lateDays > 0) return 'bg-destructive'
  switch (row.state) {
    case 'done':
      return 'border-2 border-muted-foreground bg-card'
    case 'in_progress':
      return 'bg-primary'
    case 'on_hold':
      return 'border-2 border-dashed border-muted-foreground bg-card'
    default:
      return 'bg-muted-foreground'
  }
}

interface MarkProps {
  row: PlanRow
  timeline: Timeline
  pinned: boolean
  onShow: (id: string | null) => void
  onPin: (id: string) => void
}

/** A bar (start and due) or a diamond (one date), as one button the full height of the row. */
function Mark({ row, timeline, pinned, onShow, onPin }: MarkProps) {
  if (row.end === null) return null
  const late = row.lateDays > 0 ? `Late ${row.lateDays}d` : null
  const bar = row.start !== null
  const x = bar ? dayToX(timeline, row.start!) : dayCenterX(timeline, row.end) - 6
  const width = bar ? Math.max((row.end - row.start! + 1) * timeline.pxPerDay, 8) : 12
  const hit = Math.max(width, 32)
  const offset = (hit - width) / 2

  return (
    <button
      type="button"
      data-step-mark={bar ? 'bar' : 'date'}
      aria-label={rowSentence(row)}
      aria-pressed={pinned}
      className="group/mark absolute inset-y-0 cursor-pointer outline-none"
      style={{ left: x - offset, width: hit }}
      onClick={() => onPin(row.id)}
      onFocus={() => onShow(row.id)}
      onBlur={() => onShow(null)}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onShow(row.id)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onShow(null)}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-1/2 -translate-y-1/2 ring-offset-card group-focus-visible/mark:ring-2 group-focus-visible/mark:ring-ring group-focus-visible/mark:ring-offset-2 group-aria-pressed/mark:ring-2 group-aria-pressed/mark:ring-primary',
          bar ? cn('h-5 rounded-[5px]', barPaint(row)) : cn('size-3 rotate-45 rounded-[2px]', diamondPaint(row)),
        )}
        style={{ left: offset, width: bar ? width : undefined }}
      >
        {bar && row.state === 'done' && width >= 28 && <Check className="absolute left-1 top-1/2 size-3 -translate-y-1/2 text-foreground" strokeWidth={2.5} />}
        {bar && late && width >= 60 && <span className={cn('absolute left-2 top-1/2 -translate-y-1/2 whitespace-nowrap text-xs font-semibold', LATE_INK)}>{late}</span>}
      </span>
      {(late ? !(bar && width >= 60) : !bar) && (
        <span aria-hidden="true" className={cn('absolute top-1/2 z-[6] -translate-y-1/2 whitespace-nowrap rounded-sm bg-card px-0.5 text-xs', late ? cn('font-semibold', LATE_INK) : 'text-muted-foreground')} style={{ left: offset + width + 8 }}>
          {late ?? formatShort(row.end)}
        </span>
      )}
    </button>
  )
}

function Row({ row, left, compact, timeline, pinned, active, onShow, onPin }: MarkProps & { left: number; compact: boolean; active: boolean }) {
  const { icon: Icon, ink } = STEP_STATE[row.state]
  const due = row.end === null ? 'No date' : formatShort(row.end)
  const dueInk = row.lateDays > 0 ? cn('font-semibold', LATE_INK) : 'text-muted-foreground'
  return (
    <li className="relative flex border-b border-border/60 last:border-b-0" style={{ height: compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT }}>
      <div
        className={cn('sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-border/60 bg-card px-3', active && 'bg-[color-mix(in_oklab,var(--primary)_8%,var(--card))]')}
        style={{ width: left }}
      >
        {!compact && <Icon aria-hidden="true" className={cn('size-4 shrink-0', ink)} />}
        <p className="min-w-0 flex-1 text-sm leading-tight [overflow-wrap:anywhere]">
          <span className={cn('font-medium', compact || row.needsYou ? 'line-clamp-1' : 'line-clamp-2')} title={row.title}>
            {row.title}
          </span>
          {compact && <span className={cn('block text-xs tabular-nums', dueInk)}>{due}</span>}
          {row.needsYou && <span className="block text-xs font-semibold text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]">Needs you</span>}
        </p>
        {!compact && <span className={cn('shrink-0 text-right font-mono text-xs tabular-nums', dueInk)}>{due}</span>}
      </div>
      <div className="relative shrink-0" style={{ width: timeline.width }}>
        {row.mark === 'none' ? (
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">No date yet</span>
        ) : (
          <Mark row={row} timeline={timeline} pinned={pinned} onShow={onShow} onPin={onPin} />
        )}
      </div>
    </li>
  )
}

/** The go-live date on its own line, with the promised date beside it when the two differ. */
function GoLiveRow({ milestones, left, compact, timeline }: { milestones: PlanMilestone[]; left: number; compact: boolean; timeline: Timeline }) {
  const main = milestones[0]
  const latest = Math.max(...milestones.map((mark) => mark.day))
  return (
    <li className="relative flex border-t border-border" style={{ height: compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT }}>
      <div className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-border/60 bg-card px-3" style={{ width: left }}>
        {!compact && <Flag aria-hidden="true" className="size-4 shrink-0 text-primary" />}
        <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">
          {main.label}
          {compact && <span className="block text-xs font-normal tabular-nums text-muted-foreground">{formatShort(main.day)}</span>}
        </span>
        {!compact && <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatShort(main.day)}</span>}
      </div>
      <div className="relative shrink-0" style={{ width: timeline.width }}>
        <span className="sr-only">{milestones.map((mark) => `${mark.label} ${dayText(mark.day)}`).join(', ')}</span>
        {milestones.map((mark) => {
          const x = dayCenterX(timeline, mark.day)
          // Two dates never write over each other: the earlier one says its words to the left of its mark.
          const before = milestones.length > 1 && mark.day < latest
          const fits = (before ? x : timeline.width - x) >= LABEL_ROOM
          return (
            <span key={mark.kind} aria-hidden="true">
              {mark.kind === 'go-live' ? (
                <Flag className="absolute top-1/2 size-4 -translate-y-1/2 fill-primary/20 text-primary" style={{ left: x - 4 }} />
              ) : (
                <span className="absolute top-1/2 size-2.5 -translate-y-1/2 rotate-45 rounded-[2px] border-2 border-muted-foreground bg-card" style={{ left: x - 5 }} />
              )}
              {fits && (
                <span
                  className={cn('absolute top-1/2 z-[6] -translate-y-1/2 whitespace-nowrap rounded-sm bg-card px-0.5 text-xs', mark.kind === 'go-live' ? 'font-semibold' : 'text-muted-foreground')}
                  style={before ? { right: timeline.width - x + 12 } : { left: x + 16 }}
                >
                  {mark.label} {formatShort(mark.day)}
                </span>
              )}
            </span>
          )
        })}
      </div>
    </li>
  )
}

function Header({ timeline, plan, left, compact }: { timeline: Timeline; plan: Plan; left: number; compact: boolean }) {
  const header = buildHeader(timeline, { today: plan.today })
  const today = todayMarker(timeline, plan.today)
  return (
    <div aria-hidden="true" className="flex border-b border-border bg-muted text-xs text-muted-foreground" style={{ height: HEADER_HEIGHT }}>
      <div className="sticky left-0 z-20 flex shrink-0 items-end justify-between gap-2 border-r border-border/60 bg-muted px-3 pb-2 font-medium" style={{ width: left }}>
        <span className={cn(!compact && 'pl-6')}>Step</span>
        {!compact && <span>Due</span>}
      </div>
      <div className="relative shrink-0" style={{ width: timeline.width }}>
        {header.top.map((cell) => (
          <span key={cell.key} className="absolute top-0 overflow-clip border-l border-border leading-6 text-foreground/80" style={{ left: cell.x, width: cell.width, height: HEADER_HEIGHT / 2 }}>
            <span className="sticky inline-block whitespace-nowrap pl-2 font-medium" style={{ left }}>
              {cell.label}
            </span>
          </span>
        ))}
        {header.bottom.map((cell) => (
          <span
            key={cell.key}
            className={cn('absolute bottom-0 flex items-center overflow-clip font-mono text-[11px] tabular-nums', timeline.scale === 'day' ? 'justify-center' : 'border-l border-border pl-1.5')}
            style={{ left: cell.x, width: cell.width, height: HEADER_HEIGHT / 2 }}
          >
            {cell.today && timeline.scale === 'day' ? <span className="inline-grid h-[18px] min-w-[22px] place-items-center rounded-full bg-primary px-1 font-medium text-primary-foreground">{cell.label}</span> : cell.label}
          </span>
        ))}
        {today && timeline.scale !== 'day' && (
          <span className="absolute top-0.5 z-10 -ml-6 w-12 rounded-full bg-primary text-center text-[11px] font-medium leading-5 text-primary-foreground" style={{ left: today.centerX }}>
            Today
          </span>
        )}
      </div>
    </div>
  )
}

function Entry({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className="flex h-4 min-w-5 items-center justify-center">
        {children}
      </span>
      {label}
    </li>
  )
}

/** Only the marks that are on this chart, each with its word. */
function Legend({ plan, hasToday }: { plan: Plan; hasToday: boolean }) {
  const states = new Set(plan.rows.filter((row) => row.lateDays === 0).map((row) => row.state))
  const swatch = (state: PlanRow['state'], lateDays = 0) => <i className={cn('block h-2.5 w-5 rounded-[3px]', barPaint({ state, lateDays }))} />
  return (
    <ul aria-label="What the marks mean" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {(['done', 'in_progress', 'on_hold', 'upcoming'] as const).filter((state) => states.has(state)).map((state) => (
        <Entry key={state} label={STEP_STATE[state].label}>
          {swatch(state)}
        </Entry>
      ))}
      {plan.rows.some((row) => row.lateDays > 0) && <Entry label="Late">{swatch('upcoming', 1)}</Entry>}
      {plan.rows.some((row) => row.mark === 'date') && (
        <Entry label="One date">
          <i className="block size-2.5 rotate-45 rounded-[2px] bg-muted-foreground" />
        </Entry>
      )}
      {plan.milestones.length > 0 && (
        <Entry label={plan.milestones[0].label}>
          <Flag className="size-4 text-primary" />
        </Entry>
      )}
      {plan.milestones.some((mark) => mark.kind === 'promised') && (
        <Entry label="Promised date">
          <i className="block size-2.5 rotate-45 rounded-[2px] border-2 border-muted-foreground bg-card" />
        </Entry>
      )}
      {hasToday && (
        <Entry label="Today">
          <i className="block h-3 w-0.5 bg-primary" />
        </Entry>
      )}
    </ul>
  )
}

export function StepGantt({ plan, askHref }: { plan: Plan; askHref?: (row: PlanRow) => string }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const [choice, setChoice] = useState<GanttScale | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || typeof ResizeObserver === 'undefined') return
    // The observer reports once when it starts watching, so this also measures the first time.
    const observer = new ResizeObserver(() => setWidth(element.clientWidth || DEFAULT_WIDTH))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const compact = width < COMPACT_BELOW
  const left = compact ? LEFT_COMPACT : LEFT_WIDE
  const timeline = useMemo(() => timelineFor(plan, width - left, compact, choice), [plan, width, left, compact, choice])
  const today = todayMarker(timeline, plan.today)
  const bands = timeline.pxPerDay >= 8 ? weekendBands(timeline) : []
  const lines = buildHeader(timeline).bottom.filter((cell) => cell.startDay > timeline.startDay && (timeline.scale !== 'day' || weekday(cell.startDay) === MONDAY))

  // Today in the middle when there is more chart than screen.
  useLayoutEffect(() => {
    const element = scroller.current
    if (element) element.scrollLeft = todayMarker(timeline, plan.today) ? scrollLeftToCenter(timeline, plan.today, element.clientWidth, left) : 0
  }, [timeline, plan.today, left])

  const goToToday = () => {
    const element = scroller.current
    element?.scrollTo?.({ left: scrollLeftToCenter(timeline, plan.today, element.clientWidth, left), behavior: smooth() })
  }
  const current = plan.rows.find((row) => row.state === 'in_progress') ?? plan.rows.find((row) => row.state !== 'done') ?? plan.rows[plan.rows.length - 1]
  const shown = plan.rows.find((row) => row.id === pointed) ?? plan.rows.find((row) => row.id === pinned) ?? current
  const pin = (id: string) => setPinned((now) => (now === id ? null : id))
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setPinned(null)
  }

  return (
    <div className="space-y-3" onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Scale" className="inline-flex rounded-xl border border-border bg-muted/50 p-1">
          {SCALES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={timeline.scale === option}
              onClick={() => setChoice(option)}
              className={cn('h-9 rounded-lg px-3 text-sm font-medium', timeline.scale === option ? 'bg-card text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground', FOCUS)}
            >
              {SCALE_WORD[option]}
            </button>
          ))}
        </div>
        {today && (
          <PortalButton type="button" variant="outline" className="h-9 rounded-lg px-4 text-sm" onClick={goToToday}>
            Today
          </PortalButton>
        )}
      </div>

      <div
        ref={scroller}
        role="region"
        aria-label={`Timeline from ${dayText(timeline.startDay)} to ${dayText(timeline.endDay)}`}
        tabIndex={0}
        data-step-gantt
        className={cn(SURFACE, 'overflow-x-auto overscroll-x-contain', FOCUS)}
      >
        <div className="relative" style={{ width: left + timeline.width }}>
          <Header timeline={timeline} plan={plan} left={left} compact={compact} />
          <div className="relative">
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0" style={{ left, width: timeline.width }}>
              {bands.map((band) => (
                <span key={band.startDay} className="absolute inset-y-0 bg-muted/70" style={{ left: band.x, width: band.width }} />
              ))}
              {lines.map((cell) => (
                <span key={cell.key} className="absolute inset-y-0 w-px bg-border/70" style={{ left: cell.x }} />
              ))}
            </div>
            <ul aria-label="Steps on the timeline">
              {plan.rows.map((row) => (
                <Row key={row.id} row={row} left={left} compact={compact} timeline={timeline} pinned={pinned === row.id} active={shown.id === row.id} onShow={setPointed} onPin={pin} />
              ))}
              {plan.milestones.length > 0 && <GoLiveRow milestones={plan.milestones} left={left} compact={compact} timeline={timeline} />}
            </ul>
            {today && <span aria-hidden="true" data-step-today className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 bg-primary" style={{ left: left + today.centerX - 1 }} />}
          </div>
        </div>
      </div>

      <Legend plan={plan} hasToday={today !== null} />

      <div className={cn(SURFACE, 'space-y-1.5 p-4')}>
        <p className="font-semibold [overflow-wrap:anywhere]">{shown.title}</p>
        <p className="text-sm text-muted-foreground">
          {STEP_STATE[shown.state].label}. {datesText(shown)}.
          {shown.state === 'done' && shown.doneOn !== null && shown.doneOn !== shown.end ? ` Done on ${dayText(shown.doneOn)}.` : ''}
          {shown.lateDays > 0 && <span className={cn('font-semibold', LATE_INK)}> {plural(shown.lateDays, 'day')} late.</span>}
        </p>
        {shown.note && <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{shown.note}</p>}
        {(shown.needsYou || askHref) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            {shown.needsYou && <WaitingBadge label="Needs you" />}
            {askHref && <TextLink href={askHref(shown)}>Ask about this step</TextLink>}
          </div>
        )}
      </div>
    </div>
  )
}
