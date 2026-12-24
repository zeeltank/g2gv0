/**
 * Master setup: "Outreach limits" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores four things and nothing else (the server refuses any other key, and every key is always sent): `daily_cap`, the most messages the organisation sends in a day (a
 * whole number from 1 to 10000, or empty for the system's own number), `weekly_per_contact`, the most messages one contact may get in 7 days (a whole number from 1 to 50, or empty for
 * no limit), and the quiet hours `quiet_from` and `quiet_to` (both `HH:MM` on the organisation's own clock, or both empty for no quiet hours; the window may go past midnight, like
 * 21:00 to 08:00). An empty box is a CHOICE here, not a gap, and it is what a new organisation starts from: until something is saved the mailers behave as they always did. What the
 * server says is wrong with a box (0 messages, 51 per contact, one time without the other, the same time twice) comes back as a sentence for its box and is shown under it, so nothing
 * here limits a value: a 0 or a 10001 is sent and refused in the server's words.
 *
 * ── NO SECOND CLOCK ─────────────────────────────────────────────────────────
 *
 * Whether a message may go at a given time of day, and for how long it is held back, belongs to the server, to the one reader the mailers and this preview both use. This file only
 * READS the five worked times the server sends ("at 21:00 a message is held back, and the quiet hours end at 08:00") and hands them on: nothing here asks whether a time is inside a
 * window, and the hour a message waits until is the end of the window the server sent.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save every box is empty, which is what everybody already gets, so a form that has not been touched is "the same" as nothing saved and Save stays off. A draft
 * carries `fromDefaults`: true until the person changes a box or starts from an example, and it counts as a difference. The owner's own numbers (2 messages a contact, quiet from
 * 9:00 PM to 8:00 AM) are NOT a default: they are the server's example, `detail.presets`, one click away, and nothing is saved until the person presses Save.
 */

import { clockOf, readStamp } from '@/lib/master-setup/task-sla'
import type { AreaSetting, PolicyPayload, PolicyPreset, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const OUTREACH_LIMITS_KEY = 'crm.outreach_limits'

/** The paths the server uses for the four settings (its sentences come back under them). */
export const DAILY_PATH = 'daily_cap'
export const PER_CONTACT_PATH = 'weekly_per_contact'
export const QUIET_FROM_PATH = 'quiet_from'
export const QUIET_TO_PATH = 'quiet_to'

/** What the server takes, where the form starts for the hints. The server decides what is allowed. */
export const DAILY_BOUNDS = { min: 1, max: 10000 } as const
export const PER_CONTACT_BOUNDS = { min: 1, max: 50 } as const

/** The code the server gives a message that is held back by the quiet hours. */
export const QUIET_CODE = 'quiet_hours'

export interface OutreachLimitsDraft {
  /** The most messages in a day, or null for the system's own number. */
  daily_cap: number | null
  /** The most messages one contact may get in 7 days, or null for no limit. */
  weekly_per_contact: number | null
  /** The quiet hours start, `HH:MM`, or null. Sent as it is: the server says when only one of the two times is there. */
  quiet_from: string | null
  /** The quiet hours end, `HH:MM`, or null. */
  quiet_to: string | null
  /** Nothing is saved yet: empty boxes are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. The two times are one window: both are listed or neither is drawn. */
  listed: { daily: boolean; contact: boolean; quiet: boolean }
  /** The fewest and most the server says each number takes, for the hints. Not sent, not compared. */
  bounds: { daily: { min: number; max: number }; contact: { min: number; max: number } }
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

/** Which of the boxes the server lists. The quiet hours are one window: they are drawn only when the server lists both times. */
export function listedSettings(settings: readonly AreaSetting[]): OutreachLimitsDraft['listed'] {
  const has = (key: string) => settingOf(settings, key) !== undefined

  return { daily: has(DAILY_PATH), contact: has(PER_CONTACT_PATH), quiet: has(QUIET_FROM_PATH) && has(QUIET_TO_PATH) }
}

/** True when the server lists at least one box the form can draw. */
export function anyListed(listed: OutreachLimitsDraft['listed']): boolean {
  return listed.daily || listed.contact || listed.quiet
}

function boundsOf(setting: AreaSetting | undefined, fallback: { min: number; max: number }): { min: number; max: number } {
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min > 0 && min <= max ? { min, max } : { min: fallback.min, max: fallback.max }
}

/** The fewest and most each number takes, when the server says so, else 1 to 10000 and 1 to 50. */
export function numberBounds(settings: readonly AreaSetting[]): OutreachLimitsDraft['bounds'] {
  return { daily: boundsOf(settingOf(settings, DAILY_PATH), DAILY_BOUNDS), contact: boundsOf(settingOf(settings, PER_CONTACT_PATH), PER_CONTACT_BOUNDS) }
}

/** The form's copy of a rule the server sent, or of nothing (every box empty). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): OutreachLimitsDraft {
  const listed = listedSettings(settings)
  const bounds = numberBounds(settings)

  if (raw === null) return { daily_cap: null, weekly_per_contact: null, quiet_from: null, quiet_to: null, fromDefaults: true, listed, bounds }

  return {
    daily_cap: whole(raw[DAILY_PATH]),
    weekly_per_contact: whole(raw[PER_CONTACT_PATH]),
    quiet_from: clockOf(raw[QUIET_FROM_PATH]),
    quiet_to: clockOf(raw[QUIET_TO_PATH]),
    fromDefaults: false,
    listed,
    bounds,
  }
}

/** What is sent to the server and compared with what was saved: every listed setting, the empty ones as null, in the order of the form. */
export function cleanDraft(draft: OutreachLimitsDraft): PolicyPayload {
  return {
    ...(draft.listed.daily ? { [DAILY_PATH]: draft.daily_cap } : {}),
    ...(draft.listed.contact ? { [PER_CONTACT_PATH]: draft.weekly_per_contact } : {}),
    ...(draft.listed.quiet ? { [QUIET_FROM_PATH]: draft.quiet_from, [QUIET_TO_PATH]: draft.quiet_to } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: OutreachLimitsDraft, b: OutreachLimitsDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A box changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withDaily(draft: OutreachLimitsDraft, count: number | null): OutreachLimitsDraft {
  return { ...draft, daily_cap: count, fromDefaults: false }
}

export function withPerContact(draft: OutreachLimitsDraft, count: number | null): OutreachLimitsDraft {
  return { ...draft, weekly_per_contact: count, fromDefaults: false }
}

export function withQuietFrom(draft: OutreachLimitsDraft, time: string | null): OutreachLimitsDraft {
  return { ...draft, quiet_from: time, fromDefaults: false }
}

export function withQuietTo(draft: OutreachLimitsDraft, time: string | null): OutreachLimitsDraft {
  return { ...draft, quiet_to: time, fromDefaults: false }
}

/** True while either quiet-hours box holds a time. */
export const hasQuiet = (draft: OutreachLimitsDraft): boolean => draft.quiet_from !== null || draft.quiet_to !== null

/** "Clear": both times are emptied together, which is "no quiet hours". */
export function clearQuiet(draft: OutreachLimitsDraft): OutreachLimitsDraft {
  return { ...draft, quiet_from: null, quiet_to: null, fromDefaults: false }
}

/**
 * "Start from an example": what the server's example sets goes into the boxes, and a box the example leaves empty is left as it is (the owner's example says "the daily limit stays as it
 * is", which is only true if a daily number the person already typed is not wiped). The two times come together or not at all. Nothing is saved: the person checks the boxes, then saves.
 * A box the server does not list is not touched. When the example would change no box, the same draft comes back: nothing was chosen.
 */
export function applyPreset(draft: OutreachLimitsDraft, preset: PolicyPreset): OutreachLimitsDraft {
  const rules: Record<string, unknown> = isRecord(preset.rules) ? preset.rules : {}
  const daily = whole(rules[DAILY_PATH])
  const contact = whole(rules[PER_CONTACT_PATH])
  const from = clockOf(rules[QUIET_FROM_PATH])
  const to = clockOf(rules[QUIET_TO_PATH])
  const both = from !== null && to !== null

  const next: OutreachLimitsDraft = {
    ...draft,
    daily_cap: draft.listed.daily && daily !== null ? daily : draft.daily_cap,
    weekly_per_contact: draft.listed.contact && contact !== null ? contact : draft.weekly_per_contact,
    quiet_from: draft.listed.quiet && both ? from : draft.quiet_from,
    quiet_to: draft.listed.quiet && both ? to : draft.quiet_to,
    fromDefaults: false,
  }

  return JSON.stringify(cleanDraft(next)) === JSON.stringify(cleanDraft(draft)) ? draft : next
}

// ── What the server's preview says ─────────────────────────────────────────

/** One of the server's worked times: a message at `time` (`HH:MM`, the organisation's own clock) is `held` back, or may go. `code` is the reason the server gave. */
export interface OutreachExample {
  time: string
  held: boolean
  code: string | null
}

export interface OutreachPreview {
  /** The quiet hours the rule on screen comes to, or null for none. */
  quiet: { from: string; to: string } | null
  /** The worked times the server sent, in its order, only those that could be read. */
  examples: OutreachExample[]
}

function readQuiet(value: unknown): OutreachPreview['quiet'] {
  if (!isRecord(value)) return null

  const from = clockOf(value.from)
  const to = clockOf(value.to)

  return from !== null && to !== null ? { from, to } : null
}

/**
 * The quiet hours and the worked times of a preview, read defensively: a member the server did not send, or sent in a shape that is not a time of day and a yes or no, is simply not an
 * example. Nothing here works out whether a time is quiet: an example is held back only when the server says it is.
 */
export function readPreview(result: PreviewResult): OutreachPreview {
  const source = result.person
  const list: unknown = source.examples
  const examples: OutreachExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (!isRecord(entry)) continue

      const stamp = readStamp(entry.at)
      const code = typeof entry.code === 'string' && entry.code.trim() !== '' ? entry.code.trim() : null

      if (stamp === null || typeof entry.allowed !== 'boolean') continue

      examples.push({ time: stamp.time, held: !entry.allowed, code })
    }
  }

  return { quiet: readQuiet(source.quiet), examples }
}

/**
 * The time a held-back example waits until: the end of the quiet hours the server sent, when the server says the quiet hours are what hold it back. Null for a time that may go, for
 * another reason, or when the server did not say where the quiet hours end.
 */
export function heldUntil(preview: OutreachPreview, example: OutreachExample): string | null {
  return example.held && example.code === QUIET_CODE && preview.quiet !== null ? preview.quiet.to : null
}

/**
 * True when the worked times tell a person something: there are quiet hours, or at least one time is held back. With no quiet hours and every time free, five lines that all say "can be
 * sent" would only repeat the sentence above them ("Messages can be sent at any hour of the day.").
 */
export function showsExamples(preview: OutreachPreview): boolean {
  return preview.examples.length > 0 && (preview.quiet !== null || preview.examples.some((example) => example.held))
}
