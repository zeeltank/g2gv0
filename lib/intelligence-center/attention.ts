/**
 * "Needs your attention": which findings the dashboard card shows, what it says when there are none, and what a task made from a finding says. Pure (no React, no browser, no clock of
 * its own), so every rule is tested without rendering anything.
 *
 * Nothing here counts, sorts or recomputes what the server already decided. The server sorts the findings (severity, then key) and writes the sentence with the figures in it; the card
 * takes the first ones that fit the two rules below and prints the server's own words.
 */
import type { IntelligenceFailure } from '../../services/intelligence/errors'
import type { Insight, InsightAudience, InsightsData, InsightsMeta } from '../../services/intelligence/types'
import { isRole } from '../../types/role'
import { emptyVerdict, emptyWording, evidenceSources, formatAsOf, safeDeepLink, statesOf, suppressedNotice } from './model'

/** How many findings the card shows. */
export const ATTENTION_LIMIT = 5

/** The audiences that are about people or things other than the person looking: the card lists these and never the `self` ones. */
export const MANAGEMENT_AUDIENCES: readonly InsightAudience[] = ['team', 'department', 'organization']

export function isManagementFinding(insight: Pick<Insight, 'audience'>): boolean {
  return insight.audience !== 'self'
}

/**
 * Whether the dashboard draws the card for this role: every role except the plain employee. An employee has no management view (the server gives them the `self` scope, so the card would
 * draw nothing for them) and would only pay a second call to the Intelligence service, which allows 30 a minute for each office address and takes a few seconds. They keep the personal
 * Intelligence widget on their own dashboard instead, and the roles that get the card do not draw that widget, so one Intelligence call is made for each dashboard.
 *
 * A role that is not one of ours (nothing, an empty string, an unknown word) gets no card: it is treated as the plain employee, who is the least that is shown. This is a presentation choice
 * only. What anybody is shown is decided by the server from the token's owner, and the server answers the same whatever this says.
 */
export function showsAttentionCard(role: string | null | undefined): boolean {
  return isRole(role) && role !== 'employee'
}

/**
 * The findings to show, from the service's own list (severity descending, then key).
 *
 *   1. only management findings (`audience` is not `self`);
 *   2. the best finding of EACH detector (the first one in the given order), until `limit` is reached, so the card is not five copies of one thing;
 *   3. if that is fewer than `limit`, the rest of the findings fill the places, again in the given order.
 *
 * The result keeps the order the service gave (so a milder finding is never listed above a more urgent one). Nothing is re-sorted by any other field and nothing is counted again.
 */
export function pickAttention(insights: readonly Insight[], limit: number = ATTENTION_LIMIT): Insight[] {
  const room = Math.max(0, Math.floor(limit))
  const management = insights.filter(isManagementFinding)
  const chosen = new Set<Insight>()
  const detectors = new Set<string>()

  for (const insight of management) {
    if (chosen.size >= room) break
    if (detectors.has(insight.detector)) continue
    detectors.add(insight.detector)
    chosen.add(insight)
  }

  for (const insight of management) {
    if (chosen.size >= room) break
    chosen.add(insight)
  }

  return management.filter((insight) => chosen.has(insight))
}

/**
 * A finding's key without the day it was made on. Every key the server builds ends in `:YYYY-MM-DD`; the rest names the finding itself and stays the same from day to day. A key
 * with no such ending is returned as it is.
 */
export function fingerprint(key: string): string {
  return key.replace(/:\d{4}-\d{2}-\d{2}$/, '')
}

/** What the server will accept as a fingerprint in the lookup (see FindingTasksController): a detector id, a colon, and the rest. */
const LOOKUP_SHAPE = /^[A-Za-z0-9._-]{1,80}:[A-Za-z0-9._:-]{0,160}$/

export function isLookupFingerprint(value: string): boolean {
  return LOOKUP_SHAPE.test(value)
}

/** Where the finding's figures come from, in the server's words: the distinct `source` of its metric evidence, at most two. Empty when the server named none. */
export function headlineSources(insight: Pick<Insight, 'evidence'>): string[] {
  return evidenceSources(insight.evidence).slice(0, 2)
}

/* ── what the card shows ──────────────────────────────────────────────────── */

export type AttentionView =
  | { kind: 'hidden' }
  | { kind: 'rows'; rows: Insight[]; total: number | null; checked: string | null; withheld: string | null }
  | { kind: 'empty'; title: string; detail: string; checked: string | null }

/** "Last checked 30 Dec 2026, 09:30 UTC", from the time the SERVER says it ran the checks; null when it did not say (a time is never made up). */
export function lastChecked(meta: InsightsMeta | undefined): string | null {
  const when = meta?.generated_at
  if (typeof when !== 'string' || when.trim() === '') return null
  const text = formatAsOf(when)
  return text === 'Time not recorded' ? null : `Last checked ${text}`
}

/**
 * What an empty answer means, in the card's words. "Nothing needs your attention right now" is said ONLY when every check that applies ran and found nothing, and nothing was withheld:
 *   - when the server withheld results to protect a small group, that is the whole answer (the same sentence the server sends), never an all-clear;
 *   - when some checks lacked the data to say anything, the card says nothing is flagged and that it is not a full all-clear (the wording of `emptyWording`);
 *   - when the server did not say how many checks ran, it makes no claim either way.
 */
export function attentionEmpty(meta: InsightsMeta | undefined): { title: string; detail: string } {
  const withheld = suppressedNotice(meta)
  if (withheld) return { title: 'Nothing is shown right now', detail: withheld }

  const verdict = emptyVerdict(statesOf(meta))
  const wording = emptyWording(verdict)

  if (verdict === 'all_ok') return { title: 'Nothing needs your attention right now', detail: wording.detail }
  if (verdict === 'mixed') return { title: 'Nothing is flagged right now', detail: wording.detail }

  return wording
}

/** How many findings need a look in all, as the server counted them (`pagination.total`); null when it did not say, so the card never claims a figure it was not given. */
function serverTotal(data: InsightsData): number | null {
  const total = data.pagination?.total
  return typeof total === 'number' && Number.isFinite(total) && total >= 0 ? Math.floor(total) : null
}

/**
 * The card for one answer of `GET /intelligence/insights?severity=attention&per_page=50`:
 *   - nothing at all when no check ran (`detectors_run` is 0), or when the caller's scope is their own and there is no management finding to show;
 *   - the picked rows, when there are any (with the server's note when it withheld some, and the server's own count of all that need a look, so the card can say it shows only some);
 *   - otherwise the honest empty answer.
 */
export function attentionView(data: InsightsData): AttentionView {
  const meta = data.meta
  if (meta?.detectors_run === 0) return { kind: 'hidden' }

  const rows = pickAttention(data.insights ?? [])
  const checked = lastChecked(meta)

  if (rows.length > 0) return { kind: 'rows', rows, total: serverTotal(data), checked, withheld: suppressedNotice(meta) }
  if (meta?.scope === 'self') return { kind: 'hidden' }

  return { kind: 'empty', ...attentionEmpty(meta), checked }
}

/**
 * "Showing 5 of 12 findings that need a look": said only when the server counted more findings than the card shows. Nothing when the counts are equal, when the server counted fewer than
 * are shown (it cannot be, so no line rather than a wrong one) and when it gave no count.
 */
export function showingLine(shown: number, total: number | null): string | null {
  if (total === null || !(total > shown)) return null
  return `Showing ${shown.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} findings that need a look`
}

/** Said in place of the service's "Too many requests" when the request limit refused the call (HTTP 429): what is true, and what to do. */
export const BUSY_SENTENCE = 'Intelligence is busy right now. Try again in a minute.'

/** What the card says for a failed answer: the service's own fixed sentence, except for the request limit, which gets the plain one above. Never a server message. */
export function attentionFailureSentence(failure: Pick<IntelligenceFailure, 'kind' | 'message'>): string {
  return failure.kind === 'rate_limited' ? BUSY_SENTENCE : failure.message
}

/* ── the task made from a finding ─────────────────────────────────────────── */

/** The line that says where a task came from. */
export const TASK_SOURCE_LINE = 'From Needs your attention'

/** The longest title the create route accepts (`task_title` max 255). */
const TITLE_LIMIT = 255

/** A task is due this many days after it is made from a finding. */
export const TASK_DUE_IN_DAYS = 7

/** `YYYY-MM-DD` on the browser's calendar, `days` after `from` (the same local date the Assign Task form prints). */
export function dayAfter(from: Date, days: number): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export interface FindingTaskDraft {
  title: string
  description: string
  dueDate: string
}

/**
 * What the Assign Task form starts with for a finding: the finding's title, the server's suggested action, one line saying where the task came from with the finding's in-app page, and a
 * due date a week away. NOTHING else of the finding goes into the text: no evidence, no record ids, no figure of the finding's coverage. Whatever the server withheld to protect a small group
 * must not come back through a task that anybody can be given.
 */
export function taskDraft(insight: Pick<Insight, 'title' | 'suggested_action' | 'deep_link'>, today: Date): FindingTaskDraft {
  const action = typeof insight.suggested_action === 'string' ? insight.suggested_action.trim() : ''
  const link = safeDeepLink(insight.deep_link)
  const source = link ? `${TASK_SOURCE_LINE}: ${link}` : TASK_SOURCE_LINE

  return {
    title: insight.title.trim().slice(0, TITLE_LIMIT),
    description: action ? `${action}\n\n${source}` : source,
    dueDate: dayAfter(today, TASK_DUE_IN_DAYS),
  }
}

/** A task the server calls COMPLETED (its own word, in capitals) is done; every other state is "created". */
export function isCompleted(status: string | null | undefined): boolean {
  return String(status ?? '').trim().toUpperCase() === 'COMPLETED'
}
