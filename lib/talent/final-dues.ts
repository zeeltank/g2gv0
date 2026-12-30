/**
 * The DRAFT final dues of an exit case, as plain functions (exit closes the doors, contract section 5).
 *
 * Nothing here calls the network or draws anything, so every sentence can be pinned in a test. Everything is a translation of what the server sent: the amounts are written with the project's
 * money formatter (lib/money/format.ts), a line's amount is SIGNED (positive: the organisation owes the person, negative: the person owes, which reads "taken off"), a line that needs input has
 * no amount and says what is needed, the total is shown ONLY once nothing is open, and what is not included is always listed. Dates are written the way a person reads them ("31 Jul 2026").
 * A person is always "they" and "their". The card never offers to save, send, post or export anything.
 */

import { formatMoney } from '@/lib/money/format'
import { failureView, serverWords } from '@/lib/talent/exit-access'
import { formatDay } from '@/lib/talent/my-format'
import type { FinalDues, FinalDuesLine } from '@/services/talent/exit-access'

/** What the server calls the card, and what stands in when it sends no label: this is said first, and said plainly. */
export const DRAFT_LABEL = 'Draft, to be checked by HR'

/** Said to a person who may not read final dues (an auditor or an executive): the server answers 403. */
export const NO_PERMISSION_DUES = "You do not have permission to see a person's final dues."

/** Said on a line that has no amount yet. */
export const NEEDS_HR_INPUT = 'Needs HR input'

/** The heading of what the draft leaves out. */
export const NOT_INCLUDED_TITLE = 'Not included in this draft'

/** Said when the server sends no line at all. */
export const NO_LINES = 'There is nothing to work out for this exit yet.'

/** Said while the total is open and the server gave no reason. */
export const TOTAL_NOT_READY = 'The total is not worked out yet.'

/* ------------------------------------------------------------------ *
 * Where it is opened from
 * ------------------------------------------------------------------ */

/**
 * Whether a row of an exit case's clearance checklist is the "Final Dues Calculation" one: the row with id `c7`, or any row whose words say final dues (an older case holds its own copy of the
 * checklist, so its ids and its order can differ).
 */
export function isFinalDuesRow(task: { id?: string | number | null; item?: string | null }): boolean {
  return String(task.id ?? '').trim() === 'c7' || /\bfinal\s+dues\b/i.test(task.item ?? '')
}

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

const EXIT_TYPE: Record<string, string> = {
  voluntary: 'Resignation',
  resignation: 'Resignation',
  involuntary: 'Ended by the organisation',
  termination: 'Termination',
  retirement: 'Retirement',
  'end-of-contract': 'End of contract',
  end_of_contract: 'End of contract',
  endofcontract: 'End of contract',
  absconding: 'Absconding',
}

/** The kind of exit in plain words: a resignation, or the organisation's own word for an exit it ended, made readable. Null when the server sent none. */
export function exitTypeWords(type: string | null | undefined): string | null {
  const key = (type ?? '').trim().toLowerCase()

  if (key === '') return null
  if (EXIT_TYPE[key]) return EXIT_TYPE[key]

  const words = key.replace(/[_-]+/g, ' ').trim()

  return words.charAt(0).toUpperCase() + words.slice(1)
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "August 2026" for "2026-08"; null for anything else. */
export function monthYear(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})/.exec(String(value ?? ''))
  const month = match ? Number(match[2]) : 0

  return match && month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${match[1]}` : null
}

const usable = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** The amount the server sent as text, with its sign taken off, and whether it had one ("-8,710.00"). */
function unsigned(text: string): { digits: string; negative: boolean } {
  const trimmed = text.trim()

  return trimmed.startsWith('-') ? { digits: trimmed.slice(1).trim(), negative: true } : { digits: trimmed, negative: false }
}

export interface AmountView {
  /** The amount with its symbol, without its sign: "₹8,710.00". */
  money: string
  /** The amount is owed by the person: it is taken off the dues. */
  taken: boolean
  /** How it reads on a line or a total: "₹12,000.00", or "Taken off ₹8,710.00". */
  words: string
}

/**
 * An amount as it is shown: with the project's money formatter and the currency's symbol when the server sent a number, else the server's own text with the currency code before it. A
 * negative amount is "taken off". Null when there is no amount at all.
 */
export function amountView(amount: number | null | undefined, text: string | null | undefined, currency: string | null | undefined): AmountView | null {
  const code = (currency ?? '').trim()
  let money: string | null = null
  let taken = false

  if (usable(amount)) {
    taken = amount < 0
    money = formatMoney(Math.abs(amount), code)
  }

  if (money === null && typeof text === 'string' && text.trim() !== '') {
    const sent = unsigned(text)

    taken = usable(amount) ? taken : sent.negative
    money = `${code} ${sent.digits}`.trim()
  }

  return money === null ? null : { money, taken, words: taken ? `Taken off ${money}` : money }
}

/* ------------------------------------------------------------------ *
 * The lines
 * ------------------------------------------------------------------ */

export interface LineView {
  key: string
  title: string
  /** The line has no amount yet: HR has to provide something. */
  needsInput: boolean
  /** "Needs HR input" on a line that needs input, else the amount as it reads ("Taken off ₹8,710.00"), else null. */
  amount: string | null
  /** The amount is taken off. */
  taken: boolean
  /** How the amount was worked out, in the server's sentence. Null on a line that needs input. */
  working: string | null
  /** What HR has to provide, one sentence each (a line that needs input only). */
  needs: string[]
}

function sentencesOf(list: unknown): string[] {
  return (Array.isArray(list) ? list : []).map((entry) => String(entry ?? '').trim()).filter((entry) => entry !== '')
}

export function lineView(line: FinalDuesLine, currency: string | null | undefined): LineView {
  const needs = sentencesOf(line.needs)
  const hasAmount = usable(line.amount) || (typeof line.amount_text === 'string' && line.amount_text.trim() !== '')
  const needsInput = line.status === 'needs_input' || (!hasAmount && needs.length > 0)
  const amount = needsInput ? null : amountView(line.amount, line.amount_text, currency)
  const working = (line.working ?? '').trim()
  const title = (line.title ?? '').trim()

  return {
    key: String(line.key ?? title),
    title: title === '' ? String(line.key ?? '') : title,
    needsInput,
    amount: needsInput ? NEEDS_HR_INPUT : (amount?.words ?? null),
    taken: amount?.taken ?? false,
    working: needsInput || working === '' ? null : working,
    needs: needsInput ? needs : [],
  }
}

/* ------------------------------------------------------------------ *
 * The total
 * ------------------------------------------------------------------ */

/** The total, or why there is none. While a line needs input there is NO total: only the reason and, quietly, what the other lines come to so far. */
export type TotalView = { open: false; words: string; taken: boolean } | { open: true; reason: string; soFar: string | null }

export function totalView(total: FinalDues['total'] | null | undefined, currency: string | null | undefined): TotalView {
  if (total && total.open === false) {
    const amount = amountView(total.amount, total.amount_text, currency)

    if (amount) return { open: false, words: amount.words, taken: amount.taken }
  }

  const soFar = amountView(total?.so_far, total?.so_far_text, currency)
  const reason = (total?.reason ?? '').trim()

  return { open: true, reason: reason === '' ? TOTAL_NOT_READY : reason, soFar: soFar ? `Worked out so far: ${soFar.taken ? `${soFar.money} taken off` : soFar.money}` : null }
}

/* ------------------------------------------------------------------ *
 * The whole card
 * ------------------------------------------------------------------ */

export interface DuesView {
  /** The card's label, said first. */
  label: string
  person: string | null
  /** The facts under the name: the kind of exit, the notice date and the last working day, written the way a person reads them. */
  facts: Array<{ term: string; detail: string }>
  lines: LineView[]
  /** Said quietly for HR to read; never added or taken off. */
  info: string[]
  /** Said quietly: how a day of pay was worked out, and when payroll divides by something else. */
  quiet: string[]
  total: TotalView
  /** Always shown under the lines. */
  notIncluded: string[]
}

/** How one day of pay was worked out, and, when payroll divides by another number, one sentence that says so. */
export function dayOfPayLines(data: Pick<FinalDues, 'day_of_pay'>): string[] {
  const day = data.day_of_pay
  if (!day) return []

  const lines: string[] = []
  const label = (day.label ?? '').trim()
  const month = monthYear(day.month)

  if (label !== '') {
    const days = usable(day.divisor) ? `, so ${day.divisor} ${day.divisor === 1 ? 'day' : 'days'}${month ? ` in ${month}` : ''}` : ''

    lines.push(`One day of pay: ${label}${days}.`)
  }

  if (usable(day.divisor) && usable(day.payroll_divisor) && day.divisor !== day.payroll_divisor) lines.push(`Payroll divides by ${day.payroll_divisor} days; this draft uses ${day.divisor}.`)

  return lines
}

export function duesView(data: FinalDues): DuesView {
  const label = (data.label ?? '').trim()
  const notice = formatDay(data.notice_date)
  const last = formatDay(data.last_working_day)
  const kind = exitTypeWords(data.exit_type)
  const facts: DuesView['facts'] = []

  if (kind) facts.push({ term: 'Exit', detail: kind })
  facts.push({ term: 'Notice date', detail: notice ?? 'Not set' })
  facts.push({ term: 'Last working day', detail: last ?? 'Not set' })

  return {
    label: label === '' ? DRAFT_LABEL : label,
    person: (data.person?.name ?? '').trim() || null,
    facts,
    lines: (Array.isArray(data.lines) ? data.lines : []).map((line) => lineView(line, data.currency)),
    info: (Array.isArray(data.info) ? data.info : []).map((entry) => String(entry?.text ?? '').trim()).filter((text) => text !== ''),
    quiet: dayOfPayLines(data),
    total: totalView(data.total, data.currency),
    notIncluded: sentencesOf(data.not_included),
  }
}

/* ------------------------------------------------------------------ *
 * A refusal, told to a person
 * ------------------------------------------------------------------ */

export interface DuesFailure {
  /** `permission`: the server says no (403). `refused`: the server will not work it out, with its own reason (422: a withdrawn exit). `missing`: not there (404). `other`: anything else. */
  kind: 'permission' | 'refused' | 'missing' | 'other'
  sentence: string
}

export function duesFailure(error: unknown): DuesFailure {
  const status = typeof (error as { status?: unknown } | null)?.status === 'number' ? (error as { status: number }).status : null
  const words = serverWords(error)

  if (status === 403) return { kind: 'permission', sentence: NO_PERMISSION_DUES }
  if (status === 422) return { kind: 'refused', sentence: words || 'There are no final dues for this exit.' }
  if (status === 404) return { kind: 'missing', sentence: words || 'This exit case could not be found.' }

  return { kind: 'other', sentence: failureView(error, 'The final dues could not be loaded.').sentence }
}
