/**
 * Master setup: "Document numbers" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores a `separator` and, for each of three kinds of document (`invoice`, `quote`, `order`), four things, and nothing else (the server refuses any other key, and every key is
 * always sent): `mode` (`random`, the code the system has always made, or `series`, the organisation's own unbroken count), `prefix` (the letters a series starts with, 1 to 12 letters,
 * digits or dashes, written in capitals), `digits` (a whole number from 3 to 8 that the count is filled with zeros up to) and `with_year` (the financial year is part of the number and the
 * count starts again at 1 each year). What the server says is wrong with a box (letters that another kind already starts with, 9 digits, a series on a system whose database has not had its
 * one-time update yet) comes back as a sentence for its box and is shown under it, so nothing here decides what a prefix or a number of digits may be: a 9 is sent and refused in the
 * server's words. The only thing done to the letters is what the server does to them anyway: spaces at the ends are cut and small letters are written as capitals, so a rule is not called
 * changed because "inv" was typed where "INV" is saved.
 *
 * ── A KIND THAT IS A RANDOM CODE ────────────────────────────────────────────
 *
 * The three boxes of a kind (letters, digits, year) are drawn only while it is a series, so a random kind does not send them as typed: it sends the standard values, which is also what the
 * server makes of a kind that is left out. Otherwise letters typed for a series and then abandoned ("A B", with a space) would come back as a refusal about a box that is not on the screen.
 * What was typed is kept in the form for as long as it is open, so choosing "Numbered series" again shows it.
 *
 * ── NO SECOND COUNTER ───────────────────────────────────────────────────────
 *
 * Which number comes next belongs to the server, to the one reader the creation of a document and this preview both use (it reads the counters and the organisation's own documents). This
 * file only READS what the server sends ("the next invoice number is INV/2026-27/00001") and hands it on: nothing here pads a number with zeros, works out a financial year or counts.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save every kind is a random code, which is what everybody already gets, so a form that has not been touched is "the same" as nothing saved and Save would stay off. A
 * draft carries `fromDefaults`: true until the person changes a box or starts from an example, and it counts as a difference, so an organisation can also keep the random codes as its own
 * choice. The numbered series is the server's example, `detail.presets`, one click away, and nothing is saved until the person presses Save.
 */

import type { AreaSetting, NumberSeparator, NumberedDocument, NumberingMode, PolicyPayload, PolicyPreset, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const DOCUMENT_NUMBERS_KEY = 'crm.document_numbers'

/** The three kinds of document, in the order the screen shows them. Fixed. */
export const KINDS: readonly NumberedDocument[] = ['invoice', 'quote', 'order']

/** What each kind is called: the name of its group, and the word inside a sentence ("the next sales order number"). The server's own words for the three kinds. */
export const KIND_NAMES: Readonly<Record<NumberedDocument, { plural: string; noun: string }>> = {
  invoice: { plural: 'Invoices', noun: 'invoice' },
  quote: { plural: 'Quotes', noun: 'quote' },
  order: { plural: 'Sales orders', noun: 'sales order' },
}

/** The two characters that may stand between the parts of a number. */
export const SEPARATORS: readonly NumberSeparator[] = ['/', '-']

/** What a kind starts from until an organisation says otherwise: the letters of the code it has today, five digits, with the year, and a slash. The server's own defaults win when it sends them. */
export const STANDARD_PREFIX: Readonly<Record<NumberedDocument, string>> = { invoice: 'INV', quote: 'QT', order: 'SO' }
export const STANDARD_DIGITS = 5
export const STANDARD_SEPARATOR: NumberSeparator = '/'

/** What the server takes, where the form starts for its hints. The server decides what is allowed. */
export const DIGITS_BOUNDS = { min: 3, max: 8 } as const
export const PREFIX_MAX = 12

/** The paths the server uses for the settings (its sentences come back under them). */
export const SEPARATOR_PATH = 'separator'
export const modePath = (kind: NumberedDocument): string => `${kind}.mode`
export const prefixPath = (kind: NumberedDocument): string => `${kind}.prefix`
export const digitsPath = (kind: NumberedDocument): string => `${kind}.digits`
export const yearPath = (kind: NumberedDocument): string => `${kind}.with_year`

/** How one kind of document is numbered, as its boxes hold it. */
export interface KindDraft {
  mode: NumberingMode
  /** What is typed in "Starts with", as typed. Only a series sends it. */
  prefix: string
  /** What is typed in "Number of digits". Only a series sends it. */
  digits: number
  /** The switch "Start again each financial year". Only a series sends it. */
  withYear: boolean
}

/** Which of the settings of one kind the server lists. */
export interface KindListed {
  mode: boolean
  prefix: boolean
  digits: boolean
  year: boolean
}

export interface DocumentNumbersDraft {
  /** The kinds of document, each as its boxes hold it. */
  kinds: Record<NumberedDocument, KindDraft>
  /** The one choice shared by the three kinds. */
  separator: NumberSeparator
  /** Nothing is saved yet: every kind a random code is where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent; a kind whose `mode` is not listed is not drawn at all. */
  listed: { separator: boolean; kinds: Record<NumberedDocument, KindListed> }
  /** What a kind starts from, and what a random kind sends: the server's own defaults when it gives them, else the standard ones. Not compared. */
  standard: { separator: NumberSeparator; kinds: Record<NumberedDocument, KindDraft> }
  /** The most letters a prefix has and the fewest and most digits, for the hints and the box. Not sent, not compared. */
  bounds: { prefixMax: number; digits: { min: number; max: number } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** One value for each of the three kinds. */
function eachKind<T>(make: (kind: NumberedDocument) => T): Record<NumberedDocument, T> {
  return { invoice: make('invoice'), quote: make('quote'), order: make('order') }
}

/** A word from what the server sent: a string with something in it, trimmed. Anything else is not a word. */
function wordOf(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const word = value.trim()

  return word === '' ? null : word
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

function modeOf(value: unknown): NumberingMode | null {
  const word = (wordOf(value) ?? '').toLowerCase()

  return word === 'random' || word === 'series' ? word : null
}

function separatorOf(value: unknown): NumberSeparator | null {
  const word = wordOf(value)

  return SEPARATORS.find((separator) => separator === word) ?? null
}

/** The letters as the server writes them: the letters a to z as capitals, nothing else changed. */
export function capitals(text: string): string {
  return text.replace(/[a-z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) - 32))
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** Which of the settings the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): DocumentNumbersDraft['listed'] {
  const has = (key: string) => settingOf(settings, key) !== undefined

  return {
    separator: has(SEPARATOR_PATH),
    kinds: eachKind((kind) => ({ mode: has(modePath(kind)), prefix: has(prefixPath(kind)), digits: has(digitsPath(kind)), year: has(yearPath(kind)) })),
  }
}

/** True when the server lists at least one thing the form can draw: the separator, or a kind with its choice of how it is numbered. */
export function anyListed(listed: DocumentNumbersDraft['listed']): boolean {
  return listed.separator || KINDS.some((kind) => listed.kinds[kind].mode)
}

/** What a kind starts from: the server's default for each of its boxes when it gives one, else the standard. */
function standardKind(settings: readonly AreaSetting[], kind: NumberedDocument): KindDraft {
  const year: unknown = settingOf(settings, yearPath(kind))?.default

  return {
    mode: 'random',
    prefix: wordOf(settingOf(settings, prefixPath(kind))?.default) ?? STANDARD_PREFIX[kind],
    digits: whole(settingOf(settings, digitsPath(kind))?.default) ?? STANDARD_DIGITS,
    withYear: typeof year === 'boolean' ? year : true,
  }
}

/** What every kind starts from, and the separator the server says is the usual one. */
export function standardsOf(settings: readonly AreaSetting[]): DocumentNumbersDraft['standard'] {
  return { separator: separatorOf(settingOf(settings, SEPARATOR_PATH)?.default) ?? STANDARD_SEPARATOR, kinds: eachKind((kind) => standardKind(settings, kind)) }
}

/**
 * The most letters a prefix has (the smallest the server gives for the boxes it lists, else 12) and the digits it takes (from the highest lowest and to the lowest highest it gives, else 3 to
 * 8). A range that makes no sense is not taken.
 */
export function boundsOf(settings: readonly AreaSetting[]): DocumentNumbersDraft['bounds'] {
  const listed = (key: (kind: NumberedDocument) => string) => KINDS.map((kind) => settingOf(settings, key(kind))).filter((setting): setting is AreaSetting => setting !== undefined)
  const positive = (values: Array<number | null>) => values.filter((value): value is number => value !== null && value > 0)

  const maxes = positive(listed(prefixPath).map((setting) => whole(setting.max)))
  const lows = positive(listed(digitsPath).map((setting) => whole(setting.min)))
  const highs = positive(listed(digitsPath).map((setting) => whole(setting.max)))
  const low = lows.length > 0 ? Math.max(...lows) : DIGITS_BOUNDS.min
  const high = highs.length > 0 ? Math.min(...highs) : DIGITS_BOUNDS.max

  return { prefixMax: maxes.length > 0 ? Math.min(...maxes) : PREFIX_MAX, digits: low <= high ? { min: low, max: high } : { min: DIGITS_BOUNDS.min, max: DIGITS_BOUNDS.max } }
}

/** One kind as a saved rule holds it; a member that is not there or not readable is the standard. */
function readKind(value: unknown, standard: KindDraft): KindDraft {
  if (!isRecord(value)) return { ...standard }

  return {
    mode: modeOf(value.mode) ?? standard.mode,
    prefix: wordOf(value.prefix) ?? standard.prefix,
    digits: whole(value.digits) ?? standard.digits,
    withYear: typeof value.with_year === 'boolean' ? value.with_year : standard.withYear,
  }
}

/** The form's copy of a rule the server sent, or of nothing (every kind a random code). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): DocumentNumbersDraft {
  const listed = listedSettings(settings)
  const standard = standardsOf(settings)
  const bounds = boundsOf(settings)

  if (raw === null) return { kinds: eachKind((kind) => ({ ...standard.kinds[kind] })), separator: standard.separator, fromDefaults: true, listed, standard, bounds }

  return { kinds: eachKind((kind) => readKind(raw[kind], standard.kinds[kind])), separator: separatorOf(raw[SEPARATOR_PATH]) ?? standard.separator, fromDefaults: false, listed, standard, bounds }
}

/**
 * What is sent to the server and compared with what was saved: the separator and, for each kind the server lists, its four fields, in the order of the form. A kind that is a random code
 * sends the standard letters, digits and year, not what was typed in boxes that are not drawn. Only what the server lists is sent.
 */
export function cleanDraft(draft: DocumentNumbersDraft): PolicyPayload {
  const out: Record<string, unknown> = {}

  if (draft.listed.separator) out[SEPARATOR_PATH] = draft.separator

  for (const kind of KINDS) {
    const listed = draft.listed.kinds[kind]
    if (!listed.mode) continue

    const own = draft.kinds[kind]
    const standard = draft.standard.kinds[kind]
    const series = own.mode === 'series'

    out[kind] = {
      mode: own.mode,
      ...(listed.prefix ? { prefix: series ? capitals(own.prefix.trim()) : standard.prefix } : {}),
      ...(listed.digits ? { digits: series ? own.digits : standard.digits } : {}),
      ...(listed.year ? { with_year: series ? own.withYear : standard.withYear } : {}),
    }
  }

  return out
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: DocumentNumbersDraft, b: DocumentNumbersDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** One kind changed. Whatever is chosen or typed is a choice, so the draft is no longer where the form started. */
function withKind(draft: DocumentNumbersDraft, kind: NumberedDocument, change: Partial<KindDraft>): DocumentNumbersDraft {
  return { ...draft, kinds: { ...draft.kinds, [kind]: { ...draft.kinds[kind], ...change } }, fromDefaults: false }
}

export const withMode = (draft: DocumentNumbersDraft, kind: NumberedDocument, mode: NumberingMode): DocumentNumbersDraft => withKind(draft, kind, { mode })

export const withPrefix = (draft: DocumentNumbersDraft, kind: NumberedDocument, prefix: string): DocumentNumbersDraft => withKind(draft, kind, { prefix })

export const withDigits = (draft: DocumentNumbersDraft, kind: NumberedDocument, digits: number): DocumentNumbersDraft => withKind(draft, kind, { digits })

export const withYear = (draft: DocumentNumbersDraft, kind: NumberedDocument, withYearOn: boolean): DocumentNumbersDraft => withKind(draft, kind, { withYear: withYearOn })

export function withSeparator(draft: DocumentNumbersDraft, separator: NumberSeparator): DocumentNumbersDraft {
  return { ...draft, separator, fromDefaults: false }
}

/**
 * "Start from an example": what the server's example sets goes into the boxes, and anything the example leaves out is left as it is. Nothing is saved: the person checks the boxes, then
 * saves. A box the server does not list is not touched. When the example would change nothing that is sent, the same draft comes back: nothing was chosen.
 */
export function applyPreset(draft: DocumentNumbersDraft, preset: PolicyPreset): DocumentNumbersDraft {
  const rules: Record<string, unknown> = isRecord(preset.rules) ? preset.rules : {}
  const separator = separatorOf(rules[SEPARATOR_PATH])

  const kinds = eachKind((kind): KindDraft => {
    const own = draft.kinds[kind]
    const listed = draft.listed.kinds[kind]
    const given = rules[kind]
    if (!listed.mode || !isRecord(given)) return own

    const prefix = wordOf(given.prefix)
    const digits = whole(given.digits)

    return {
      mode: modeOf(given.mode) ?? own.mode,
      prefix: listed.prefix && prefix !== null ? capitals(prefix) : own.prefix,
      digits: listed.digits && digits !== null ? digits : own.digits,
      withYear: listed.year && typeof given.with_year === 'boolean' ? given.with_year : own.withYear,
    }
  })

  const next: DocumentNumbersDraft = { ...draft, kinds, separator: draft.listed.separator && separator !== null ? separator : draft.separator, fromDefaults: false }

  return JSON.stringify(cleanDraft(next)) === JSON.stringify(cleanDraft(draft)) ? draft : next
}

// ── What the server's preview says ─────────────────────────────────────────

export interface NumbersPreview {
  /** The financial year of the day asked about, as the server says it (`2026-27`), or null when it did not say. */
  fy: string | null
  /** The number the next document of each kind would get, in the order of the kinds: only the kinds the server gave a number for. A kind that is a random code has none. */
  next: Array<{ kind: NumberedDocument; number: string }>
}

/**
 * The financial year and the next numbers of a preview, read defensively: a member the server did not send, or sent in a shape that is not a word, is simply not shown. A kind the server
 * answers null for is a random code and has no next number; nothing here makes one up.
 */
export function readPreview(result: PreviewResult): NumbersPreview {
  const source = result.person
  const fy = wordOf(source.fy)
  const given: unknown = source.next
  const next: NumbersPreview['next'] = []

  if (isRecord(given)) {
    for (const kind of KINDS) {
      const number = wordOf(given[kind])
      if (number !== null) next.push({ kind, number })
    }
  }

  return { fy, next }
}

/** True when the preview has a next number to say. With none (every kind a random code) there is nothing to add to the server's sentences. */
export const showsNext = (preview: NumbersPreview): boolean => preview.next.length > 0
