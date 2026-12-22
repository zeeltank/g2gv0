/**
 * Master setup: "Credential reminders" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two things and nothing else (the server refuses any other key): `expiring_days`, how many days before a credential lapses it reads as expiring soon (a whole
 * number from 7 to 365, 90 until the organisation says otherwise), and `reminder_days`, how many days before it lapses people are reminded (one to four whole numbers from 1 to 365,
 * each smaller than the one before, 90, 60 and 30 until the organisation says otherwise). What the server says is wrong with a box (a day that is not smaller than the one above it,
 * a first reminder that is later than the expiring-soon day) comes back as a sentence for its field and is shown under that field, so nothing here limits a number: a 0 or a 500 is
 * sent and refused in the server's words. What the form does decide is how many reminder boxes there are (one to four, the shape the area takes), and where a new box starts.
 *
 * ── NO SECOND WINDOW ────────────────────────────────────────────────────────
 *
 * What a credential reads as, and which reminder it is in, belongs to the server, to the one reader every screen and the daily reminder run use. This file only READS the worked
 * examples the server sends ("with 45 days left a credential is expiring soon and the 60-day reminder applies") and hands them on: nothing here turns a number of days into a state.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting values (90 days, and reminders at 90, 60 and 30) are the ones every credential is already read with, so a form that has not been touched is
 * "the same" as nothing saved and Save would stay off. That would leave an organisation unable to save these values as its own rule. So a draft carries `fromDefaults`: true until
 * the person changes a value or says "Use these values", and it counts as a difference.
 */

import type { AreaSetting, PolicyPayload, PreviewCredentialExample, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const CREDENTIAL_REMINDERS_KEY = 'capability.credential_reminders'

/** The paths the server uses for the two settings (its sentences come back under them; a reminder's own sentence comes back under `reminder_days.0` to `reminder_days.3`). */
export const EXPIRING_PATH = 'expiring_days'
export const REMINDERS_PATH = 'reminder_days'

/** The path of the box of one reminder. */
export const reminderPath = (index: number): string => `${REMINDERS_PATH}.${index}`

/** The fewest and most reminders there are. The area takes one to four. */
export const REMINDERS_MIN = 1
export const REMINDERS_MAX = 4

/** The numbers every credential is read with until an organisation says otherwise. */
export const EXPIRING_DEFAULT = 90
export const REMINDERS_DEFAULT: readonly number[] = [90, 60, 30]

/** The fewest and most days the server takes, where the form starts for the hints. The server decides what is allowed. */
export const EXPIRING_BOUNDS = { min: 7, max: 365 } as const
export const REMINDER_BOUNDS = { min: 1, max: 365 } as const

export interface CredentialRemindersDraft {
  expiring_days: number
  /** One to four numbers, in the order of the boxes. Sent as typed: the server says when they are not each smaller than the one before. */
  reminder_days: number[]
  /** Nothing is saved yet: the values are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { expiring: boolean; reminders: boolean }
  /** The fewest and most days the server says it takes, for the hints. Not sent, not compared. */
  bounds: { expiring: { min: number; max: number }; reminder: { min: number; max: number } }
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

/** A list of whole numbers from what the server sent (a list, or numbers written with commas), or null when it is neither. A member that is not a whole number above 0 is left out. */
function wholeList(value: unknown): number[] | null {
  const parts: unknown[] | null = Array.isArray(value) ? value : typeof value === 'string' && value.trim() !== '' ? value.split(',') : null

  if (parts === null) return null

  const days: number[] = []

  for (const part of parts) {
    const found = whole(part)
    if (found !== null && found > 0) days.push(found)
  }

  return days
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** Which of the boxes the server lists: the expiring-soon day and the reminders. */
export function listedSettings(settings: readonly AreaSetting[]): CredentialRemindersDraft['listed'] {
  return { expiring: settingOf(settings, EXPIRING_PATH) !== undefined, reminders: settingOf(settings, REMINDERS_PATH) !== undefined }
}

function boundsOf(setting: AreaSetting | undefined, fallback: { min: number; max: number }): { min: number; max: number } {
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min > 0 && min <= max ? { min, max } : { min: fallback.min, max: fallback.max }
}

/** The fewest and most days the server says each setting takes, when it says so, else 7 to 365 and 1 to 365. */
export function dayBounds(settings: readonly AreaSetting[]): CredentialRemindersDraft['bounds'] {
  return { expiring: boundsOf(settingOf(settings, EXPIRING_PATH), EXPIRING_BOUNDS), reminder: boundsOf(settingOf(settings, REMINDERS_PATH), REMINDER_BOUNDS) }
}

/** The expiring-soon day a rule starts from: the server's own default when it gives a whole number above 0, else 90. */
export function expiringDefault(settings: readonly AreaSetting[]): number {
  const found = whole(settingOf(settings, EXPIRING_PATH)?.default)

  return found !== null && found > 0 ? found : EXPIRING_DEFAULT
}

/** The reminder days a rule starts from: the server's own default when it gives one to four whole numbers, else 90, 60 and 30. */
export function remindersDefault(settings: readonly AreaSetting[]): number[] {
  const found = wholeList(settingOf(settings, REMINDERS_PATH)?.default)

  return found !== null && found.length >= REMINDERS_MIN && found.length <= REMINDERS_MAX ? found : [...REMINDERS_DEFAULT]
}

/** The reminder days of a saved rule, whatever shape surrounds them, or null when it holds none that can be read. */
function savedReminders(raw: PolicyPayload): number[] | null {
  const found = wholeList(raw.reminder_days)

  return found !== null && found.length >= REMINDERS_MIN ? found.slice(0, REMINDERS_MAX) : null
}

/** The form's copy of a rule the server sent, or of nothing (the starting values). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): CredentialRemindersDraft {
  const listed = listedSettings(settings)
  const bounds = dayBounds(settings)
  const expiring = expiringDefault(settings)
  const reminders = remindersDefault(settings)

  if (raw === null) return { expiring_days: expiring, reminder_days: reminders, fromDefaults: true, listed, bounds }

  return { expiring_days: whole(raw.expiring_days) ?? expiring, reminder_days: savedReminders(raw) ?? reminders, fromDefaults: false, listed, bounds }
}

/** What is sent to the server and compared with what was saved: the listed settings and nothing else. */
export function cleanDraft(draft: CredentialRemindersDraft): PolicyPayload {
  return {
    ...(draft.listed.expiring ? { expiring_days: draft.expiring_days } : {}),
    ...(draft.listed.reminders ? { reminder_days: [...draft.reminder_days] } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: CredentialRemindersDraft, b: CredentialRemindersDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** The expiring-soon day changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withExpiring(draft: CredentialRemindersDraft, days: number): CredentialRemindersDraft {
  return { ...draft, expiring_days: days, fromDefaults: false }
}

/** One reminder's day changed; a box that is not there changes nothing. */
export function withReminder(draft: CredentialRemindersDraft, index: number, days: number): CredentialRemindersDraft {
  if (!Number.isInteger(index) || index < 0 || index >= draft.reminder_days.length) return draft

  return { ...draft, reminder_days: draft.reminder_days.map((current, at) => (at === index ? days : current)), fromDefaults: false }
}

/**
 * Where a new reminder box starts: half of the last day (30 gives 15), never below 1, so it is the next one down and not a copy of the last. It is only where the box starts; the
 * person types the day they want and the server says when the days are not each smaller than the one before.
 */
export function nextReminderDay(days: readonly number[]): number {
  const last = days[days.length - 1]

  return last === undefined || last < 2 ? 1 : Math.max(1, Math.floor(last / 2))
}

/** True while another reminder can be added: there are fewer than four. */
export const canAddReminder = (draft: CredentialRemindersDraft): boolean => draft.reminder_days.length < REMINDERS_MAX

/** True while a reminder can be removed: there is more than one. */
export const canRemoveReminder = (draft: CredentialRemindersDraft): boolean => draft.reminder_days.length > REMINDERS_MIN

/** A reminder is added at the end. At four it adds nothing. */
export function addReminder(draft: CredentialRemindersDraft): CredentialRemindersDraft {
  if (!canAddReminder(draft)) return draft

  return { ...draft, reminder_days: [...draft.reminder_days, nextReminderDay(draft.reminder_days)], fromDefaults: false }
}

/** One reminder is taken out and the others keep their order. With one left, or a box that is not there, it takes out nothing. */
export function removeReminder(draft: CredentialRemindersDraft, index: number): CredentialRemindersDraft {
  if (!canRemoveReminder(draft) || !Number.isInteger(index) || index < 0 || index >= draft.reminder_days.length) return draft

  return { ...draft, reminder_days: draft.reminder_days.filter((_, at) => at !== index), fromDefaults: false }
}

/** "Use these values": the values on screen are the rule, as they are. */
export function acceptDefaults(draft: CredentialRemindersDraft): CredentialRemindersDraft {
  return { ...draft, fromDefaults: false }
}

// ── What the server's preview says ─────────────────────────────────────────

export interface CredentialExamples {
  /** The worked examples the server sent, in its order, only those that could be read. */
  examples: PreviewCredentialExample[]
}

/**
 * The examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a number of days left and a state, is simply not an example. A
 * `reminder` that is not a whole number above 0 is "no reminder applies".
 */
export function readPreview(result: PreviewResult): CredentialExamples {
  const source = result.person
  const list: unknown = source.examples
  const examples: PreviewCredentialExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) continue

      const row = entry as Record<string, unknown>
      const daysLeft = whole(row.days_left)
      const state = typeof row.state === 'string' ? row.state.trim() : ''
      const reminder = whole(row.reminder)

      if (daysLeft === null || state === '') continue

      examples.push({ days_left: daysLeft, state, reminder: reminder !== null && reminder > 0 ? reminder : null })
    }
  }

  return { examples }
}
