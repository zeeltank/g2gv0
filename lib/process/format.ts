/**
 * Dates, as a person reads them. Everything goes through `Intl`, never a hand-written format, and every function takes `now` so a test never depends on the clock.
 */

/**
 * A time the server sent. The server writes its timestamps in UTC without saying so ("2026-12-19 12:00:00": the application's own zone is UTC), so a time with no offset is read
 * as UTC and shown in the viewer's zone; a bare day ("2026-12-19") is that day wherever the viewer is, never the evening before.
 */
export function parseServerTime(value: string | null | undefined): Date | null {
  if (!value) return null
  const text = value.trim()
  let date: Date

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number)
    date = new Date(year, month - 1, day)
  } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    date = new Date(`${text.replace(' ', 'T')}Z`)
  } else {
    date = new Date(text)
  }

  return Number.isNaN(date.getTime()) ? null : date
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const DAY_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })

/** `19 Dec` this year, `19 Dec 2027` any other year. */
export function formatDay(value: string | null | undefined, now: Date = new Date()): string {
  const date = parseServerTime(value)
  if (!date) return ''

  return date.getFullYear() === now.getFullYear() ? DAY.format(date) : DAY_YEAR.format(date)
}

/** `19 Dec, 3:30 pm`. */
export function formatDateTime(value: string | null | undefined, now: Date = new Date()): string {
  const date = parseServerTime(value)
  if (!date) return ''

  // Some ICU versions put a narrow no-break space before am/pm and some write it in capitals; a person reads "3:30 pm" either way, so it is made one thing here.
  const time = TIME.format(date).replace(/[  ]/g, ' ').replace(/\b(AM|PM)\b/, (marker) => marker.toLowerCase())

  return `${formatDay(value, now)}, ${time}`
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Whole days from `now` to `date`, counted on the calendar (today is 0, yesterday is -1). */
export function daysFromNow(date: Date, now: Date): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000)
}

export interface DueState {
  text: string
  overdue: boolean
}

/** "Due 19 Dec", "Due today", "Overdue by 2 days": a due date as a sentence, and whether it is late. */
export function dueState(value: string | null | undefined, now: Date = new Date()): DueState | null {
  const date = parseServerTime(value)
  if (!date) return null
  const days = daysFromNow(date, now)
  if (days === 0) return { text: 'Due today', overdue: false }
  if (days === 1) return { text: 'Due tomorrow', overdue: false }
  if (days > 1) return { text: `Due ${formatDay(value, now)}`, overdue: false }

  return { text: `Overdue by ${-days} ${-days === 1 ? 'day' : 'days'}`, overdue: true }
}

/** When something was last touched: `Today`, `Yesterday`, `3 days ago`, then the date. */
export function updatedWords(value: string | null | undefined, now: Date = new Date()): string {
  const date = parseServerTime(value)
  if (!date) return ''
  const days = daysFromNow(date, now)
  if (days === 0) return 'Today'
  if (days === -1) return 'Yesterday'
  if (days < 0 && days > -7) return `${-days} days ago`

  return formatDay(value, now)
}
