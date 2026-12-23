/**
 * Master setup: "Task priorities and deadlines" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores the working day (`work_start`, `work_end`, both `HH:MM`) and, for each of the four priorities, the working hours a task of that priority is meant to take
 * (`sla_hours`, or nothing: "no automatic due time"). The server refuses any other key and says in its own words what is wrong with a box (a closing time that is not after
 * the opening time, a number of hours outside 1 to 720), so nothing here limits a value: a 0 or a 1000 is sent and refused in the server's sentence, shown under its box.
 *
 * ── NO SECOND CLOCK ─────────────────────────────────────────────────────────
 *
 * The due date of a task is worked out on the server (weekly offs, holidays and the half days are read there). This file only READS what the server worked out and turns it into
 * words: nothing here adds hours to a time.
 *
 * ── THE SWITCH FOR SUPPORT TICKETS ──────────────────────────────────────────
 *
 * One more setting, `tickets_working_hours`, a yes or no: the response time of a support ticket is counted in the same working hours (the owner's answer covers Task and Support).
 * Like every other box it is drawn and sent only when the server lists it, so a screen that is newer than its server is the screen it always was. The draft holds it as `tickets`,
 * a member that is there only when the server lists the switch, and a no is sent as `false` (the server does not store a no). The ticket example of the preview is read the same way as
 * the task examples: the due time is only ever what the server sent.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting values (09:00 to 18:00, no hours for any priority) are the ones everybody already gets, so a form that has not been touched is "the same" as
 * nothing saved and Save would stay off. That would leave an organisation unable to save these values as its own rule, and an exception for a department or a person can only be
 * added after the rule for everyone is saved. So a draft carries `fromDefaults`: true until the person changes a value or says "Use these values", and it counts as a difference.
 */

import { parseDay } from '@/lib/master-setup/dates'
import type { AreaSetting, PolicyPayload, PreviewResult, TaskSlaLevel } from '@/types/master-setup'

/** The key the server gives this area. */
export const TASK_SLA_KEY = 'task.priority_sla'

/** The four levels, Urgent first. Fixed: the organisation writes hours for them, not names or an order. */
export const TASK_SLA_LEVELS: readonly TaskSlaLevel[] = ['urgent', 'high', 'medium', 'low']

export const WORK_START_DEFAULT = '09:00'
export const WORK_END_DEFAULT = '18:00'

/** The key of the switch for support tickets, as the server lists it. */
export const TICKETS_KEY = 'tickets_working_hours'

export interface TaskSlaDraft {
  work_start: string
  work_end: string
  /** Working hours to finish a task of each level, or null for "no automatic due time". */
  levels: Record<TaskSlaLevel, number | null>
  /** The response time of a support ticket is counted in working hours only. There only when the server lists the switch. */
  tickets?: boolean
  /** Nothing is saved yet: the values are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { start: boolean; end: boolean; levels: Record<TaskSlaLevel, boolean>; tickets?: boolean }
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/

/** `HH:MM` from `HH:MM` or `HH:MM:SS`, or null when it is not a time of day. */
export function clockOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const found = CLOCK.exec(value.trim())

  return found ? `${found[1]}:${found[2]}` : null
}

const levelPath = (level: TaskSlaLevel) => `levels.${level}.sla_hours`

/** Which of the boxes the server lists: the two times of the working day, the hours of each level and, when it has one, the switch for support tickets. */
export function listedSettings(settings: readonly AreaSetting[]): TaskSlaDraft['listed'] {
  const has = (key: string) => settings.some((setting) => setting.key === key)

  return {
    start: has('work_start'),
    end: has('work_end'),
    levels: { urgent: has(levelPath('urgent')), high: has(levelPath('high')), medium: has(levelPath('medium')), low: has(levelPath('low')) },
    ...(has(TICKETS_KEY) ? { tickets: true } : {}),
  }
}

/** True when the server lists at least one of the four levels. */
export function anyLevelListed(listed: TaskSlaDraft['listed']): boolean {
  return TASK_SLA_LEVELS.some((level) => listed.levels[level])
}

/** The time a working day starts from: the server's own default when it gives a time, else 09:00 (and 18:00 for the end). */
export function workDefault(settings: readonly AreaSetting[], key: 'work_start' | 'work_end'): string {
  const fallback = key === 'work_start' ? WORK_START_DEFAULT : WORK_END_DEFAULT

  return clockOf(settings.find((setting) => setting.key === key)?.default) ?? fallback
}

/** The hours the rule of one level holds in a saved rule: `levels.<level>.sla_hours`, whatever shape surrounds it. */
function hoursOf(raw: PolicyPayload, level: TaskSlaLevel): number | null {
  const levels = raw.levels

  if (typeof levels !== 'object' || levels === null) return null

  const one = (levels as Record<string, unknown>)[level]

  if (typeof one !== 'object' || one === null) return null

  return whole((one as Record<string, unknown>).sla_hours)
}

/** The form's copy of a rule the server sent, or of nothing (the starting values). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): TaskSlaDraft {
  const listed = listedSettings(settings)
  const start = workDefault(settings, 'work_start')
  const end = workDefault(settings, 'work_end')
  const none: Record<TaskSlaLevel, number | null> = { urgent: null, high: null, medium: null, low: null }

  if (raw === null) return { work_start: start, work_end: end, levels: none, ...(listed.tickets ? { tickets: false } : {}), fromDefaults: true, listed }

  return {
    work_start: clockOf(raw.work_start) ?? start,
    work_end: clockOf(raw.work_end) ?? end,
    levels: { urgent: hoursOf(raw, 'urgent'), high: hoursOf(raw, 'high'), medium: hoursOf(raw, 'medium'), low: hoursOf(raw, 'low') },
    // only a real yes is yes: a rule saved before the switch existed, or with a no, has none
    ...(listed.tickets ? { tickets: raw[TICKETS_KEY] === true } : {}),
    fromDefaults: false,
    listed,
  }
}

/** What is sent to the server and compared with what was saved: the listed settings and nothing else, the levels in their fixed order, the switch last. */
export function cleanDraft(draft: TaskSlaDraft): PolicyPayload {
  const levels: Record<string, { sla_hours: number | null }> = {}

  for (const level of TASK_SLA_LEVELS) {
    if (draft.listed.levels[level]) levels[level] = { sla_hours: draft.levels[level] }
  }

  return {
    ...(draft.listed.start ? { work_start: draft.work_start } : {}),
    ...(draft.listed.end ? { work_end: draft.work_end } : {}),
    ...(anyLevelListed(draft.listed) ? { levels } : {}),
    ...(draft.listed.tickets ? { [TICKETS_KEY]: draft.tickets === true } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: TaskSlaDraft, b: TaskSlaDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A value changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withWorkStart(draft: TaskSlaDraft, time: string): TaskSlaDraft {
  return { ...draft, work_start: time, fromDefaults: false }
}

export function withWorkEnd(draft: TaskSlaDraft, time: string): TaskSlaDraft {
  return { ...draft, work_end: time, fromDefaults: false }
}

export function withHours(draft: TaskSlaDraft, level: TaskSlaLevel, hours: number | null): TaskSlaDraft {
  return { ...draft, levels: { ...draft.levels, [level]: hours }, fromDefaults: false }
}

/** The switch for support tickets was turned on or off. */
export function withTickets(draft: TaskSlaDraft, on: boolean): TaskSlaDraft {
  return { ...draft, tickets: on, fromDefaults: false }
}

/** "Use these values": the values on screen are the rule, as they are. */
export function acceptDefaults(draft: TaskSlaDraft): TaskSlaDraft {
  return { ...draft, fromDefaults: false }
}

// ── What the server's preview says ─────────────────────────────────────────

/** A day and a time of day as the server sent them: `Y-m-d` and `HH:MM`. */
export interface Stamp {
  day: string
  time: string
}

const STAMP = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/

/** A `Y-m-d H:i` the server sent, or null when it is not a day and a time. */
export function readStamp(value: unknown): Stamp | null {
  if (typeof value !== 'string') return null
  const found = STAMP.exec(value.trim())

  return found && parseDay(found[1]) !== null ? { day: found[1], time: `${found[2]}:${found[3]}` } : null
}

/** One worked example: a task of this priority, made at one time and due at another. */
export interface SlaExample {
  level: string
  /** The priority's name as the server writes it ("Urgent"). */
  name: string
  hours: number
  made: Stamp
  due: Stamp
}

export interface SlaExamples {
  /** The person's name, or null for a typical person. */
  person: string | null
  /** The working day the examples were worked out with, or null when the server did not say. */
  work: { start: string; end: string } | null
  /** Only the levels that have hours and whose made and due times could be read. A level with no hours has no example: the server's own sentence says so. */
  examples: SlaExample[]
}

/** The examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a day and a time, is simply not an example. */
export function readExamples(result: PreviewResult): SlaExamples {
  const source = result.person
  const start = clockOf(source.work?.start)
  const end = clockOf(source.work?.end)
  const list: unknown = source.examples
  const examples: SlaExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) continue

      const row = entry as Record<string, unknown>
      const hours = whole(row.sla_hours)
      const made = readStamp(row.made)
      const due = readStamp(row.due)
      const name = typeof row.name === 'string' ? row.name.trim() : ''

      if (hours === null || made === null || due === null || name === '') continue

      examples.push({ level: typeof row.level === 'string' ? row.level : name.toLowerCase(), name, hours, made, due })
    }
  }

  return { person: source.person?.name ?? null, work: start !== null && end !== null ? { start, end } : null, examples }
}

/** A number above zero from what the server sent (a number or numeric text), or null. */
function above0(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN

  return Number.isFinite(n) && n > 0 ? n : null
}

/** The worked example of a support ticket: made at one time and due at another, with an example response time. */
export interface TicketExample {
  /** True when the server counted the response in working hours (the switch as it stood on screen), false for the plain clock. */
  workingHours: boolean
  /** The example's response time, in hours. */
  hours: number
  made: Stamp
  due: Stamp
}

/**
 * The ticket example of a preview, read defensively: a member the server did not send (a server that has no switch, or a calendar with no working day), or sent in a shape that is not a
 * response time and two days with times, is simply not an example. Like the task examples, the due time is only ever what the server sent.
 */
export function readTicketExample(result: PreviewResult): TicketExample | null {
  const entry: unknown = result.person.ticket

  if (typeof entry !== 'object' || entry === null) return null

  const row = entry as Record<string, unknown>
  const hours = above0(row.response_hours)
  const made = readStamp(row.made)
  const due = readStamp(row.due)

  if (hours === null || made === null || due === null) return null

  return { workingHours: row.working_hours === true, hours, made, due }
}

// ── Words for a day and a time ─────────────────────────────────────────────

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const DAY_MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** "Mon 4 Jan", with the year when it is not the year of `today` ("Tue 5 Jan 2027"). An unreadable day comes back as it was given. */
export function dayText(value: string, today?: string | null): string {
  const day = parseDay(value)
  if (!day) return value

  const date = new Date(Date.UTC(day.y, day.m - 1, day.d))
  const here = parseDay(today)

  return `${WEEKDAY.format(date)} ${(here && here.y === day.y ? DAY_MONTH : DAY_MONTH_YEAR).format(date)}`
}

/** "4:00 PM" for "16:00", "12:00 AM" for "00:00". An unreadable time comes back as it was given. */
export function clockText(value: string): string {
  const time = clockOf(value)
  if (time === null) return value

  const hour = Number(time.slice(0, 2))

  return `${hour % 12 === 0 ? 12 : hour % 12}:${time.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`
}
