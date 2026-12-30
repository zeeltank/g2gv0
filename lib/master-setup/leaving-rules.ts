/**
 * Master setup: "Leaving the company" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area is for the whole organisation (nothing differs by department or person) and ONE saved version holds three settings, all of which the server wants on every save (a missing one is
 * refused with a sentence that names the box):
 *   - `access_grace_days`: how many days a person can still open their own payslips and documents after their last working day (a whole number from 0 to 365, 30 until the organisation says
 *     otherwise). On the last working day they work as usual; the day after, work access is closed and only their own payslips and documents stay open; when the days are over their login is
 *     switched off, and with 0 days that is the day after the last working day.
 *   - `day_of_pay_basis`: what one day of pay is a month's pay divided by (every calendar day of the month, a fixed 30 days, or the working days of the person's own shift). The first is what
 *     payroll does today. It values one day in the draft final dues and in leave cash-in; payroll itself is not changed.
 *   - `recover_unserved_notice`: what happens to a person who resigns and does not serve all their notice (not decided yet, they are not charged, or they are charged the days missing at their
 *     basic pay per day).
 * What the server says is wrong with a box (a 400, a word it does not offer) comes back as a sentence for the box and is shown under it, so nothing here limits a number: it is sent and refused
 * in the server's words.
 *
 * ── THE CHOICES ARE THE SERVER'S ────────────────────────────────────────────
 *
 * The words of a choice (its values and what each says), its label and its help are read from the area's own description, the way the interview rules read who may see a scorecard. Only when
 * the server lists a choice and sends no words for it do the words of the contract stand in, so the box is never drawn empty; a value the server did not offer is never sent.
 *
 * ── WHAT THE FORM DOES NOT DRAW IS NOT LOST ─────────────────────────────────
 *
 * Whatever else a saved rule holds is carried and sent back as it was, so saving never wipes a setting this form does not know. A box the server does not list is not drawn and not sent.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting values are the ones everybody already gets (30 days, every calendar day, not decided), so an untouched form is "the same" as nothing saved and Save would
 * stay off. That would leave an organisation unable to save them as its own rule. A draft carries `fromDefaults`: true until the person changes a box or says "Use these values", and it counts
 * as a difference.
 */

import type { AreaSetting, PolicyPayload, PreviewResult, SettingOption } from '@/types/master-setup'

/** The key the server gives this area. */
export const LEAVING_RULES_KEY = 'people.leaving_rules'

/** The paths the server uses for the settings (its sentences come back under them). */
export const GRACE_DAYS_PATH = 'access_grace_days'
export const DAY_OF_PAY_PATH = 'day_of_pay_basis'
export const NOTICE_PATH = 'recover_unserved_notice'

/** Every setting of the area, in the order a person fills them in (and the order they are sent). */
export const FIELDS = [GRACE_DAYS_PATH, DAY_OF_PAY_PATH, NOTICE_PATH] as const
export type FieldKey = (typeof FIELDS)[number]

/** The two settings that are a choice between words the server lists. */
export const CHOICE_KEYS = [DAY_OF_PAY_PATH, NOTICE_PATH] as const
export type ChoiceKey = (typeof CHOICE_KEYS)[number]

/** What a person gets until the organisation says otherwise. */
export const GRACE_DAYS_DEFAULT = 30

/** What the server takes, for the hint when it does not say. The server decides what is allowed. */
export const GRACE_DAYS_BOUNDS = { min: 0, max: 365 } as const

/**
 * The words of each choice as the contract writes them: where the form starts, and what stands in when the server lists a choice and sends no words for it. The server's own words are used first.
 */
export const CHOICE_FALLBACK: Readonly<Record<ChoiceKey, { start: string; options: readonly SettingOption[] }>> = {
  [DAY_OF_PAY_PATH]: {
    start: 'calendar_days',
    options: [
      { value: 'calendar_days', label: 'Every calendar day of the month (what payroll does today)' },
      { value: 'fixed_30', label: 'A fixed 30 days' },
      { value: 'shift_working_days', label: "The working days of the person's own shift" },
    ],
  },
  [NOTICE_PATH]: {
    start: 'not_decided',
    options: [
      { value: 'not_decided', label: 'Not decided yet: the draft final dues asks HR' },
      { value: 'none', label: 'They are not charged for the days missing' },
      { value: 'basic', label: 'They are charged the days missing, at their basic pay per day' },
    ],
  },
}

export interface LeavingRulesDraft {
  /** Days after the last working day a person can still open their own payslips and documents. */
  access_grace_days: number
  /** One of the words the server lists for what one day of pay is divided by. */
  day_of_pay_basis: string
  /** One of the words the server lists for what happens to notice that was not served. */
  recover_unserved_notice: string
  /** Nothing is saved yet: the values are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: Record<FieldKey, boolean>
  /** The fewest and most days the server says the number takes, for the hint. Not sent, not compared. */
  bounds: { min: number; max: number }
  /** The words of each choice, as the server labels them, in its order. */
  choices: Record<ChoiceKey, SettingOption[]>
  /** Whatever else the saved rule holds, sent back as it was. */
  kept: PolicyPayload
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** The server's own words for the box (its label or its help), or '' when it sent none: an empty text, or the setting's key standing in for a name (`access_grace_days` is not words). */
export function serverWords(text: string | null | undefined): string {
  const words = (text ?? '').trim()

  return words === '' || /^[a-z]+(?:_[a-z]+)+$/.test(words) ? '' : words
}

/** Which of the boxes the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): LeavingRulesDraft['listed'] {
  return Object.fromEntries(FIELDS.map((key) => [key, settingOf(settings, key) !== undefined])) as LeavingRulesDraft['listed']
}

/** True when the server lists at least one box the form can draw. */
export function anyListed(listed: LeavingRulesDraft['listed']): boolean {
  return FIELDS.some((key) => listed[key])
}

/** True when the server lists the days box. */
export function isListed(settings: readonly AreaSetting[]): boolean {
  return settingOf(settings, GRACE_DAYS_PATH) !== undefined
}

/** The range the server says the days box takes, when it says one that makes sense (the fewest is not above the most), else 0 to 365. */
export function dayBounds(settings: readonly AreaSetting[]): { min: number; max: number } {
  const setting = settingOf(settings, GRACE_DAYS_PATH)
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min <= max ? { min, max } : { min: GRACE_DAYS_BOUNDS.min, max: GRACE_DAYS_BOUNDS.max }
}

/** The number a rule starts from: the server's own default when it is a whole number inside the range the server takes, else 30. */
export function graceDaysDefault(settings: readonly AreaSetting[]): number {
  const found = whole(settingOf(settings, GRACE_DAYS_PATH)?.default)
  const { min, max } = dayBounds(settings)

  return found !== null && found >= min && found <= max ? found : GRACE_DAYS_DEFAULT
}

/** The words the server offers for a choice, only those that are a value and a label; the contract's words when it lists the choice and sends none. */
export function choicesOf(settings: readonly AreaSetting[], key: ChoiceKey): SettingOption[] {
  const sent: unknown = settingOf(settings, key)?.options
  const given = Array.isArray(sent) ? sent.filter((option): option is SettingOption => isRecord(option) && typeof option.value === 'string' && option.value !== '' && typeof option.label === 'string' && option.label !== '') : []

  return given.length > 0 ? given : [...CHOICE_FALLBACK[key].options]
}

/** The word a rule starts from: the server's own default when it is one of the words it offers, else the contract's starting word when that is offered, else the first word. */
export function choiceDefault(settings: readonly AreaSetting[], key: ChoiceKey): string {
  const options = choicesOf(settings, key)
  const given = settingOf(settings, key)?.default

  if (typeof given === 'string' && options.some((option) => option.value === given)) return given

  return options.some((option) => option.value === CHOICE_FALLBACK[key].start) ? CHOICE_FALLBACK[key].start : (options[0]?.value ?? '')
}

/** The form's copy of a rule the server sent, or of nothing (the starting values). A saved box that cannot be read is where the form starts for that box. */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): LeavingRulesDraft {
  const choices = { [DAY_OF_PAY_PATH]: choicesOf(settings, DAY_OF_PAY_PATH), [NOTICE_PATH]: choicesOf(settings, NOTICE_PATH) }
  const start = graceDaysDefault(settings)

  // A saved rule may come as an empty list (how PHP writes an empty array): nothing is kept, and every box starts from its own starting value.
  const source: Record<string, unknown> = raw !== null && isRecord(raw) ? raw : {}
  const word = (key: ChoiceKey): string => {
    const saved = source[key]

    return typeof saved === 'string' && choices[key].some((option) => option.value === saved) ? saved : choiceDefault(settings, key)
  }
  const kept: PolicyPayload = {}
  for (const [key, value] of Object.entries(source)) if (!(FIELDS as readonly string[]).includes(key)) kept[key] = value

  return {
    access_grace_days: whole(source[GRACE_DAYS_PATH]) ?? start,
    day_of_pay_basis: word(DAY_OF_PAY_PATH),
    recover_unserved_notice: word(NOTICE_PATH),
    fromDefaults: raw === null,
    listed: listedSettings(settings),
    bounds: dayBounds(settings),
    choices,
    kept,
  }
}

/** What is sent to the server and compared with what was saved: every listed setting, with whatever else the saved rule held as it was. */
export function cleanDraft(draft: LeavingRulesDraft): PolicyPayload {
  const out: PolicyPayload = { ...draft.kept }

  for (const key of FIELDS) {
    if (draft.listed[key]) out[key] = draft[key]
  }

  return anyListed(draft.listed) ? out : {}
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: LeavingRulesDraft, b: LeavingRulesDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** The number changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withGraceDays(draft: LeavingRulesDraft, days: number): LeavingRulesDraft {
  return { ...draft, access_grace_days: days, fromDefaults: false }
}

/** A word chosen. A word the server did not offer changes nothing. */
export function withChoice(draft: LeavingRulesDraft, key: ChoiceKey, value: string): LeavingRulesDraft {
  if (!draft.choices[key].some((option) => option.value === value)) return draft

  return { ...draft, [key]: value, fromDefaults: false }
}

/** "Use these values": the values as they are on screen are the rule. */
export function acceptDefaults(draft: LeavingRulesDraft): LeavingRulesDraft {
  return { ...draft, fromDefaults: false }
}

/**
 * The number a text in the box holds, for a box that takes whole days only: digits and nothing else, and not more than the three a number up to 365 needs. Returns null for text that is
 * not a number yet (empty, or something typed that this box does not take), so the form keeps what is typed and the rule keeps its number until the text is one.
 */
export function daysFromText(text: string): number | null {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null
}

/** True while the text is something this box takes: digits only, at most three of them. Anything else typed or pasted is not taken. */
export function isTyping(text: string): boolean {
  return /^\d{0,3}$/.test(text)
}

// ── What the server's preview says ─────────────────────────────────────────

export interface LeavingExamples {
  /** The worked sentences the server sent (when work access closes, when the login goes, what a day of pay is), in its order, only those that could be read. */
  sentences: string[]
}

/**
 * The worked examples of a preview, read defensively: a member the server did not send, or sent in a shape that has no sentence, is simply not an example. An example may be a sentence or
 * an object with one (`{key, at, sentence}`). The sentence is shown as the server wrote it; nothing here builds one from dates.
 */
export function readPreview(result: PreviewResult): LeavingExamples {
  const source: unknown = result.person
  const list: unknown = isRecord(source) ? source.examples : undefined
  const sentences: string[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      const sentence = typeof entry === 'string' ? entry.trim() : isRecord(entry) && typeof entry.sentence === 'string' ? entry.sentence.trim() : ''
      if (sentence !== '') sentences.push(sentence)
    }
  }

  return { sentences }
}
