/**
 * Master setup: "Quote and invoice terms" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two numbers and nothing else (the server refuses any other key, and every key is always sent): `quote_valid_days`, how many days a quote stays valid (a whole number from
 * 1 to 3650, or empty for no validity date), and `payment_days`, how many days after its date an invoice is due (a whole number from 0 to 365, where 0 is the invoice's own date, or empty
 * for no due date). An empty box is a CHOICE here, not a gap, and it is what a new organisation starts from: until something is saved a quote has no validity date, nothing is marked Expired
 * and an invoice has a due date only when a person types one. What the server says is wrong with a box (0 days of validity, 366 days to pay, a word) comes back as a sentence for its box
 * and is shown under it, so nothing here limits a value: a 0 for the quotes or a 400 for the invoices is sent and refused in the server's words.
 *
 * ── NO SECOND CALENDAR ──────────────────────────────────────────────────────
 *
 * Which day a quote made today is valid till, and which day an invoice dated today is due, belongs to the server, to the one reader the creation of a quote or an invoice and this preview both
 * use (it counts whole calendar days on the organisation's own clock). This file only READS the two days the server sends ("a quote made on 21 Dec 2026 is valid till 5 Jan 2027") and
 * hands them on: nothing here adds days to a date, works out a month end or knows what today is. The same goes for the number of open quotes that are already past their date and that the first
 * daily check after a save would mark Expired (`quotes_to_expire`): the server counts them with the very conditions the check uses, and this file only reads the number.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save both boxes are empty, which is what everybody already gets, so a form that has not been touched is "the same" as nothing saved and Save stays off. A draft carries
 * `fromDefaults`: true until the person changes a box, and it counts as a difference, so an organisation can also keep both boxes empty as its own choice. The area offers no example to
 * start from: nothing is saved until the person presses Save.
 */

import { parseDay } from '@/lib/master-setup/dates'
import type { AreaSetting, PolicyPayload, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const SALES_TERMS_KEY = 'crm.sales_terms'

/** The paths the server uses for the two settings (its sentences come back under them). */
export const QUOTE_DAYS_PATH = 'quote_valid_days'
export const PAYMENT_DAYS_PATH = 'payment_days'

/** What the server takes, where the form starts for its hints. The server decides what is allowed. */
export const QUOTE_DAYS_BOUNDS = { min: 1, max: 3650 } as const
export const PAYMENT_DAYS_BOUNDS = { min: 0, max: 365 } as const

export interface SalesTermsDraft {
  /** How many days a quote stays valid, or null for no validity date. */
  quote_valid_days: number | null
  /** How many days after the invoice date an invoice is due (0 is the invoice date itself), or null for no due date. */
  payment_days: number | null
  /** Nothing is saved yet: empty boxes are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { quote: boolean; payment: boolean }
  /** The fewest and most days the server says each box takes, for the hints. Not sent, not compared. */
  bounds: { quote: { min: number; max: number }; payment: { min: number; max: number } }
}

/** A whole number from what the server sent (a number or a numeric string), or null. 0 is a number. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Which of the boxes the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): SalesTermsDraft['listed'] {
  const has = (key: string) => settingOf(settings, key) !== undefined

  return { quote: has(QUOTE_DAYS_PATH), payment: has(PAYMENT_DAYS_PATH) }
}

/** True when the server lists at least one box the form can draw. */
export function anyListed(listed: SalesTermsDraft['listed']): boolean {
  return listed.quote || listed.payment
}

/** The range the server says a box takes, when it says one that makes sense (the most is not below the fewest), else the fallback. */
function boundsOf(setting: AreaSetting | undefined, fallback: { min: number; max: number }): { min: number; max: number } {
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min <= max ? { min, max } : { min: fallback.min, max: fallback.max }
}

/** The fewest and most days each box takes, when the server says so, else 1 to 3650 for quotes and 0 to 365 for invoices. */
export function numberBounds(settings: readonly AreaSetting[]): SalesTermsDraft['bounds'] {
  return { quote: boundsOf(settingOf(settings, QUOTE_DAYS_PATH), QUOTE_DAYS_BOUNDS), payment: boundsOf(settingOf(settings, PAYMENT_DAYS_PATH), PAYMENT_DAYS_BOUNDS) }
}

/** The form's copy of a rule the server sent, or of nothing (both boxes empty). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): SalesTermsDraft {
  const listed = listedSettings(settings)
  const bounds = numberBounds(settings)

  if (raw === null) return { quote_valid_days: null, payment_days: null, fromDefaults: true, listed, bounds }

  return { quote_valid_days: whole(raw[QUOTE_DAYS_PATH]), payment_days: whole(raw[PAYMENT_DAYS_PATH]), fromDefaults: false, listed, bounds }
}

/** What is sent to the server and compared with what was saved: every listed setting, an empty box as null, in the order of the form. */
export function cleanDraft(draft: SalesTermsDraft): PolicyPayload {
  return {
    ...(draft.listed.quote ? { [QUOTE_DAYS_PATH]: draft.quote_valid_days } : {}),
    ...(draft.listed.payment ? { [PAYMENT_DAYS_PATH]: draft.payment_days } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: SalesTermsDraft, b: SalesTermsDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A box changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withQuoteDays(draft: SalesTermsDraft, days: number | null): SalesTermsDraft {
  return { ...draft, quote_valid_days: days, fromDefaults: false }
}

export function withPaymentDays(draft: SalesTermsDraft, days: number | null): SalesTermsDraft {
  return { ...draft, payment_days: days, fromDefaults: false }
}

// ── What the server's preview says ─────────────────────────────────────────

export interface SalesTermsExamples {
  /** The day the two examples are about: the day a quote is made and an invoice is dated (`Y-m-d`), or null when the server did not say. */
  asOf: string | null
  /** The last day a quote made on `asOf` is valid, or null when the rule on screen gives quotes no validity date. */
  quoteValidTill: string | null
  /** The day an invoice dated `asOf` is due, or null when the rule on screen gives invoices no due date. */
  invoiceDue: string | null
}

/** A day the server sent (`Y-m-d`), or null for anything that is not a real day. */
function dayOf(value: unknown): string | null {
  return typeof value === 'string' && parseDay(value) !== null ? value : null
}

/**
 * The day the examples are about and the two dates of a preview, read defensively: a member the server did not send, or sent as something that is not a day, is simply not an example.
 * Nothing here works a date out: a date is shown only when the server sent it.
 */
export function readPreview(result: PreviewResult): SalesTermsExamples {
  const source: unknown = result.person

  if (!isRecord(source)) return { asOf: null, quoteValidTill: null, invoiceDue: null }

  const asOf = dayOf(source.as_of)

  // an example is about a day: a date with no day it is about is not drawn
  return asOf === null ? { asOf: null, quoteValidTill: null, invoiceDue: null } : { asOf, quoteValidTill: dayOf(source.quote_valid_till), invoiceDue: dayOf(source.invoice_due) }
}

/** True when there is a worked example to show: the server gave the day and at least one of the two dates. */
export function showsExamples(preview: SalesTermsExamples): boolean {
  return preview.asOf !== null && (preview.quoteValidTill !== null || preview.invoiceDue !== null)
}

/**
 * How many of the organisation's open quotes are already past their date and would be marked Expired by the first daily check after the rule on screen is saved: the number the server counted
 * (`quotes_to_expire`) when it is at least one, else null (none waiting, a rule with no number of days for quotes, a member the server did not send, or something that is not a whole number).
 * Read as it was sent: nothing here counts quotes or knows which quotes are open, so the screen can only say what the server's one reader says.
 */
export function waitingQuotes(result: PreviewResult): number | null {
  const source: unknown = result.person

  if (!isRecord(source)) return null

  const count = whole(source.quotes_to_expire)

  return count !== null && count > 0 ? count : null
}
