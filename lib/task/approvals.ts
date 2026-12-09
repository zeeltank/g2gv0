/**
 * The rules behind the Approvals tab of the Task Dashboard (Track AP-LOGIC, 9 Dec 2026, APPROVALS-CONTRACT.md "Pure module").
 *
 * No React and no fetch: the screen holds the state and the service does the calls, this file decides what the state means. The one rule that must never drift is `membership`,
 * which says in which sub-tab a row belongs. It mirrors the back end's `quickFilter` (WorkspaceController) clause for clause, because the sub-tab counts come from the server
 * and the local adjustment after a decision has to land on the numbers the next refetch brings.
 */

import type { ApprovalCounts, ApprovalFilters, ApprovalView, WorkspaceTask } from '@/types/task-management'

export const DEFAULT_APPROVAL_FILTERS: ApprovalFilters = { view: 'pending', employee: '', department: '', q: '', page: 1 }
export const APPROVAL_PAGE_SIZE = 25

/** What the back end treats as an approval (WorkspaceController::APPROVED_VALUES). */
const APPROVED_VALUES = ['approved', '1', 'yes']

const VIEWS: readonly ApprovalView[] = ['pending', 'approved', 'sent_back']
const QUICK: Record<ApprovalView, 'needs_review' | 'approved_review' | 'sent_back'> = { pending: 'needs_review', approved: 'approved_review', sent_back: 'sent_back' }

/* Every key this screen owns is prefixed so it can never collide with the dashboard's own `tab` / `layout` (same idea as the Extensions tab's x_ keys). */
const KEY = { view: 'a_view', employee: 'a_emp', department: 'a_dept', q: 'a_q', page: 'a_page' } as const
const KEY_PREFIX = 'a_'
const MAX_QUERY_LENGTH = 200

/** A user or department id: plain digits, no leading zero, no sign, no fraction. Anything else in an address is somebody's typo. */
const idFrom = (value: string | null) => (value && /^[1-9]\d{0,9}$/.test(value) ? value : '')
const pageFrom = (value: string | null) => {
  if (!value || !/^\d{1,6}$/.test(value)) return 1
  const page = Number(value)
  return page > 1 ? page : 1
}

/**
 * Reads the screen's filters out of a query string (with or without the leading "?"). Anything unrecognised falls back to the default rather than throwing: a stale or
 * hand-edited link must open a working screen.
 */
export function readApprovalFilters(search: string): ApprovalFilters {
  const params = new URLSearchParams(search)
  const view = VIEWS.find((candidate) => candidate === params.get(KEY.view))
  const q = (params.get(KEY.q) ?? '').slice(0, MAX_QUERY_LENGTH)
  return {
    view: view ?? DEFAULT_APPROVAL_FILTERS.view,
    employee: idFrom(params.get(KEY.employee)),
    department: idFrom(params.get(KEY.department)),
    q: q.trim() === '' ? '' : q,
    page: pageFrom(params.get(KEY.page)),
  }
}

/** `currentSearch` with this screen's keys replaced by `f`'s; every other key (the dashboard's `tab`, `layout`...) is left exactly as it was. Defaults are not written. */
export function writeApprovalFilters(f: ApprovalFilters, currentSearch: string): string {
  const params = new URLSearchParams(currentSearch)
  for (const key of Object.values(KEY)) params.delete(key)

  if (f.view !== DEFAULT_APPROVAL_FILTERS.view) params.set(KEY.view, f.view)
  if (f.employee) params.set(KEY.employee, f.employee)
  if (f.department) params.set(KEY.department, f.department)
  if (f.q.trim()) params.set(KEY.q, f.q.slice(0, MAX_QUERY_LENGTH))
  if (Number.isInteger(f.page) && f.page > 1) params.set(KEY.page, String(f.page))
  return params.toString()
}

/** Leaving the tab: every `a_` key goes, so the filters of one visit never colour the next tab's address. The rest is kept as it was. */
export function stripApprovalKeys(search: string): string {
  const params = new URLSearchParams(search)
  for (const key of Array.from(params.keys())) if (key.startsWith(KEY_PREFIX)) params.delete(key)
  return params.toString()
}

/** How many filters are on: employee, department and a search that is not blank (the sub-tab and the page are where you are, not a filter). */
export function countActiveFilters(f: ApprovalFilters): number {
  return (f.employee ? 1 : 0) + (f.department ? 1 : 0) + (f.q.trim() ? 1 : 0)
}

/** The list call for these filters. Every empty filter is left out (not sent as undefined) so an unfiltered call is a plain one. */
export function toWorkspaceParams(f: ApprovalFilters): {
  quick: 'needs_review' | 'approved_review' | 'sent_back'; assigneeId?: string; departmentId?: string; search?: string; page: number; perPage: number; with: 'approvals'
} {
  const search = f.q.trim()
  return {
    quick: QUICK[f.view],
    ...(f.employee ? { assigneeId: f.employee } : {}),
    ...(f.department ? { departmentId: f.department } : {}),
    ...(search ? { search } : {}),
    page: Number.isFinite(f.page) ? Math.max(1, Math.floor(f.page)) : 1,
    perPage: APPROVAL_PAGE_SIZE,
    with: 'approvals',
  }
}

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase()

/**
 * Which sub-tabs a row belongs to, exactly as the back end's `quickFilter` says:
 *  - pending (needs_review): status COMPLETED and approve_status not one of approved / 1 / yes;
 *  - approved (approved_review): approve_status one of approved / 1 / yes, whatever the status;
 *  - sentBack (sent_back): approve_status "rejected".
 * The three can overlap: a task sent back and then finished again is in pending AND sentBack, and the server counts it in both. `approved` (the boolean) is only read when the
 * row carries no decision at all, since the server derives it from `approve_status` anyway.
 */
export function membership(task: Pick<WorkspaceTask, 'status' | 'approve_status'> & { approved?: boolean }): { pending: boolean; approved: boolean; sentBack: boolean } {
  const decision = norm(task.approve_status)
  const approved = APPROVED_VALUES.includes(decision) || (decision === '' && task.approved === true)
  return { pending: norm(task.status) === 'completed' && !approved, approved, sentBack: decision === 'rejected' }
}

/**
 * The sub-tab counts after a decision, moved by what changed in the row rather than guessed from the button pressed: approving the last step is one out of Awaiting and one into
 * Approved, a step of a chain that is not the last moves nothing, an approve on an already approved task moves nothing. A count never goes below zero (the screen may have been
 * out of step with the server). When nothing moved the same object comes back, so the screen does not redraw for nothing.
 */
export function adjustCounts(counts: ApprovalCounts, before: WorkspaceTask, after: WorkspaceTask): ApprovalCounts {
  const was = membership(before)
  const now = membership(after)
  const delta = (from: boolean, to: boolean) => (to ? 1 : 0) - (from ? 1 : 0)
  const pending = delta(was.pending, now.pending)
  const approved = delta(was.approved, now.approved)
  const sentBack = delta(was.sentBack, now.sentBack)
  if (pending === 0 && approved === 0 && sentBack === 0) return counts
  return {
    pending: Math.max(0, counts.pending + pending),
    approved: Math.max(0, counts.approved + approved),
    sentBack: Math.max(0, counts.sentBack + sentBack),
  }
}

/**
 * Puts the row the server sent back where the old one stood: the new fields win, fields the answer does not carry (the long description, say) stay, and the old `source` is kept
 * as it was. Rows that are not the one decided keep their identity. When the id is not on the page the very same array comes back.
 */
export function patchRow(rows: WorkspaceTask[], task: WorkspaceTask): WorkspaceTask[] {
  const index = rows.findIndex((candidate) => candidate.id === task.id)
  if (index < 0) return rows
  const old = rows[index]
  const merged: WorkspaceTask = { ...old, ...task }
  if ('source' in old) merged.source = old.source
  const next = rows.slice()
  next[index] = merged
  return next
}

/**
 * What a decision did to a row, from the row before and after:
 *  - `step`: it is still waiting (a chain has more steps, or it was sent back and finished again and is still unsigned);
 *  - `approved`: it is signed off now (also what an answer of already_approved reads as);
 *  - `sent_back`: it went back into the working pile, or it left the waiting list without being signed.
 * Anything else changed nothing the screen shows, which is a `step`.
 */
export function settleKind(before: WorkspaceTask, after: WorkspaceTask): 'approved' | 'sent_back' | 'step' {
  const now = membership(after)
  if (now.pending) return 'step'
  if (now.approved) return 'approved'
  if (now.sentBack) return 'sent_back'
  return membership(before).pending ? 'sent_back' : 'step'
}

/** A page number that exists: at least 1 and at most the last page (a list with no pages is one empty page). Text that is not a number reads as 1. */
export function clampPage(page: number, lastPage: number): number {
  const last = Number.isFinite(lastPage) ? Math.max(1, Math.floor(lastPage)) : 1
  const wanted = Number.isFinite(page) ? Math.floor(page) : 1
  return Math.min(Math.max(wanted, 1), last)
}

/**
 * Where the cursor goes after a decision on `id`: the next row down that is not settled, else the nearest one above that is not settled, else nothing (the page is done, or
 * the row is not here). The row itself never counts, whether or not it is in `settled` yet.
 */
export function nextFocusId(rows: WorkspaceTask[], settled: ReadonlySet<string>, id: string): string | null {
  const at = rows.findIndex((candidate) => candidate.id === id)
  if (at < 0) return null
  for (let i = at + 1; i < rows.length; i += 1) if (!settled.has(rows[i].id)) return rows[i].id
  for (let i = at - 1; i >= 0; i -= 1) if (!settled.has(rows[i].id)) return rows[i].id
  return null
}

/**
 * Whether a row gets a tick box (and so can be part of "Approve selected"). A flag the back end did not send means allowed: the server still enforces it, so an older back end
 * only costs a refused row, never a hidden one.
 */
export function isSelectable(row: WorkspaceTask, viewer: { can_approve?: boolean } | undefined, busy: ReadonlySet<string>, settled: ReadonlySet<string>): boolean {
  return viewer?.can_approve !== false
    && row.approval?.can_decide !== false
    && membership(row).pending
    && !busy.has(row.id)
    && !settled.has(row.id)
}

/**
 * The ticks that still mean something after the page changed under them: the row is still here, still waiting, not settled, and not a step the viewer cannot decide. A new set
 * comes back; busy rows are not pruned here (their tick stays until the answer comes).
 */
export function pruneSelection(selected: ReadonlySet<string>, rows: WorkspaceTask[], settled: ReadonlySet<string>): Set<string> {
  const byId = new Map(rows.map((row) => [row.id, row] as const))
  const kept = new Set<string>()
  for (const id of selected) {
    const row = byId.get(id)
    if (!row || settled.has(id)) continue
    if (!membership(row).pending || row.approval?.can_decide === false) continue
    kept.add(id)
  }
  return kept
}

const NO_REASON = 'This task could not be approved.'
const UNKNOWN_ANSWER = 'Unexpected answer from the server. Refresh the list to check this task.'

/**
 * The answer to "Approve selected", sorted. A row is `approved` only when the server said ok AND approved; a step of a chain is `steps`; a repeat is `already`; everything
 * else, including an ok with a word this screen does not know, is a failure that stays ticked with its reason (never claim a success that was not read).
 */
export function bulkOutcome(results: Array<{ task_id: string; ok: boolean; outcome: string; reason: string | null }>): {
  approved: string[]; steps: string[]; already: string[]; failed: Array<{ id: string; reason: string }>
} {
  const out = { approved: [] as string[], steps: [] as string[], already: [] as string[], failed: [] as Array<{ id: string; reason: string }> }
  for (const result of results) {
    const id = String(result.task_id)
    if (result.ok && result.outcome === 'approved') out.approved.push(id)
    else if (result.ok && result.outcome === 'step_recorded') out.steps.push(id)
    else if (result.ok && result.outcome === 'already_approved') out.already.push(id)
    else out.failed.push({ id, reason: result.reason?.trim() || (result.ok ? UNKNOWN_ANSWER : NO_REASON) })
  }
  return out
}

type Person = { id: string; name: string }
type Option = { value: string; label: string }

/** "All ..." first, then each list in turn with a person or department once (the first list's name wins), then a selected id that no list knows, named from a row on the page. */
function pickerOptions(allLabel: string, word: string, lists: Person[][], selectedId: string, nameFromRows: (id: string) => string): Option[] {
  const options: Option[] = [{ value: '', label: allLabel }]
  const seen = new Set<string>([''])
  for (const list of lists) {
    for (const item of list) {
      const id = String(item?.id ?? '').trim()
      if (!id || seen.has(id)) continue
      seen.add(id)
      options.push({ value: id, label: String(item.name ?? '').trim() || `${word} #${id}` })
    }
  }
  const selected = selectedId.trim()
  if (selected && !seen.has(selected)) options.push({ value: selected, label: nameFromRows(selected).trim() || `${word} #${selected}` })
  return options
}

/** The Employee picker: the main list, then the people only the fallback knew, and a deactivated person from a shared link stays selected rather than silently vanishing. */
export function employeeOptions(primary: Person[], fallback: Person[], selectedId: string, rows: WorkspaceTask[]): Option[] {
  return pickerOptions('All employees', 'Employee', [primary, fallback], selectedId, (id) => rows.find((row) => row.assignee_id === id)?.assignee ?? '')
}

/** The Department picker, by the same rules. */
export function departmentOptions(primary: Person[], selectedId: string, rows: WorkspaceTask[]): Option[] {
  return pickerOptions('All departments', 'Department', [primary], selectedId, (id) => rows.find((row) => row.department_id === id)?.department ?? '')
}

/** The filters in words, for the empty state and the summary line: department, then employee, then the search. A label the caller does not have reads as the id. */
export function describeApprovalFilters(f: ApprovalFilters, employeeLabel: string, departmentLabel: string): string[] {
  const parts: string[] = []
  if (f.department) parts.push(departmentLabel.trim() || `Department #${f.department}`)
  if (f.employee) parts.push(employeeLabel.trim() || `Employee #${f.employee}`)
  if (f.q.trim()) parts.push(`matching “${f.q.trim()}”`)
  return parts
}

/**
 * The sentence above the tabs, built from the counts: "12 tasks are waiting for approval. 3 were sent back." The filters, when there are any, follow the first sentence
 * ("... for Finance, Ritu Shah."); nothing waiting reads "Nothing is waiting for approval." and the sent-back part appears only when something was sent back.
 */
export function approvalsSummaryLine(counts: ApprovalCounts, filtersText: string): string {
  const waiting = Math.max(0, Math.floor(counts.pending) || 0)
  const sentBack = Math.max(0, Math.floor(counts.sentBack) || 0)
  const first = waiting === 0
    ? `${withFilters('Nothing is waiting for approval', filtersText)}.`
    : `${withFilters(`${waiting} ${waiting === 1 ? 'task is' : 'tasks are'} waiting for approval`, filtersText)}.`
  return sentBack > 0 ? `${first} ${sentBack} ${sentBack === 1 ? 'was' : 'were'} sent back.` : first
}

/** A phrase with the filters in words after it: "... for Finance, Ritu Shah"; a search on its own reads "... matching “invoice”" (never "for matching"). */
export function withFilters(phrase: string, filtersText: string): string {
  const text = filtersText.trim()
  if (!text) return phrase
  return text.startsWith('matching') ? `${phrase} ${text}` : `${phrase} for ${text}`
}
