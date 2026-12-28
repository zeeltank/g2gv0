/**
 * Master setup: "Interview rules" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores ten things and nothing else (the server refuses any other key, and every key is always sent): who may read the other interviewers' scorecards
 * (`scorecard_visibility`, one of the words the server lists: after they have submitted their own, never, always), how long a submitted scorecard can still be changed
 * (`edit_window_hours`, 1 to 168), how long after an interview a missing scorecard is overdue (`overdue_after_hours`, 1 to 720), how reminders are paced (`first_after_minutes` 0 to 1440,
 * `repeat_every_hours` 1 to 168, `max` 0 to 30, and the hours they may go out in, `window_start` and `window_end`, both `HH:MM` on the organisation's own clock), how long HR's Remind button
 * leaves the same person alone (`manual_nudge_hours`, 1 to 168) and how many days an outside guest can open an interview after it ends (`guest_access_days`, 1 to 30). What the server says
 * is wrong with a box comes back as a sentence for its field and is shown under it, so nothing here limits a value: a 0 or a 500 is sent and refused in the server's words.
 *
 * ── NO SECOND TIMETABLE ─────────────────────────────────────────────────────
 *
 * When a scorecard stops being changeable, when it is overdue and when each reminder goes belong to the server, to the one reader the programme and the preview both use. This file only
 * READS the worked sentences the server sends ("A scorecard handed in on Wed 10 Mar at 11:30 AM can be changed until Thu 11 Mar at 11:30 AM.") and hands them on: nothing here adds
 * hours to a time.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting values are the ones every interview is already run with (the server's own defaults), so a form that has not been touched is "the same" as nothing saved
 * and Save would stay off. That would leave an organisation unable to save these values as its own rules. So a draft carries `fromDefaults`: true until the person changes a value or says
 * "Use these values", and it counts as a difference.
 */

import { clockOf } from '@/lib/master-setup/task-sla'
import type { AreaSetting, PolicyPayload, PreviewResult, SettingOption } from '@/types/master-setup'

/** The key the server gives this area. */
export const INTERVIEW_RULES_KEY = 'talent.interview_rules'

/** The paths the server uses for the settings (its sentences come back under them). */
export const VISIBILITY_PATH = 'scorecard_visibility'

/** The whole-number settings, in the order the form draws them. */
export const NUMBER_KEYS = ['edit_window_hours', 'overdue_after_hours', 'first_after_minutes', 'repeat_every_hours', 'max', 'manual_nudge_hours', 'guest_access_days'] as const
export type NumberKey = (typeof NUMBER_KEYS)[number]

/** The two times of day reminders may go out between. */
export const TIME_KEYS = ['window_start', 'window_end'] as const
export type TimeKey = (typeof TIME_KEYS)[number]

/** Every setting of the area, in the order a person fills them in (the order the server stores and sends them). */
export const FIELDS = [VISIBILITY_PATH, 'edit_window_hours', 'overdue_after_hours', 'first_after_minutes', 'repeat_every_hours', 'max', 'window_start', 'window_end', 'manual_nudge_hours', 'guest_access_days'] as const
export type FieldKey = (typeof FIELDS)[number]

/** The choice that lets people read each other's scorecards before their own is in: the form says in plain words what that does to what they write. */
export const OPEN_CHOICE = 'always'

/** The numbers everybody already works with until an organisation says otherwise, and what the server takes. The server decides what is allowed; these are where the form starts for a setting it lists without saying. */
const NUMBER_FALLBACK: Record<NumberKey, { value: number; min: number; max: number }> = {
  edit_window_hours: { value: 24, min: 1, max: 168 },
  overdue_after_hours: { value: 24, min: 1, max: 720 },
  first_after_minutes: { value: 60, min: 0, max: 1440 },
  repeat_every_hours: { value: 24, min: 1, max: 168 },
  max: { value: 7, min: 0, max: 30 },
  manual_nudge_hours: { value: 6, min: 1, max: 168 },
  guest_access_days: { value: 3, min: 1, max: 30 },
}

const TIME_FALLBACK: Record<TimeKey, string> = { window_start: '08:00', window_end: '20:00' }

export interface InterviewRulesDraft {
  /** One of the words the server lists. */
  scorecard_visibility: string
  edit_window_hours: number
  overdue_after_hours: number
  first_after_minutes: number
  repeat_every_hours: number
  max: number
  window_start: string
  window_end: string
  manual_nudge_hours: number
  guest_access_days: number
  /** Nothing is saved yet: the values are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. Who may read the others' scorecards is listed only when the server also sends the words to choose from. */
  listed: Record<FieldKey, boolean>
  /** The fewest and most each number takes, from the server (else what it has always taken), for the hints. Not sent, not compared. */
  bounds: Record<NumberKey, { min: number; max: number }>
  /** The words the server offers for who may read the others' scorecards, as it labels them, in its order. */
  choices: SettingOption[]
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** The words the server offers for the visibility, only those that are a word and a label. */
function choicesOf(settings: readonly AreaSetting[]): SettingOption[] {
  const options: unknown = settingOf(settings, VISIBILITY_PATH)?.options

  if (!Array.isArray(options)) return []

  return options.filter((option): option is SettingOption => isRecord(option) && typeof option.value === 'string' && option.value !== '' && typeof option.label === 'string' && option.label !== '')
}

/** Which of the boxes the server lists. The choice of who reads the others' scorecards is drawn only when the server sends its words: nothing here makes them up. */
export function listedSettings(settings: readonly AreaSetting[]): InterviewRulesDraft['listed'] {
  const has = (key: string) => settingOf(settings, key) !== undefined

  return Object.fromEntries(FIELDS.map((key) => [key, key === VISIBILITY_PATH ? has(key) && choicesOf(settings).length > 0 : has(key)])) as InterviewRulesDraft['listed']
}

/** True when the server lists at least one box the form can draw. */
export function anyListed(listed: InterviewRulesDraft['listed']): boolean {
  return FIELDS.some((key) => listed[key])
}

function boundsOf(setting: AreaSetting | undefined, fallback: { min: number; max: number }): { min: number; max: number } {
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min <= max ? { min, max } : { min: fallback.min, max: fallback.max }
}

/** The fewest and most each number takes, when the server says so, else what it has always taken. */
export function numberBounds(settings: readonly AreaSetting[]): InterviewRulesDraft['bounds'] {
  return Object.fromEntries(NUMBER_KEYS.map((key) => [key, boundsOf(settingOf(settings, key), NUMBER_FALLBACK[key])])) as InterviewRulesDraft['bounds']
}

/** The number a rule starts from: the server's own default when it gives a whole number, else what everybody already works with. */
function numberDefault(settings: readonly AreaSetting[], key: NumberKey): number {
  return whole(settingOf(settings, key)?.default) ?? NUMBER_FALLBACK[key].value
}

function timeDefault(settings: readonly AreaSetting[], key: TimeKey): string {
  return clockOf(settingOf(settings, key)?.default) ?? TIME_FALLBACK[key]
}

/** The word a rule starts from: the server's own default when it is one of the words it offers, else its first word. */
function visibilityDefault(settings: readonly AreaSetting[], choices: readonly SettingOption[]): string {
  const given = settingOf(settings, VISIBILITY_PATH)?.default

  return typeof given === 'string' && choices.some((choice) => choice.value === given) ? given : (choices[0]?.value ?? '')
}

/** The form's copy of a rule the server sent, or of nothing (the starting values). A saved box that cannot be read is where the form starts for that box. */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): InterviewRulesDraft {
  const choices = choicesOf(settings)
  const saved = raw ?? {}
  const word = typeof saved[VISIBILITY_PATH] === 'string' && choices.some((choice) => choice.value === saved[VISIBILITY_PATH]) ? (saved[VISIBILITY_PATH] as string) : visibilityDefault(settings, choices)
  const number = (key: NumberKey): number => whole(saved[key]) ?? numberDefault(settings, key)
  const time = (key: TimeKey): string => clockOf(saved[key]) ?? timeDefault(settings, key)

  return {
    scorecard_visibility: word,
    edit_window_hours: number('edit_window_hours'),
    overdue_after_hours: number('overdue_after_hours'),
    first_after_minutes: number('first_after_minutes'),
    repeat_every_hours: number('repeat_every_hours'),
    max: number('max'),
    window_start: time('window_start'),
    window_end: time('window_end'),
    manual_nudge_hours: number('manual_nudge_hours'),
    guest_access_days: number('guest_access_days'),
    fromDefaults: raw === null,
    listed: listedSettings(settings),
    bounds: numberBounds(settings),
    choices,
  }
}

/** What is sent to the server and compared with what was saved: every listed setting, in the order of the form, and nothing else. */
export function cleanDraft(draft: InterviewRulesDraft): PolicyPayload {
  const out: PolicyPayload = {}

  for (const key of FIELDS) {
    if (draft.listed[key]) out[key] = draft[key]
  }

  return out
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: InterviewRulesDraft, b: InterviewRulesDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** One box changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withNumber(draft: InterviewRulesDraft, key: NumberKey, value: number): InterviewRulesDraft {
  return { ...draft, [key]: value, fromDefaults: false }
}

export function withTime(draft: InterviewRulesDraft, key: TimeKey, value: string): InterviewRulesDraft {
  return { ...draft, [key]: value, fromDefaults: false }
}

/** A word chosen. A word the server did not offer changes nothing. */
export function withVisibility(draft: InterviewRulesDraft, value: string): InterviewRulesDraft {
  if (!draft.choices.some((choice) => choice.value === value)) return draft

  return { ...draft, scorecard_visibility: value, fromDefaults: false }
}

/** "Use these values": the values on screen are the rule, as they are. */
export function acceptDefaults(draft: InterviewRulesDraft): InterviewRulesDraft {
  return { ...draft, fromDefaults: false }
}

/** True while the choice on screen lets people read each other's scorecards before their own is in: the form says what that does to what they write. */
export const isOpenChoice = (draft: InterviewRulesDraft): boolean => draft.listed[VISIBILITY_PATH] && draft.scorecard_visibility === OPEN_CHOICE

// ── What the server's preview says ─────────────────────────────────────────

/** One worked example the server wrote whole: a timetable of one typical interview, in the organisation's own clock. */
export interface InterviewExample {
  key: string
  sentence: string
}

export interface InterviewPreview {
  /** The worked sentences the server sent, in its order, only those that could be read. */
  examples: InterviewExample[]
}

/**
 * The worked examples of a preview, read defensively: an entry the server did not send, or sent without a sentence, is simply not an example. Nothing here works out a time: an example
 * is shown as the server wrote it.
 */
export function readPreview(result: PreviewResult): InterviewPreview {
  const list: unknown = result.person.examples
  const examples: InterviewExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (!isRecord(entry)) continue

      const sentence = typeof entry.sentence === 'string' ? entry.sentence.trim() : ''
      const key = typeof entry.key === 'string' ? entry.key : ''

      if (sentence !== '') examples.push({ key, sentence })
    }
  }

  return { examples }
}
