/** Dates, money and sizes the way a customer reads them. */

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })

/** A yes/no that may arrive as true, 1, "1" or a count. */
export function flag(value: unknown): boolean {
  return Number(value) > 0
}

/**
 * "2027-01-14" is three numbers, not a moment in time: `new Date("2027-01-14")` would read it as midnight UTC
 * and show the day before west of Greenwich. A value with a time ("2027-01-14 15:20:00") is a moment.
 */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
  const moment = new Date(value.replace(' ', 'T'))
  return Number.isNaN(moment.getTime()) ? null : moment
}

/** Non-breaking spaces, so a phone never splits "10 Jan 2027" across two lines. */
const together = (text: string) => text.replace(/ /g, '\u00a0')

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value)
  return date ? together(DAY.format(date)) : ''
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseDate(value)
  return date ? `${together(DAY.format(date))}, ${together(TIME.format(date))}` : ''
}

/** Whole days from one date to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const a = parseDate(from)
  const b = parseDate(to)
  if (!a || !b) return 0
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((day(b) - day(a)) / 86_400_000)
}

function localToday(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** "by 3 Jan 2027", "due today" or "was due 3 Jan 2027". */
export function dueText(dueDate: string | null | undefined, now = new Date()): { text: string; overdue: boolean } | null {
  if (!dueDate || !parseDate(dueDate)) return null
  const left = daysBetween(localToday(now), dueDate.slice(0, 10))
  if (left < 0) return { text: `was due ${formatDate(dueDate)}`, overdue: true }
  if (left === 0) return { text: 'due today', overdue: false }
  return { text: `by ${formatDate(dueDate)}`, overdue: false }
}

export function isPast(date: string, now = new Date()): boolean {
  return daysBetween(localToday(now), date.slice(0, 10)) < 0
}

/** Currency is free text on quotes and invoices: a three-letter code is formatted, anything else is written before the number. */
export function formatMoney(amount: number | string | null | undefined, currency: string | null | undefined): string {
  const value = Number(amount) || 0
  const code = (currency ?? '').trim()
  if (/^[A-Za-z]{3}$/.test(code)) {
    const upper = code.toUpperCase()
    try {
      return new Intl.NumberFormat(upper === 'INR' ? 'en-IN' : 'en-GB', { style: 'currency', currency: upper }).format(value)
    } catch {
      // Not a currency Intl knows: written out below.
    }
  }
  const number = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  return code ? together(`${code} ${number}`) : number
}

export function formatFileSize(bytes: number | string | null | undefined): string {
  const size = Number(bytes) || 0
  if (size < 1024) return together(`${size} bytes`)
  if (size < 1024 * 1024) return together(`${Math.round(size / 1024)} KB`)
  return together(`${(size / (1024 * 1024)).toFixed(1)} MB`)
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
