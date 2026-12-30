/**
 * The content calendar's rules, with no React and no FullCalendar runtime in them: which days are on screen, what a click on an empty day means, which posts may be dragged and where
 * they may land, and how a post becomes a calendar event. Everything that needs "now" takes it as an argument, so every rule can be tested at a fixed moment.
 */
import { addDays, addMonths, endOfDay, format, getDate, isSameDay, isSameMonth, isSameYear, setHours, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import type { EventInput } from '@fullcalendar/core'
import { STATUS_META, formatWhen, platformLabel } from '@/components/domain/crm/social/social-platform'
import type { SocialCalendarItem, SocialMediaKind, SocialPlatform, SocialPost, SocialStatus, SocialViewer } from '@/services/social'
import { platformsInScope, type WorkspaceFilters } from './workspace-filters'
import { postHeadline, postUnderHeadline } from './workspace-youtube'

export type CalendarView = 'month' | 'week'
export type PostAtKind = 'scheduled' | 'planned' | 'published'

/** How a chip looks: one word per look. `planned` is the dashed outline (wanted, not decided); every other word is a filled tint. */
export type ChipAppearance = 'planned' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'needs_check' | 'removed'

export const WEEK_STARTS_ON = 1 as const
/** The hour a post starts at when a whole day is clicked in the month. */
export const DEFAULT_CLICK_HOUR = 9
/** A post must be at least this far ahead when a click has to pick a later time than the default. */
const MIN_LEAD_MINUTES = 30

// ── what is on screen ─────────────────────────────────────────────────────────

/** The month view always shows six weeks (as FullCalendar's `fixedWeekCount` draws them); the week view shows seven days. `to` is the last instant of the last day. */
export function visibleRange(view: CalendarView, anchor: Date): { from: Date; to: Date } {
  if (view === 'week') {
    const from = startOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON })
    return { from, to: endOfDay(addDays(from, 6)) }
  }
  const from = startOfWeek(startOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON })
  return { from, to: endOfDay(addDays(from, 6 * 7 - 1)) }
}

/** "January 2027" for a month, "11 - 17 Jan 2027" for a week. */
export function periodLabel(view: CalendarView, anchor: Date): string {
  if (view === 'month') return format(anchor, 'MMMM yyyy')
  const { from } = visibleRange('week', anchor)
  const last = addDays(from, 6)
  if (isSameMonth(from, last)) return `${format(from, 'd')} - ${format(last, 'd MMM yyyy')}`
  if (isSameYear(from, last)) return `${format(from, 'd MMM')} - ${format(last, 'd MMM yyyy')}`
  return `${format(from, 'd MMM yyyy')} - ${format(last, 'd MMM yyyy')}`
}

/** One step back or forward by whatever the view shows: a month or a week. */
export function stepAnchor(view: CalendarView, anchor: Date, direction: -1 | 1): Date {
  return view === 'month' ? addMonths(anchor, direction) : addDays(anchor, 7 * direction)
}

/** The 42 days of the month grid, Monday first (the phone calendar draws these itself). */
export function monthGrid(anchor: Date): Date[] {
  const { from } = visibleRange('month', anchor)
  return Array.from({ length: 42 }, (_, index) => addDays(from, index))
}

/** Where the week grid opens: 8 am, or an hour before the earliest post of the week when that is earlier, so that no post starts hidden above the fold of an apparently empty grid. */
export function weekScrollTime(items: readonly Pick<SocialCalendarItem, 'at'>[]): string {
  let start = 8 * 60
  for (const item of items) {
    const at = new Date(item.at)
    if (!Number.isNaN(at.getTime())) start = Math.min(start, at.getHours() * 60 + at.getMinutes() - 60)
  }
  const minutes = Math.max(0, start)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`
}

export function isPastDay(day: Date, now: Date): boolean {
  return endOfDay(day).getTime() < now.getTime()
}

// ── what a click on an empty place means ──────────────────────────────────────

function roundUpToQuarter(date: Date): Date {
  const next = new Date(date)
  next.setSeconds(0, 0)
  const remainder = next.getMinutes() % 15
  if (remainder !== 0) next.setMinutes(next.getMinutes() + (15 - remainder))
  return next
}

/**
 * The time a new post gets when a whole day is clicked: 9 am that day. Today after 9 am gets the next quarter hour at least half an hour ahead; a day that is over gets nothing
 * (the past is not clickable), and neither does a "today" so late that the time would fall on tomorrow.
 */
export function clickTimeForDay(day: Date, now: Date): Date | null {
  // A day that is over falls through both returns below: 9 am is behind us, and "half an hour from now" is not on that day.
  const nine = setHours(startOfDay(day), DEFAULT_CLICK_HOUR)
  if (nine.getTime() > now.getTime()) return nine
  const later = roundUpToQuarter(new Date(now.getTime() + MIN_LEAD_MINUTES * 60 * 1000))
  return isSameDay(later, day) ? later : null
}

/** A week-view time slot: clickable only when it starts after now. */
export function clickTimeForSlot(slot: Date, now: Date): Date | null {
  return slot.getTime() > now.getTime() ? slot : null
}

// ── moving a post ─────────────────────────────────────────────────────────────

export interface DragRule {
  allowed: boolean
  /** Which call moves it: `plan` moves the date the author wants, `schedule` moves a scheduled post's binding time. */
  via: 'plan' | 'schedule' | null
  /** Why it cannot be moved, in a sentence that is also the chip's tooltip. */
  reason: string | null
}

const NOT_MOVABLE: Partial<Record<SocialStatus, string>> = {
  publishing: 'It is being published right now, so it cannot be moved.',
  published: 'It is already live, so it cannot be moved.',
  failed: 'It did not publish. Open it to try again.',
  needs_check: 'The network did not say whether it posted. Open it and check the account first.',
  removed: 'It was deleted from its accounts, so it cannot be moved.',
}

export function dragRule(post: Pick<SocialPost, 'status' | 'locked'>, viewer: Pick<SocialViewer, 'canDecide'>): DragRule {
  const reason = NOT_MOVABLE[post.status]
  if (reason) return { allowed: false, via: null, reason }
  if (post.locked) return { allowed: false, via: null, reason: 'It has reached an account, so it can no longer be moved.' }
  if (post.status === 'scheduled') {
    return viewer.canDecide ? { allowed: true, via: 'schedule', reason: null } : { allowed: false, via: null, reason: 'Only an administrator can move a scheduled post.' }
  }
  return { allowed: true, via: 'plan', reason: null }
}

export type MoveCheck = { ok: true } | { ok: false; message: string }

/** A post is never put in the past; the screen says so before it asks the server. */
export function checkMove(start: Date | null, now: Date): MoveCheck {
  if (!start || Number.isNaN(start.getTime())) return { ok: false, message: 'Pick a time in the future.' }
  return start.getTime() > now.getTime() ? { ok: true } : { ok: false, message: 'Pick a time in the future.' }
}

// ── words about time ──────────────────────────────────────────────────────────

/** "Scheduled for", "Published", "Planned for"... the lead-in of a time, by what the post is. */
export function timeLead(status: SocialStatus, kind: PostAtKind | 'none'): string {
  if (kind === 'none') return 'No date yet'
  if (status === 'published') return 'Published'
  if (status === 'removed') return 'Was published'
  if (status === 'scheduled') return 'Scheduled for'
  if (status === 'publishing') return 'Due'
  if (status === 'failed' || status === 'needs_check') return 'Was due'
  return 'Planned for'
}

/** "Scheduled for Tue 12 Jan, 10:30 AM IST". Empty when the post has no time. */
export function timeSentence(status: SocialStatus, kind: PostAtKind | 'none', at: Date | string | null): string {
  if (!at || kind === 'none') return 'No date yet'
  return `${timeLead(status, kind)} ${formatWhen(at, { zone: true })}`
}

/** "9:30am", and "10am" on the hour: the short time on a chip, where every character counts. */
export function chipTime(at: Date): string {
  return format(at, at.getMinutes() === 0 ? 'haaa' : 'h:mmaaa')
}

// ── how a post looks on the calendar ──────────────────────────────────────────

export function chipAppearance(status: SocialStatus, kind: PostAtKind): ChipAppearance {
  if (status === 'removed') return 'removed'
  if (kind === 'planned') return 'planned'
  if (status === 'draft' || status === 'pending_approval' || status === 'approved') return 'planned'
  if (status === 'scheduled') return 'scheduled'
  if (status === 'publishing') return 'publishing'
  if (status === 'published') return 'published'
  return status === 'failed' ? 'failed' : 'needs_check'
}

/** What a chip carries, read back by the chip and the click handlers through `event.extendedProps`. */
export interface SocialEventProps {
  postId: number
  status: SocialStatus
  atKind: PostAtKind
  appearance: ChipAppearance
  /** The networks of the accounts that match the chosen scope, in the usual order. Empty = the post has no account yet. */
  platforms: SocialPlatform[]
  excerpt: string
  timeLabel: string
  media: { kind: SocialMediaKind; url: string } | null
  drag: DragRule
  moving: boolean
  /** The whole sentence for the chip's tooltip and its accessible name. */
  tooltip: string
}

function accountsLine(item: Pick<SocialPost, 'targets'>): string {
  const names = item.targets.map((target) => `${platformLabel(target.platform)}${target.account_name ? ` ${target.account_name}` : ''}`)
  return names.length > 0 ? names.join(', ') : 'No account chosen yet'
}

export function chipTooltip(item: SocialCalendarItem, at: Date, drag: DragRule): string {
  const lines = [`${STATUS_META[item.status]?.label ?? item.status}. ${timeSentence(item.status, item.at_kind, at)}`, accountsLine(item), postHeadline(item, 140), postUnderHeadline(item, 120)]
  lines.push(drag.allowed ? 'Drag it to another time to move it.' : (drag.reason ?? ''))
  return lines.filter(Boolean).join('\n')
}

/** The tooltip as one sentence run for a screen reader: lines joined with full stops, without doubling a stop that is already there. */
export function chipAriaLabel(tooltip: string): string {
  return tooltip.split('\n').map((line) => line.trim().replace(/[.\s]+$/, '')).filter(Boolean).join('. ') + '.'
}

export interface EventContext {
  viewer: Pick<SocialViewer, 'canDecide'>
  filters: Pick<WorkspaceFilters, 'platforms' | 'connectorIds'>
  /** The post whose move is being saved, so its chip shows it and cannot be picked up again. */
  movingId: number | null
}

/** One calendar item as a FullCalendar event. A post with an unreadable time is left off. */
export function toCalendarEvent(item: SocialCalendarItem, context: EventContext): EventInput | null {
  const at = new Date(item.at)
  if (Number.isNaN(at.getTime())) return null
  const drag = dragRule(item, context.viewer)
  const moving = context.movingId === item.id
  const appearance = chipAppearance(item.status, item.at_kind)
  const draggable = drag.allowed && !moving
  const props: SocialEventProps = {
    postId: item.id,
    status: item.status,
    atKind: item.at_kind,
    appearance,
    platforms: platformsInScope(item.targets, context.filters),
    excerpt: postHeadline(item, 160),
    timeLabel: chipTime(at),
    media: item.media ? { kind: item.media.kind, url: item.media.url } : item.image_url ? { kind: 'image', url: item.image_url } : null,
    drag,
    moving,
    tooltip: chipTooltip(item, at, drag),
  }
  return {
    id: String(item.id),
    title: props.excerpt,
    start: at,
    allDay: false,
    display: 'block',
    editable: draggable,
    startEditable: draggable,
    durationEditable: false,
    classNames: ['g2g-social-event', `g2g-social-event--${appearance}`, draggable ? 'g2g-social-event--movable' : 'g2g-social-event--fixed'],
    extendedProps: props,
  }
}

export function toCalendarEvents(items: readonly SocialCalendarItem[], context: EventContext): EventInput[] {
  return items.map((item) => toCalendarEvent(item, context)).filter((event): event is EventInput => event !== null)
}

// ── the phone calendar ────────────────────────────────────────────────────────

/** The posts that sit on one local day, earliest first. */
export function itemsOnDay(items: readonly SocialCalendarItem[], day: Date): SocialCalendarItem[] {
  return items
    .filter((item) => isSameDay(new Date(item.at), day))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || a.id - b.id)
}

/** Up to `max` dots for one day (one per post, by look), and how many posts did not get one. */
export function dotsForDay(items: readonly SocialCalendarItem[], day: Date, max = 3): { appearances: ChipAppearance[]; extra: number } {
  const day_ = itemsOnDay(items, day)
  return {
    appearances: day_.slice(0, max).map((item) => chipAppearance(item.status, item.at_kind)),
    extra: Math.max(0, day_.length - max),
  }
}

/** "12" for the day number in a compact cell. */
export function dayNumber(day: Date): number {
  return getDate(day)
}

/** The item as the server answered it, moved to a new time: used to show a drag at once and to put it back when the server says no. */
export function withMovedTime(item: SocialCalendarItem, at: Date, via: 'plan' | 'schedule'): SocialCalendarItem {
  const iso = at.toISOString()
  return { ...item, at: iso, ...(via === 'schedule' ? { scheduled_for: iso } : { planned_for: iso }) }
}
