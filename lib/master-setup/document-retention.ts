/**
 * Master setup: "Keeping time of documents" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores one number and nothing else (the server refuses any other key): `keep_days`, how many days after a document was added to the library it is marked for a person to look at (a whole
 * number from 30 to 36500), or nothing for no keeping time, when no document is marked. An empty box is a CHOICE here, not a gap, and it is what every organisation starts from: until something is saved the
 * library behaves exactly as it always did. Nothing is deleted and nobody is told, so there is nothing for the form to warn about. What the server says is wrong with the box (29 days, 36501, a word) comes
 * back as a sentence for the box and is shown under it, so nothing here limits a value: a 29 is sent and refused in the server's words. The key is always sent; an empty box is sent as null.
 *
 * ── NO SECOND CALENDAR ──────────────────────────────────────────────────────
 *
 * Which day a document added on a given day is kept until, and from which day it is marked, belongs to the server, to the one reader every document list and this preview both use (it counts whole
 * calendar days on the organisation's own clock). This file only READS the sentence the server sends ("A document added on 1 Jan 2027 is kept until 1 Jan 2028 and marked from 2 Jan 2028.") and
 * hands it on: nothing here adds days to a date, works out a month end or knows what today is.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the box is empty, which is what everybody already gets, so a form that has not been touched is "the same" as nothing saved and Save stays off. A draft carries `fromDefaults`: true
 * until the person changes the box or says "Use this value", and it counts as a difference, so an organisation can also keep the box empty as its own choice. If the server ever lists a number to start
 * from, the box starts with it.
 */

import type { AreaSetting, PolicyPayload, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const DOCUMENT_RETENTION_KEY = 'documents.retention'

/** The path the server uses for the setting (its sentence comes back under it). */
export const KEEP_DAYS_PATH = 'keep_days'

/** What the server takes, where the form starts for its hint. The server decides what is allowed. */
export const KEEP_DAYS_BOUNDS = { min: 30, max: 36500 } as const

/** The most digits the box takes: far more than the largest number, and a number with this many digits is still refused in the server's words. */
export const KEEP_DAYS_TYPED_MAX = 6

export interface DocumentRetentionDraft {
  /** How many days after a document was added it is marked, or null for no keeping time. */
  keep_days: number | null
  /** Nothing is saved yet: the box is where the form starts, not a choice. */
  fromDefaults: boolean
  /** The server lists the setting. A box the server does not list is not drawn and not sent. */
  listed: boolean
  /** The fewest and most days the server says the box takes, for the hint. Not sent, not compared. */
  bounds: { min: number; max: number }
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

function settingOf(settings: readonly AreaSetting[]): AreaSetting | undefined {
  return settings.find((setting) => setting.key === KEEP_DAYS_PATH)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True when the server lists the box. */
export function isListed(settings: readonly AreaSetting[]): boolean {
  return settingOf(settings) !== undefined
}

/** The range the server says the box takes, when it says one that makes sense (the fewest is above 0 and the most is not below it), else 30 to 36500. */
export function dayBounds(settings: readonly AreaSetting[]): { min: number; max: number } {
  const setting = settingOf(settings)
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min > 0 && min <= max ? { min, max } : { min: KEEP_DAYS_BOUNDS.min, max: KEEP_DAYS_BOUNDS.max }
}

/** The number a rule starts from: the server's own default when it is a whole number inside the range the server takes, else nothing (no keeping time). */
export function keepDaysDefault(settings: readonly AreaSetting[]): number | null {
  const found = whole(settingOf(settings)?.default)
  const { min, max } = dayBounds(settings)

  return found !== null && found >= min && found <= max ? found : null
}

/** The form's copy of a rule the server sent, or of nothing (the box starts empty). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): DocumentRetentionDraft {
  const listed = isListed(settings)
  const bounds = dayBounds(settings)

  if (raw === null) return { keep_days: keepDaysDefault(settings), fromDefaults: true, listed, bounds }

  // A saved rule with no number is saved as nothing at all, and the server may send it as an empty list: that is "no keeping time".
  return { keep_days: isRecord(raw) ? whole(raw[KEEP_DAYS_PATH]) : null, fromDefaults: false, listed, bounds }
}

/** What is sent to the server and compared with what was saved: the listed setting, an empty box as null. */
export function cleanDraft(draft: DocumentRetentionDraft): PolicyPayload {
  return draft.listed ? { [KEEP_DAYS_PATH]: draft.keep_days } : {}
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: DocumentRetentionDraft, b: DocumentRetentionDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** The box changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withKeepDays(draft: DocumentRetentionDraft, days: number | null): DocumentRetentionDraft {
  return { ...draft, keep_days: days, fromDefaults: false }
}

/** "Use this value": the box as it is on screen is the rule. */
export function acceptDefaults(draft: DocumentRetentionDraft): DocumentRetentionDraft {
  return { ...draft, fromDefaults: false }
}

/** True while the text is something this box takes: digits only, and not more of them than `KEEP_DAYS_TYPED_MAX`. Anything else typed or pasted is not taken. */
export function isTyping(text: string): boolean {
  return /^\d*$/.test(text) && text.length <= KEEP_DAYS_TYPED_MAX
}

/** The number a text holds: nothing typed is null (no keeping time), digits are a whole number. Only for text that `isTyping` takes. */
export function daysOf(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}

/** The text the box shows for a number: nothing for no keeping time. */
export function showDays(days: number | null): string {
  return days === null ? '' : String(days)
}

// ── What the server's preview says ─────────────────────────────────────────

export interface RetentionExamples {
  /** The worked sentences the server sent, in its order, only those that could be read. */
  sentences: string[]
}

/**
 * The worked examples of a preview, read defensively: a member the server did not send, or sent in a shape that has no sentence, is simply not an example. The sentence is shown as the server wrote it;
 * nothing here builds one from dates.
 */
export function readPreview(result: PreviewResult): RetentionExamples {
  const source: unknown = result.person
  const list: unknown = isRecord(source) ? source.examples : undefined
  const sentences: string[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (!isRecord(entry)) continue

      const sentence = typeof entry.sentence === 'string' ? entry.sentence.trim() : ''
      if (sentence !== '') sentences.push(sentence)
    }
  }

  return { sentences }
}
