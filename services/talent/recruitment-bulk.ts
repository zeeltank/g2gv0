/**
 * Bulk actions on candidates: Talent > Recruitment > Candidates, with several people ticked.
 *
 * Backed by hp_erp Docs/talent-management/BULK-ACTIONS-CONTRACT.md. Every answer is `{ status: 1|0, message, data }`; a refusal of the request itself is a 422 with ONE
 * plain sentence in `message` and no field name (the dialogs read the sentence to say which box it is about), and 409 when the database update is not applied yet:
 *
 *   GET  /talent/recruiters                       [{ user_id, name, role }]  who can be a recruiter: names only, no e-mail
 *   GET  /talent/application-tags                 [{ tag, count }]           the organisation's tags, most used first
 *   POST /talent/applications/bulk/recruiter      { application_ids, recruiter_id|null }            -> { updated, skipped: [{ application_id, reason }] }
 *   POST /talent/applications/bulk/tags           { application_ids, add?, remove? }                -> { updated, skipped }
 *   POST /talent/applications/bulk/email          { application_ids, subject, body }                -> { batch_id, counts, mail_open, results, logged }
 *
 * NO SUBJECT IS SENT. The organisation and the person come from the bearer token apiClient adds, as in services/talent/me.ts and offer-templates.ts: there is
 * no `sub_institute_id`, `user_id` or `created_by` in any request here, so nothing can point a request at another organisation. The candidates are named by
 * their application id and nothing else; the server looks every one up inside the caller's organisation.
 *
 * THE LIMITS ARE THE SCREEN'S TO CHECK, BEFORE ANY REQUEST: `limitSentence()` is what the three dialogs call. The server enforces them too, but a person who
 * ticked 230 people should be told in a sentence, not by a 422 after a roster request and a confirm.
 */

import { ApiError, apiClient } from '@/services/core'
import { describeMyTalentFailure } from '@/services/talent/me'
import type { MyTalentFailure } from '@/types/my-talent'

export const RECRUITERS_PATH = '/talent/recruiters'
export const APPLICATION_TAGS_PATH = '/talent/application-tags'
export const BULK_RECRUITER_PATH = '/talent/applications/bulk/recruiter'
export const BULK_TAGS_PATH = '/talent/applications/bulk/tags'
export const BULK_EMAIL_PATH = '/talent/applications/bulk/email'

/** Most candidates one request may carry: an e-mail goes out one by one, so it is the smaller number. */
export const BULK_LIMIT = 200
export const BULK_EMAIL_LIMIT = 50

export const TAG_MAX = 40
/** The most tags one candidate can have; the server leaves a candidate alone, with a reason, when a new tag would be the eleventh. */
export const TAGS_PER_CANDIDATE_MAX = 10
export const EMAIL_SUBJECT_MAX = 150
export const EMAIL_BODY_MAX = 5000

export type BulkKind = 'recruiter' | 'tags' | 'email'

/** A failure in words, and whether the server may already have acted before it failed (a dropped connection or a 500 after the request arrived). */
export type BulkFailure = MyTalentFailure & { unsure: boolean }

export interface BulkRecruiter {
  user_id: number
  name: string
  role: string
}

export interface BulkTag {
  tag: string
  count: number
}

export interface BulkSkip {
  application_id: number
  reason: string
}

/** What an assign or a tag change answers: how many candidates changed, and which were left alone and why. */
export interface BulkChange {
  updated: number
  skipped: BulkSkip[]
}

export type EmailResultKind = 'sent' | 'not_sent' | 'failed'

export interface EmailResult {
  application_id: number
  name: string
  result: EmailResultKind
  reason: string | null
}

export interface EmailOutcome {
  batch_id: string
  counts: { sent: number; not_sent: number; failed: number }
  /** False when the organisation's e-mail is switched off: nothing was sent, whatever the rows say. */
  mail_open: boolean
  /** False when the e-mails went out but the record of them could not be saved (the server says so; an older answer that does not is taken as saved). */
  logged: boolean
  results: EmailResult[]
}

interface Envelope<T> {
  status: number | boolean
  message?: string
  data: T
}

export const TOO_OFTEN_SENTENCE = 'You are doing that too often. Wait a minute and try again.'

/**
 * Turns whatever a call threw into the sentence to print, and says what kind of failure it was. `unsure` is true when the request may have been carried out
 * before it failed: a connection that dropped, or a server error. A 429 (the e-mail route allows six a minute) and every other refusal mean it was not.
 */
export function describeBulkFailure(error: unknown, fallback: string): BulkFailure {
  if (error instanceof ApiError && error.status === 429) return { kind: 'fault', message: TOO_OFTEN_SENTENCE, fields: {}, unsure: false }
  const described = describeMyTalentFailure(error, fallback)
  const unsure = error instanceof ApiError ? error.status >= 500 : error instanceof TypeError
  return { ...described, unsure }
}

function unwrap<T>(response: Envelope<T> | null | undefined): T {
  if (!response || response.status === 0 || response.status === false) {
    throw new Error(response?.message || 'The server did not accept that request.')
  }
  return response.data
}

/* ------------------------------------------------------------------ *
 * The limits, in words
 * ------------------------------------------------------------------ */

export function limitFor(kind: BulkKind): number {
  return kind === 'email' ? BULK_EMAIL_LIMIT : BULK_LIMIT
}

/** "3 candidates", "1 candidate": counts are always said in words. */
export function candidatesIn(count: number): string {
  return `${count} candidate${count === 1 ? '' : 's'}`
}

export const NO_SELECTION_SENTENCE = 'Tick at least one candidate first.'

/** The sentence a selection that is too big is refused with, or null when it fits. Nothing is asked of the server first. */
export function limitSentence(kind: BulkKind, count: number): string | null {
  const limit = limitFor(kind)
  if (count <= limit) return null
  const what = kind === 'email' ? 'An e-mail can go to' : kind === 'tags' ? 'Tags can be changed for' : 'A recruiter can be assigned to'
  return `You chose ${candidatesIn(count)}. ${what} at most ${limit} candidates at a time. Untick ${count - limit} and try again.`
}

/** Why the action cannot start at all: nobody is ticked, or too many are. Null when it can. */
export function selectionSentence(kind: BulkKind, count: number): string | null {
  return count === 0 ? NO_SELECTION_SENTENCE : limitSentence(kind, count)
}

/* ------------------------------------------------------------------ *
 * Tags: the same rule as the server, in the same words
 * ------------------------------------------------------------------ */

/*
 * These are the server's own sentences (hp_erp BulkApplicationService::tagProblem), so a tag refused here reads exactly as it would if the server had refused it.
 * The server counts characters, not bytes, and keeps letters of any script with their marks (Gujarati and Hindi vowel signs are marks), so this does too.
 */
export const TAG_EMPTY_SENTENCE = 'A tag cannot be empty.'
export const TAG_HINT = `Up to ${TAG_MAX} characters: letters, numbers, spaces and - _ / & .`

const firstChars = (tag: string) => Array.from(tag).slice(0, TAG_MAX).join('')
export const tagTooLongSentence = (tag: string) => `The tag "${firstChars(tag)}..." is longer than ${TAG_MAX} characters.`
export const tagCharactersSentence = (tag: string) => `The tag "${firstChars(tag)}" can only contain letters, numbers, spaces and - _ / & .`

const TAG_PATTERN = /^[\p{L}\p{M}\p{N} _\/&.-]+$/u

export type TagCheck = { ok: true; tag: string } | { ok: false; message: string }

/** A tag as the server stores it: trimmed, every run of white space one space. Then 1 to 40 characters; letters, numbers, space and - _ / & . only. */
export function checkTag(raw: string): TagCheck {
  const tag = raw.replace(/\s+/g, ' ').trim()
  if (tag === '') return { ok: false, message: TAG_EMPTY_SENTENCE }
  if (Array.from(tag).length > TAG_MAX) return { ok: false, message: tagTooLongSentence(tag) }
  if (!TAG_PATTERN.test(tag)) return { ok: false, message: tagCharactersSentence(tag) }
  return { ok: true, tag }
}

/** Tags are one tag whatever their capitals: "Strong fit" and "strong FIT" are the same. */
export const sameTag = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/* ------------------------------------------------------------------ *
 * E-mail: the details a message can merge in
 * ------------------------------------------------------------------ */

/** The three details the server merges in per candidate (`CandidateMessageRenderer`); anything else in curly brackets is a 422. */
export const EMAIL_DETAILS: ReadonlyArray<{ key: string; token: string; label: string }> = [
  { key: 'candidate_name', token: '{candidate_name}', label: 'Candidate name' },
  { key: 'position', token: '{position}', label: 'Position' },
  { key: 'company_name', token: '{company_name}', label: 'Company name' },
]

/** What the dialog says when the organisation's e-mail is switched off. The text the person wrote stays in the box. */
export const MAIL_SWITCHED_OFF_SENTENCE = "Your organisation's e-mail is switched off, so nothing was sent."

/* ------------------------------------------------------------------ *
 * Reading the answers: a missing key is an empty list, never a crash
 * ------------------------------------------------------------------ */

const listOf = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null)
const count = (value: unknown): number => Math.max(0, Math.floor(Number(value ?? 0)) || 0)

function toChange(data: { updated?: unknown; skipped?: unknown } | null | undefined): BulkChange {
  return {
    updated: count(data?.updated),
    skipped: listOf(data?.skipped).map((row) => ({ application_id: Number(row.application_id), reason: textOrNull(row.reason) ?? 'It was left as it was.' })),
  }
}

function toResultKind(value: unknown): EmailResultKind {
  return value === 'sent' || value === 'failed' ? value : 'not_sent'
}

function toOutcome(data: Record<string, unknown> | null | undefined): EmailOutcome {
  const results: EmailResult[] = listOf(data?.results).map((row) => ({
    application_id: Number(row.application_id),
    name: textOrNull(row.name) ?? 'A candidate',
    result: toResultKind(row.result),
    reason: textOrNull(row.reason),
  }))
  const tally = (kind: EmailResultKind) => results.filter((row) => row.result === kind).length
  const given = (data?.counts ?? {}) as Record<string, unknown>
  return {
    batch_id: String(data?.batch_id ?? ''),
    counts: {
      sent: given.sent === undefined ? tally('sent') : count(given.sent),
      not_sent: given.not_sent === undefined ? tally('not_sent') : count(given.not_sent),
      failed: given.failed === undefined ? tally('failed') : count(given.failed),
    },
    mail_open: data?.mail_open !== false,
    logged: data?.logged !== false,
    results,
  }
}

/** The application ids a request carries: whole positive numbers, each once, in the order they were ticked. */
export function applicationIdsOf(ids: readonly string[]): number[] {
  const unique: number[] = []
  for (const raw of ids) {
    const id = Number(raw)
    if (!Number.isInteger(id) || id <= 0) throw new Error('A chosen candidate could not be identified.')
    if (!unique.includes(id)) unique.push(id)
  }
  if (unique.length === 0) throw new Error('Choose at least one candidate first.')
  return unique
}

/* ------------------------------------------------------------------ *
 * The calls
 * ------------------------------------------------------------------ */

export const recruitmentBulkService = {
  /** GET /talent/recruiters - the people a candidate can be assigned to. */
  async recruiters(): Promise<BulkRecruiter[]> {
    const response = await apiClient.get<Envelope<Record<string, unknown>[]>>(RECRUITERS_PATH)
    return listOf(unwrap(response)).map((row) => ({
      user_id: Number(row.user_id),
      name: textOrNull(row.name) ?? 'Unnamed',
      role: textOrNull(row.role) ?? 'Recruiter',
    }))
  },

  /** GET /talent/application-tags - what the organisation already uses, most used first. */
  async tags(): Promise<BulkTag[]> {
    const response = await apiClient.get<Envelope<Record<string, unknown>[]>>(APPLICATION_TAGS_PATH)
    return listOf(unwrap(response))
      .map((row) => ({ tag: String(row.tag ?? '').trim(), count: count(row.count) }))
      .filter((row) => row.tag !== '')
  },

  /** POST /talent/applications/bulk/recruiter - `recruiterId` null takes the recruiter off. 422 when that person is not a recruiter of this organisation. */
  async assignRecruiter(ids: readonly string[], recruiterId: number | null): Promise<BulkChange> {
    const response = await apiClient.post<Envelope<{ updated?: unknown; skipped?: unknown } | null>>(BULK_RECRUITER_PATH, {
      application_ids: applicationIdsOf(ids),
      recruiter_id: recruiterId,
    })
    return toChange(unwrap(response))
  },

  /** POST /talent/applications/bulk/tags - `add` and `remove` are sent only when they hold something. */
  async changeTags(ids: readonly string[], change: { add: readonly string[]; remove: readonly string[] }): Promise<BulkChange> {
    const response = await apiClient.post<Envelope<{ updated?: unknown; skipped?: unknown } | null>>(BULK_TAGS_PATH, {
      application_ids: applicationIdsOf(ids),
      ...(change.add.length > 0 ? { add: [...change.add] } : {}),
      ...(change.remove.length > 0 ? { remove: [...change.remove] } : {}),
    })
    return toChange(unwrap(response))
  },

  /**
   * POST /talent/applications/bulk/email - plain text, one candidate at a time. The answer is 200 even when nothing went out (`mail_open: false`, or every
   * candidate has no address); the answer is read, never assumed.
   */
  async sendEmail(ids: readonly string[], message: { subject: string; body: string }): Promise<EmailOutcome> {
    const response = await apiClient.post<Envelope<Record<string, unknown> | null>>(BULK_EMAIL_PATH, {
      application_ids: applicationIdsOf(ids),
      subject: message.subject.trim(),
      body: message.body.trim(),
    })
    return toOutcome(unwrap(response))
  },
}
