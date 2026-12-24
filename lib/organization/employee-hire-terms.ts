/**
 * What the "Hired on an offer" panel says, as plain words (talent finish run, 24 Dec 2026, decision D6). Pure, so the rules can be proved without a screen.
 *
 * Nothing is calculated and nothing is guessed. The answer of `GET /employees-management/{id}/hire-terms` is read line by line and a line with no value is left out:
 *   - the employment type, the designation and the grade are shown as the server holds them;
 *   - the CTC is a figure ONLY when the offer said one plain number (`amount`), written the way the product writes money (the rupee with Indian grouping) with the period and the
 *     day it counts from; when the offer said something else ("12 LPA", "negotiable") the offer's own words are shown, and never turned into a number;
 *   - one sentence says that payroll has no pay heads for the person yet, and only when the answer says so plainly.
 * An answer with nothing to say gives `null`: the panel then draws nothing at all, not even a heading.
 */
import { FALLBACK_CURRENCY } from '../money/currencies'
import { formatMoney } from '../money/format'
import { formatDay } from '../talent/my-format'

export type HireTermKey = 'employment_type' | 'designation' | 'grade' | 'ctc'

export interface HireTermLine {
  key: HireTermKey
  label: string
  value: string
  /** True when the value is the offer's own wording rather than a figure the system read from it. */
  asWritten: boolean
}

export interface HireTermsView {
  lines: HireTermLine[]
  /** Payroll holds no pay heads for the person yet. False when the answer does not say so plainly. */
  payHeadsMissing: boolean
}

/** The one sentence about pay heads, where the person is not already on the page that sets them. */
export const PAY_HEADS_SENTENCE = 'Pay heads are not set yet. Set them on Payroll > Salary Structure.'

/** The same sentence on Payroll > Salary Structure itself, where "set them on Salary Structure" would send the person to the page they are on. */
export const PAY_HEADS_SENTENCE_ON_PAGE = 'Pay heads are not set yet. Set them in the grid below.'

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** The words of a value, trimmed; null for nothing, for blanks and for anything that is not text or a number. */
function wordsOf(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
  return text === '' ? null : text
}

/** A number as the server sends it: a JSON number, or the same figure as plain digits in text. Nothing else is a number. */
function figureOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) return Number(value.trim())
  return null
}

/** "per year" for "year": the period of a figure, or nothing when there is none. */
function periodWords(value: unknown): string {
  const period = wordsOf(value)?.toLowerCase()
  return period ? `per ${period}` : ''
}

/** The CTC line: a figure when the offer said one plain number, the offer's own words otherwise, nothing when it said neither. */
function ctcLine(value: unknown): { value: string; asWritten: boolean } | null {
  const ctc = recordOf(value)
  if (!ctc) return null

  const day = formatDay(typeof ctc.effective_from === 'string' ? ctc.effective_from : null)
  const from = day ? `, from ${day}` : ''

  const amount = figureOf(ctc.amount)
  if (amount !== null) {
    // The rupee unless the answer names another currency; a whole figure is not given a ".00" it never had.
    const money = formatMoney(amount, wordsOf(ctc.currency) ?? FALLBACK_CURRENCY)?.replace(/\.00$/, '')
    if (money) {
      const period = periodWords(ctc.period)
      return { value: `${money}${period ? ` ${period}` : ''}${from}`, asWritten: false }
    }
  }

  const written = wordsOf(ctc.text)
  return written ? { value: `${written}${from}`, asWritten: true } : null
}

export function hireTermsView(answer: unknown): HireTermsView | null {
  const terms = recordOf(answer)
  if (!terms) return null

  const lines: HireTermLine[] = []
  const add = (key: HireTermKey, label: string, value: string | null, asWritten = false) => {
    if (value) lines.push({ key, label, value, asWritten })
  }

  add('employment_type', 'Employment type', wordsOf(terms.employment_type))
  add('designation', 'Designation', wordsOf(terms.designation))
  add('grade', 'Grade', wordsOf(terms.grade))
  const ctc = ctcLine(terms.ctc)
  add('ctc', 'CTC on the offer', ctc?.value ?? null, ctc?.asWritten ?? false)

  if (lines.length === 0) return null

  return { lines, payHeadsMissing: recordOf(terms.salary_structure)?.exists === false }
}
