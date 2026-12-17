/**
 * Field settings: the checks a form can make before it asks the server, and the way an answer is written down.
 *
 * This is a CONVENIENCE in front of the server, never a replacement for it. The server (app/Domain/Fields: AnswerValidator, GuardValidation) checks every answer
 * again on every save and has the last word; this file exists so a person sees "Enter a date such as 2026-04-01." while typing and not after pressing Save.
 *
 * It mirrors the server rule for rule, and word for word: `_evidence/vectors/validation-vectors.json` is the table both sides run (`validation-vectors.test.ts`
 * runs it through this file), and its messages are part of the contract, so the browser says what the server would say. The one thing it leaves out is the
 * legacy `pattern` (a free-form expression written for PHP): the server runs it, with a time limit, and the wire shapes of a field do not carry it.
 *
 * An EMPTY answer is valid here. Whether an empty answer is allowed is the `required` rule, which `validateAnswers` applies by screen: on a create screen a
 * required field with no answer is an error; on an edit screen only a required field whose answer was cleared is.
 */

import type { AnswerField, SurfaceKey } from './types'

/** Several answers are stored as one text: `|a|b|`. */
export const STORED_DELIMITER = '|'

export const MAX_SHORT_TEXT = 191
export const MAX_LONG_TEXT = 4000
export const REQUIRED_MESSAGE = 'This field is required.'

const MESSAGES = {
  text: 'Enter text.',
  number: 'Enter a number such as 12 or 12.5.',
  date: 'Enter a date such as 2026-04-01.',
  yesno: 'Choose yes or no.',
  one: 'Pick one of the choices.',
  many: 'Pick only from the choices.',
  phone: 'Enter a phone number such as +91 98765 43210.',
  email: 'Enter an email address such as name@example.com.',
  pincode: 'Enter a 6-digit PIN code.',
  pan: 'Enter a PAN such as ABCDE1234F.',
  format: 'Does not match the required format.',
  unsupported: 'This kind of field is not supported.',
} as const

type Choices = Pick<AnswerField, 'options'>

// ───────────────────────────────────────────────────────────────────────────── reading what came in

/** What can arrive as an answer: text as typed, a stored form, or a JSON literal from a host. */
function isListLike(raw: unknown): raw is unknown[] {
  return Array.isArray(raw)
}

/** Text or a number is read as text; a yes/no, a list or an object is not. */
function scalarText(raw: unknown): string | null {
  if (typeof raw === 'string') return raw.trim()
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw)
  return null
}

/** Nothing, or only spaces, or an empty list. */
export function isBlank(raw: unknown): boolean {
  if (raw === null || raw === undefined) return true
  if (isListLike(raw)) return raw.length === 0
  if (typeof raw === 'string') return raw.trim() === ''
  return false
}

/** `|a|b|` to `['a', 'b']`, in the order written, each once. */
export function splitPickMany(stored: string | null | undefined): string[] {
  if (stored === null || stored === undefined) return []
  const seen = new Set<string>()
  for (const part of stored.split(STORED_DELIMITER)) {
    const value = part.trim()
    if (value !== '') seen.add(value)
  }
  return [...seen]
}

/** `['a', 'b']` to `|a|b|`; nothing chosen is no answer at all. */
export function joinPickMany(values: readonly string[]): string | null {
  const kept = values.filter((value) => value !== '')
  return kept.length === 0 ? null : `${STORED_DELIMITER}${kept.join(STORED_DELIMITER)}${STORED_DELIMITER}`
}

/** The choices a person may still pick: a removed choice is kept on the definition but not offered. */
export function activeChoices<T extends { active?: boolean }>(options: readonly T[]): T[] {
  return options.filter((option) => option.active !== false)
}

/** The picks of a pick-several answer, or null when it is not one: a list inside a list, a pipe inside one pick, a yes/no. Blank picks are dropped. */
function picksOf(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return []
  if (typeof raw === 'string') return splitPickMany(raw)
  if (typeof raw === 'number') return Number.isFinite(raw) ? [String(raw)] : null
  if (!isListLike(raw)) return null

  const picks: string[] = []
  for (const item of raw) {
    if (item === null || item === undefined) continue
    const text = scalarText(item)
    if (text === null || text.includes(STORED_DELIMITER)) return null
    if (text !== '' && !picks.includes(text)) picks.push(text)
  }
  return picks
}

// ───────────────────────────────────────────────────────────────────────────── numbers, as exact decimals

const NUMBER = /^[+-]?\d+(\.\d+)?$/

interface Decimal {
  negative: boolean
  whole: string
  fraction: string
}

function parseDecimal(text: string): Decimal | null {
  if (!NUMBER.test(text)) return null
  const negative = text.startsWith('-')
  const [whole, fraction = ''] = text.replace(/^[+-]/, '').split('.')
  const parsed = { negative, whole: whole.replace(/^0+(?=\d)/, ''), fraction: fraction.replace(/0+$/, '') }
  // Minus zero is zero.
  return parsed.whole === '0' && parsed.fraction === '' ? { ...parsed, negative: false } : parsed
}

/** -1, 0 or 1. Compared digit by digit, never as a float: 9007199254740993 and 9007199254740992 are different numbers here, as they are on the server. */
function compareDecimals(a: Decimal, b: Decimal): number {
  if (a.negative !== b.negative) return a.negative ? -1 : 1
  const sign = a.negative ? -1 : 1
  if (a.whole.length !== b.whole.length) return sign * (a.whole.length < b.whole.length ? -1 : 1)
  if (a.whole !== b.whole) return sign * (a.whole < b.whole ? -1 : 1)
  const width = Math.max(a.fraction.length, b.fraction.length)
  const left = a.fraction.padEnd(width, '0')
  const right = b.fraction.padEnd(width, '0')
  return left === right ? 0 : sign * (left < right ? -1 : 1)
}

// ───────────────────────────────────────────────────────────────────────────── dates

function realDay(year: number, month: number, day: number): boolean {
  if (year < 1) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/** `2026-04-01` when it is a real day written that way (four, two and two digits), else null. */
export function toIsoDate(text: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim())
  return match && realDay(Number(match[1]), Number(match[2]), Number(match[3])) ? text.trim() : null
}

// ───────────────────────────────────────────────────────────────────────────── formats

const PHONE = /^\+?[0-9 ()-]+$/
const PINCODE = /^[0-9]{6}$/
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const EMAIL_LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
const EMAIL_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/

function lengthOf(text: string): number {
  return [...text].length
}

function emailOk(text: string): boolean {
  if (lengthOf(text) > 254) return false
  const at = text.lastIndexOf('@')
  if (at < 1) return false
  const local = text.slice(0, at)
  const labels = text.slice(at + 1).split('.')
  return lengthOf(local) <= 64 && EMAIL_LOCAL.test(local) && labels.length >= 2 && labels.every((label) => EMAIL_LABEL.test(label))
}

function phoneOk(text: string): boolean {
  const digits = text.match(/[0-9]/g)?.length ?? 0
  return digits >= 7 && digits <= 15 && PHONE.test(text)
}

/**
 * The reason a short text breaks its format, or null. `preset` is `phone`, `email`, `pincode` or `pan`, in any case. A name this version does not know refuses
 * every answer, as the server does: a format nobody can check must not be taken for one that passed.
 */
export function presetProblem(preset: string | null | undefined, text: string): string | null {
  const name = (preset ?? '').trim().toLowerCase()
  switch (name) {
    case '':
      return null
    case 'phone':
      return phoneOk(text) ? null : MESSAGES.phone
    case 'email':
      return emailOk(text) ? null : MESSAGES.email
    case 'pincode':
      return PINCODE.test(text) ? null : MESSAGES.pincode
    case 'pan':
      return PAN.test(text) ? null : MESSAGES.pan
    default:
      return MESSAGES.format
  }
}

// ───────────────────────────────────────────────────────────────────────────── the answer

/**
 * The text that is stored for an answer: spaces trimmed, `yesno` as `yes` or `no`, `pickmany` as `|a|b|` holding only choices that exist (in the order the
 * choices were written, each once), and nothing as null. An answer that is not acceptable comes back as it was typed, trimmed, so that a screen can show it next
 * to the sentence `validateAnswer` gives.
 */
export function normaliseAnswer(field: Pick<AnswerField, 'type'> & Choices, raw: unknown): string | null {
  if (field.type === 'pickmany') {
    const picks = picksOf(raw)
    if (picks === null) return null
    const wanted = new Set(picks)
    return joinPickMany(activeChoices(field.options).map((option) => option.value).filter((value) => wanted.has(value)))
  }

  if (field.type === 'yesno') {
    if (raw === true || raw === 1) return 'yes'
    if (raw === false || raw === 0) return 'no'
  }

  const text = scalarText(raw)
  if (text === null || text === '') return null

  if (field.type === 'yesno') {
    const lower = text.toLowerCase()
    return lower === 'yes' || lower === 'true' || lower === '1' ? 'yes' : lower === 'no' || lower === 'false' || lower === '0' ? 'no' : text
  }

  return text
}

/**
 * Why this answer is not acceptable, in a sentence a person can act on, or null when it is fine. An empty answer is fine here (see the file note).
 * Takes the answer as typed or as stored.
 */
export function validateAnswer(
  field: Pick<AnswerField, 'type' | 'preset' | 'number_min' | 'number_max'> & Choices,
  raw: unknown,
): string | null {
  if (field.type === 'pickmany') {
    const picks = picksOf(raw)
    if (picks === null) return MESSAGES.many
    const offered = new Set(activeChoices(field.options).map((option) => option.value))
    return picks.every((pick) => offered.has(pick)) ? null : MESSAGES.many
  }

  if (isBlank(raw)) return null

  if (field.type === 'yesno') {
    if (typeof raw === 'boolean' || raw === 0 || raw === 1) return null
    const text = scalarText(raw)
    return text !== null && ['yes', 'no', 'true', 'false', '1', '0'].includes(text.toLowerCase()) ? null : MESSAGES.yesno
  }

  const text = scalarText(raw)

  switch (field.type) {
    case 'text': {
      if (text === null) return MESSAGES.text
      if (lengthOf(text) > MAX_SHORT_TEXT) return `Use ${MAX_SHORT_TEXT} characters or fewer.`
      return presetProblem(field.preset, text)
    }
    case 'textarea':
    case 'file':
      if (text === null) return MESSAGES.text
      return lengthOf(text) > MAX_LONG_TEXT ? `Use ${MAX_LONG_TEXT} characters or fewer.` : null
    case 'number': {
      const value = text === null ? null : parseDecimal(text)
      if (value === null) return MESSAGES.number
      const min = field.number_min?.trim() ?? ''
      const max = field.number_max?.trim() ?? ''
      const lowest = parseDecimal(min)
      const highest = parseDecimal(max)
      if (lowest && compareDecimals(value, lowest) < 0) return `Below the minimum of ${min}.`
      if (highest && compareDecimals(value, highest) > 0) return `Above the maximum of ${max}.`
      return null
    }
    case 'date':
      return text !== null && toIsoDate(text) !== null ? null : MESSAGES.date
    case 'dropdown':
    case 'checkbox':
      return text !== null && activeChoices(field.options).some((option) => option.value === text) ? null : MESSAGES.one
    case 'phone':
      return text !== null && phoneOk(text) ? null : MESSAGES.phone
    case 'email':
      return text !== null && emailOk(text) ? null : MESSAGES.email
    default:
      return MESSAGES.unsupported
  }
}

// ───────────────────────────────────────────────────────────────────────────── a whole form

/** A field a person can fill: not read-only, not hidden from them, and not a `file` (no upload path exists yet). */
export function isAnswerable(field: Pick<AnswerField, 'type' | 'editable' | 'masked'>): boolean {
  return field.editable !== false && !field.masked && field.type !== 'file'
}

export interface AnswersCheck {
  /** Field id to the sentence that says what is wrong. */
  errors: Record<number, string>
  /** Answers named for a field this form does not have or may not fill. They are not sent. */
  ignored: number[]
  /** Field id to what will be stored (null clears an answer), for the answers that passed. */
  clean: Record<number, string | null>
}

/**
 * The client's copy of the server's guard check, for one form: the same rules, in the same order, on the same answers that will travel.
 *
 * `answers` is the `custom_fields` object that goes with the request (field id to answer). On a CREATE screen a required field with no answer is an error,
 * present or not. On every other screen only a required field whose answer is PRESENT and empty is: an answer that was never sent is left as it is.
 */
export function validateAnswers(
  fields: ReadonlyArray<Pick<AnswerField, 'id' | 'type' | 'required' | 'preset' | 'number_min' | 'number_max' | 'editable' | 'masked'> & Choices>,
  answers: Readonly<Record<string, unknown>>,
  surface: SurfaceKey | string,
): AnswersCheck {
  const errors: Record<number, string> = {}
  const clean: Record<number, string | null> = {}
  const answerable = fields.filter(isAnswerable)
  const known = new Set(answerable.map((field) => field.id))

  const ignored = Object.keys(answers)
    .map(Number)
    .filter((id) => Number.isInteger(id) && !known.has(id))

  for (const field of answerable) {
    const present = Object.prototype.hasOwnProperty.call(answers, String(field.id))
    const raw = present ? answers[String(field.id)] : null

    const problem = validateAnswer(field, raw)
    if (problem !== null) {
      errors[field.id] = problem
      continue
    }

    const stored = normaliseAnswer(field, raw)

    if (stored === null) {
      if (field.required && (surface === 'create' || present)) errors[field.id] = REQUIRED_MESSAGE
      else if (present) clean[field.id] = null
      continue
    }

    clean[field.id] = stored
  }

  return { errors, ignored, clean }
}
