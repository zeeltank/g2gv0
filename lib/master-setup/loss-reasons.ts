/**
 * Master setup: "Loss reasons" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two things and nothing else (the server refuses any other key): `reasons`, the organisation's own list of the reasons a deal can be lost for, in the order people see
 * them (each row is `{code, label}`: one to 60 characters of words, up to 20 rows), and `required`, whether a deal can be marked Lost without choosing one of them (yes or no). An empty
 * list is not "no reasons": it is the standard reasons, so a person who only wants the switch saves it with no rows.
 *
 * ── THE CODE IS THE SERVER'S ────────────────────────────────────────────────
 *
 * A reason's `code` is what a deal stores, and the server makes it. A row that came from the server carries its code and sends it back as it came, so a deal that was lost for "Price too
 * high" stays lost for the same reason when the words become "Too expensive". A row that was just added has none: it is sent with its words only, and the server gives it a code. This
 * file never makes a code, never compares one and never shows one: the codes are in the draft only so they can go back to the server.
 *
 * ── NOTHING DECIDES WHAT A REASON MAY BE HERE ───────────────────────────────
 *
 * What the server says is wrong with a row (empty words, over 60 characters, a `<` or `>`, the same words as another row, no letter or number) comes back as a sentence under
 * `reasons.<row>.label` and is shown under that row. The box only stops typing at the server's own length. A row is sent as it stands, even an empty one, so the server's sentence
 * for an empty row is the one a person reads.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save there are no rows and the switch is off (the installation's own switch), which is what everybody already gets, so a form that has not been touched is "the same"
 * as nothing saved and Save would stay off. A draft carries `fromDefaults`: true until the person changes something or says "Use these values", and it counts as a difference. The
 * standard reasons are NOT copied into the rows: they are the server's example, `detail.presets`, one click away, and nothing is saved until the person presses Save.
 */

import type { AreaSetting, PolicyPayload, PolicyPreset, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const LOSS_REASONS_KEY = 'crm.loss_reasons'

/** The paths the server uses for the two settings (its sentences come back under them), and for one row's words. */
export const REASONS_PATH = 'reasons'
export const REQUIRED_PATH = 'required'
export const reasonPath = (index: number): string => `${REASONS_PATH}.${index}`
export const labelPath = (index: number): string => `${REASONS_PATH}.${index}.label`

/** The most rows a list has. The server decides; this is where "Add a reason" stops when it says nothing else (a row asked for beyond it is refused in the server's words). */
export const REASONS_MAX = 20

/** The most characters a reason has. The server decides (`settings[reasons].max`); this is where the box stops typing when it says nothing else. */
export const LABEL_MAX = 60

export interface ReasonRow {
  /** A name for the row on this screen only, so a row keeps its box when it moves. Never sent, never compared. */
  key: string
  /** The code the server gave the reason, or null for a row that was just added. Sent back exactly as it came; never made, shown or compared here. */
  code: string | null
  /** The words of the reason, as typed. */
  label: string
}

export interface LossReasonsDraft {
  rows: ReasonRow[]
  /** Whether a deal cannot be marked Lost without choosing a reason from the list. */
  required: boolean
  /** Nothing is saved yet: no rows and the installation's own switch are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { reasons: boolean; required: boolean }
  /** The most characters a reason has, from what the server lists. Not sent, not compared. */
  labelMax: number
  /** The words of the standard reasons, in order: the server's starting value for the list. Said before the first save. Not sent, not compared. */
  standard: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Words from what the server sent: a string with something in it. Anything else is not a reason. */
function wordsOf(value: unknown): string | null {
  if (typeof value !== 'string') return null

  return value.trim() === '' ? null : value
}

/** A whole number above 0 from what the server sent (a number or a numeric string), or null. */
function positive(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  return Number.isInteger(found) && found > 0 ? found : null
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** Which of the two settings the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): LossReasonsDraft['listed'] {
  return { reasons: settingOf(settings, REASONS_PATH) !== undefined, required: settingOf(settings, REQUIRED_PATH) !== undefined }
}

/** True when the server lists at least one setting the form can draw. */
export function anyListed(listed: LossReasonsDraft['listed']): boolean {
  return listed.reasons || listed.required
}

/** The most characters a reason has: what the server lists for the list, else 60. */
export function labelMax(settings: readonly AreaSetting[]): number {
  return positive(settingOf(settings, REASONS_PATH)?.max) ?? LABEL_MAX
}

/** The reasons in a list the server sent (`[{code, label}]`), as rows. A member that is not a reason is left out. */
function rowsOf(list: unknown): ReasonRow[] {
  if (!Array.isArray(list)) return []

  const rows: ReasonRow[] = []

  for (const entry of list) {
    if (!isRecord(entry)) continue

    const label = wordsOf(entry.label)
    if (label === null) continue

    const code = typeof entry.code === 'string' && entry.code.trim() !== '' ? entry.code : null

    // A name by place, so reading the same rule twice gives the same rows (a code is never put in a name: it is not drawn, not even in the page's attributes).
    rows.push({ key: `r${rows.length}`, code, label })
  }

  return rows
}

/** The words of the standard reasons the server gives as the list's starting value, in its order. */
export function standardWords(settings: readonly AreaSetting[]): string[] {
  return rowsOf(settingOf(settings, REASONS_PATH)?.default).map((row) => row.label)
}

/** The switch as the server starts it: on only when the server says so. */
function startingSwitch(settings: readonly AreaSetting[]): boolean {
  return settingOf(settings, REQUIRED_PATH)?.default === true
}

/** The form's copy of a rule the server sent, or of nothing (no rows, the installation's switch). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): LossReasonsDraft {
  const listed = listedSettings(settings)
  const common = { listed, labelMax: labelMax(settings), standard: standardWords(settings) }

  if (raw === null) return { rows: [], required: startingSwitch(settings), fromDefaults: true, ...common }

  return { rows: rowsOf(raw[REASONS_PATH]), required: raw[REQUIRED_PATH] === true, fromDefaults: false, ...common }
}

/** What is sent to the server and compared with what was saved: the rows as they stand (a code goes back as it came, a new row has none), then the switch, for what the server lists. */
export function cleanDraft(draft: LossReasonsDraft): PolicyPayload {
  return {
    ...(draft.listed.reasons ? { [REASONS_PATH]: draft.rows.map((row) => (row.code === null ? { label: row.label.trim() } : { code: row.code, label: row.label.trim() })) } : {}),
    ...(draft.listed.required ? { [REQUIRED_PATH]: draft.required } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: LossReasonsDraft, b: LossReasonsDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** The words of a row as a person says its name: what is typed, or "reason 3" while the box is empty. Used for the names of its buttons. */
export function nameOf(row: ReasonRow, index: number, fallback: (position: number) => string): string {
  const words = row.label.trim()

  return words === '' ? fallback(index + 1) : words
}

// ── Changing the rows ──────────────────────────────────────────────────────

let added = 0

/** One more row, empty, at the end: a row with no code, which the server will give one. The same draft when the list is full. */
export function addRow(draft: LossReasonsDraft): LossReasonsDraft {
  if (!canAdd(draft)) return draft

  added += 1

  return { ...draft, rows: [...draft.rows, { key: `new:${added}`, code: null, label: '' }], fromDefaults: false }
}

/** True while the list has room for one more row. */
export function canAdd(draft: LossReasonsDraft): boolean {
  return draft.rows.length < REASONS_MAX
}

/** The words of one row changed. The row keeps its code: renaming a reason is not making a new one. */
export function withLabel(draft: LossReasonsDraft, index: number, text: string): LossReasonsDraft {
  if (index < 0 || index >= draft.rows.length) return draft

  return { ...draft, rows: draft.rows.map((row, at) => (at === index ? { ...row, label: text } : row)), fromDefaults: false }
}

/** One row taken out. */
export function removeRow(draft: LossReasonsDraft, index: number): LossReasonsDraft {
  if (index < 0 || index >= draft.rows.length) return draft

  return { ...draft, rows: draft.rows.filter((_, at) => at !== index), fromDefaults: false }
}

/** One row one place up (-1) or down (1). The same draft when it cannot go that way. */
export function moveRow(draft: LossReasonsDraft, index: number, by: -1 | 1): LossReasonsDraft {
  const to = index + by
  if (index < 0 || index >= draft.rows.length || to < 0 || to >= draft.rows.length) return draft

  const rows = [...draft.rows]
  const [row] = rows.splice(index, 1)
  rows.splice(to, 0, row)

  return { ...draft, rows, fromDefaults: false }
}

/** The switch changed. */
export function withRequired(draft: LossReasonsDraft, on: boolean): LossReasonsDraft {
  return { ...draft, required: on, fromDefaults: false }
}

/** "Use these values": the standard reasons and the installation's switch stay the rule, as they are. */
export function acceptDefaults(draft: LossReasonsDraft): LossReasonsDraft {
  return { ...draft, fromDefaults: false }
}

/**
 * "Start from an example": the rows the server's example lists replace the rows (each with its own code), and the switch is left as the person has it: the example is a list of reasons, not
 * a decision about whether one is needed. Nothing is saved: the person checks the rows, then saves. When the example would change nothing, the same draft comes back: nothing was chosen.
 */
export function applyPreset(draft: LossReasonsDraft, preset: PolicyPreset): LossReasonsDraft {
  const rules: Record<string, unknown> = isRecord(preset.rules) ? preset.rules : {}
  if (!draft.listed.reasons) return draft

  const next: LossReasonsDraft = { ...draft, rows: rowsOf(rules[REASONS_PATH]), fromDefaults: false }

  return JSON.stringify(cleanDraft(next)) === JSON.stringify(cleanDraft(draft)) && !draft.fromDefaults ? draft : next
}

// ── What the server says is wrong with a row ───────────────────────────────

/** The sentences the server wrote about one row, in the order they are shown: its words, then the row as a whole. */
export function rowMessages(errors: Readonly<Record<string, string>>, index: number): string[] {
  return [errors[labelPath(index)], errors[reasonPath(index)]].filter((message): message is string => typeof message === 'string' && message !== '')
}

// ── What the server's preview says ─────────────────────────────────────────

export interface LossReasonsPreview {
  /** The words of each reason a lost deal will offer, in order, as the server worked them out (the codes are never shown). */
  reasons: string[]
  /** Whether the rule on screen makes a reason necessary, or null when the server did not say. */
  required: boolean | null
}

/** The list and the switch of a preview, read defensively: a member the server did not send, or sent in a shape that is not a reason, is simply not shown. */
export function readPreview(result: PreviewResult): LossReasonsPreview {
  const source = result.person

  return { reasons: rowsOf(source.reasons).map((row) => row.label), required: typeof source.required === 'boolean' ? source.required : null }
}
