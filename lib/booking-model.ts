/**
 * The words and the small decisions of the public "Book a call" page, as plain functions so they can be tested without a screen (lib/booking-model.test.ts).
 *
 * Everything here reads the dates AS WRITTEN by the server (`2027-01-04`, `2027-01-04T10:15:00+05:30`), never through the visitor's own time zone: the call is at 10:15 in the
 * ORGANISATION's time, whatever the clock on the visitor's phone says. So no `new Date(...)` of a server string, no `toLocale...`, no `Intl`.
 */

import type { BookingDay, BookingSlot } from '@/lib/booking-api'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function dateParts(date: string): { year: number; month: number; day: number } | null {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!found) return null

  const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3])]
  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  return { year, month, day }
}

/** `Monday`: the server's own word, or worked out from the date when it sent none. */
export function weekdayOf(day: Pick<BookingDay, 'date' | 'weekday'>): string {
  if (day.weekday.trim() !== '') return day.weekday.trim()

  const parts = dateParts(day.date)
  return parts ? WEEKDAYS[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()] : ''
}

/** `4 Jan` */
export function shortDate(date: string): string {
  const parts = dateParts(date)
  return parts ? `${parts.day} ${MONTHS[parts.month - 1]}` : date
}

/** `4 January` is too long for a chip; this is for a sentence: `Monday 4 Jan`. */
export function dayWords(day: Pick<BookingDay, 'date' | 'weekday'>): string {
  return `${weekdayOf(day)} ${shortDate(day.date)}`.trim()
}

export function timesWord(count: number): string {
  return `${count} ${count === 1 ? 'time' : 'times'}`
}

export interface DayChip {
  /** `Mon` */
  weekday: string
  /** `4 Jan` */
  date: string
  /** `6 times` */
  count: string
  /** What a screen reader says: `Monday 4 Jan, 6 free times` */
  spoken: string
}

export function dayChip(day: BookingDay): DayChip {
  const weekday = weekdayOf(day)
  const free = day.slots.length

  return {
    weekday: weekday.slice(0, 3),
    date: shortDate(day.date),
    count: timesWord(free),
    spoken: `${weekday} ${shortDate(day.date)}, ${free} free ${free === 1 ? 'time' : 'times'}`,
  }
}

/** `Tuesday 5 Jan, 10:15`: the chosen time, as it is named on the button and in the announcement. */
export function chosenLabel(day: BookingDay, slot: BookingSlot): string {
  return `${dayWords(day)}, ${slot.label}`
}

export function bookButtonLabel(day: BookingDay, slot: BookingSlot): string {
  return `Book ${chosenLabel(day, slot)}`
}

export type SlotPart = 'morning' | 'afternoon' | 'evening'

export interface SlotGroup {
  part: SlotPart
  title: string
  slots: BookingSlot[]
}

const PART_TITLES: Record<SlotPart, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' }

/** The hour of a slot, as written in the start itself (`2027-01-04T10:15:00+05:30` -> 10). */
export function slotHour(slot: BookingSlot): number {
  const hour = Number.parseInt(slot.start.slice(11, 13), 10)
  return Number.isFinite(hour) ? hour : 0
}

export function partOf(slot: BookingSlot): SlotPart {
  const hour = slotHour(slot)
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
}

/**
 * The times of a day, in the order the server gave them, in the parts of the day that have any. A day with few times is not split: three headings over six buttons would only be noise.
 */
export function groupSlots(slots: BookingSlot[]): SlotGroup[] {
  const groups: SlotGroup[] = []

  for (const slot of slots) {
    const part = partOf(slot)
    const last = groups[groups.length - 1]
    if (last && last.part === part) last.slots.push(slot)
    else groups.push({ part, title: PART_TITLES[part], slots: [slot] })
  }

  return groups.length > 1 && slots.length > 12 ? groups : [{ part: groups[0]?.part ?? 'morning', title: '', slots }]
}

/** The day to show after the days are (re)loaded: the one the person was on when it is still offered, else the first one. */
export function settleDate(days: BookingDay[], previous: string | null): string | null {
  if (days.length === 0) return null
  return previous && days.some((day) => day.date === previous) ? previous : days[0].date
}

export function findDay(days: BookingDay[], date: string | null): BookingDay | null {
  return (date && days.find((day) => day.date === date)) || null
}

export function findSlot(day: BookingDay | null, start: string | null): BookingSlot | null {
  return (day && start && day.slots.find((slot) => slot.start === start)) || null
}

/** The big line of the page. The person's first name only when we have one. */
export function headingFor(firstName: string | null, minutes: number): string {
  const call = `a ${minutes}-minute call`
  return firstName ? `Hi ${firstName}, pick a time for ${call}` : `Pick a time for ${call}`
}

/**
 * The organisation's initials, for the tile that stands in when it has no logo or its logo does not load: the first letter of its first two words ("Scholar Clone Pvt. Ltd." -> "SC"),
 * or the first letter of a one-word name. An empty name has no initials (nothing is made up).
 */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word))
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('')
}
