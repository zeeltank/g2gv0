/**
 * Master setup: "Probation and notice" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two numbers and nothing else (the server refuses any other key): `probation_months` (1 to 24, or nothing when the organisation writes no default and HR types
 * the dates) and `notice_days` (0 to 365, 30 until the organisation says otherwise). What the server says is wrong with a number comes back as a sentence for its field and is
 * shown under that field, so nothing here limits a number: a 0 or a 400 is sent and refused in the server's words.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting numbers (no probation, 30 days) are the ones everybody already gets, so a form that has not been touched is "the same" as nothing saved and
 * Save would stay off. That would leave an organisation unable to save these values as its own rule, and an exception for a category or a department can only be added after the
 * rule for everyone is saved. So a draft carries `fromDefaults`: true until the person changes a number or says "Use these values", and it counts as a difference.
 */

import { parseDay } from '@/lib/master-setup/dates'
import type { AreaSetting, PolicyPayload, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const PROBATION_NOTICE_KEY = 'people.probation_notice'

export const NOTICE_DAYS_DEFAULT = 30

export interface ProbationNoticeDraft {
  probation_months: number | null
  notice_days: number
  /** Nothing is saved for this group yet: the numbers are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A group the server does not list is not drawn and not sent. */
  listed: { probation: boolean; notice: boolean }
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

/** Which of the two settings the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): ProbationNoticeDraft['listed'] {
  return {
    probation: settings.some((setting) => setting.key === 'probation_months'),
    notice: settings.some((setting) => setting.key === 'notice_days'),
  }
}

/** The notice period a rule starts from: the server's own default when it gives one, else 30. */
export function noticeDefault(settings: readonly AreaSetting[]): number {
  const found = whole(settings.find((setting) => setting.key === 'notice_days')?.default)

  return found !== null && found >= 0 && found <= 365 ? found : NOTICE_DAYS_DEFAULT
}

/** The form's copy of a rule the server sent, or of nothing (the starting numbers). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): ProbationNoticeDraft {
  const listed = listedSettings(settings)
  const start = noticeDefault(settings)

  if (raw === null) return { probation_months: null, notice_days: start, fromDefaults: true, listed }

  return { probation_months: whole(raw.probation_months), notice_days: whole(raw.notice_days) ?? start, fromDefaults: false, listed }
}

/** What is sent to the server and compared with what was saved: the listed settings and nothing else. */
export function cleanDraft(draft: ProbationNoticeDraft): PolicyPayload {
  return {
    ...(draft.listed.probation ? { probation_months: draft.probation_months } : {}),
    ...(draft.listed.notice ? { notice_days: draft.notice_days } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: ProbationNoticeDraft, b: ProbationNoticeDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A number changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withProbationMonths(draft: ProbationNoticeDraft, months: number | null): ProbationNoticeDraft {
  return { ...draft, probation_months: months, fromDefaults: false }
}

export function withNoticeDays(draft: ProbationNoticeDraft, days: number): ProbationNoticeDraft {
  return { ...draft, notice_days: days, fromDefaults: false }
}

/** "Use these values": the numbers on screen are the rule, as they are. */
export function acceptDefaults(draft: ProbationNoticeDraft): ProbationNoticeDraft {
  return { ...draft, fromDefaults: false }
}

/** What the server's preview says one person's probation and notice come to, with anything unreadable left out. */
export interface Example {
  /** The person's name, or null for a typical person. */
  name: string | null
  probation: { months: number | null; joining: string; ends: string | null } | null
  notice: { days: number; noticeDate: string; lastWorkingDay: string } | null
}

const day = (value: unknown): string | null => (typeof value === 'string' && parseDay(value) !== null ? value : null)

/** The two examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a day, is simply not an example. */
export function readExample(result: PreviewResult): Example {
  const source = result.person
  const probation = source.probation
  const notice = source.notice
  const joining = day(probation?.joining)
  const noticeDate = day(notice?.notice_date)
  const lastWorkingDay = day(notice?.last_working_day)
  const days = whole(notice?.days)
  const months = whole(probation?.months)

  return {
    name: source.person?.name ?? null,
    probation: probation && joining ? { months, joining, ends: months === null ? null : day(probation.ends) } : null,
    notice: notice && noticeDate && lastWorkingDay && days !== null ? { days, noticeDate, lastWorkingDay } : null,
  }
}
