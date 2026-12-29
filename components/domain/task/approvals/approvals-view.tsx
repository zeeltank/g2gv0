'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  APPROVAL_PAGE_SIZE, DEFAULT_APPROVAL_FILTERS, adjustCounts, approvalsSummaryLine, bulkOutcome, clampPage, countActiveFilters, departmentOptions, describeApprovalFilters,
  employeeOptions, isSelectable, nextFocusId, patchRow, pruneSelection, readApprovalFilters, settleKind, toWorkspaceParams, withFilters, writeApprovalFilters,
} from '@/lib/task/approvals'
import { taskService } from '@/services/task'
import type { ApprovalCounts, ApprovalFilters, ApprovalOutcome, ApprovalView, ProjectOptions, WorkspaceResponse, WorkspaceTask } from '@/types/task-management'
import { ApprovalFilterBar } from './approval-filters'
import { ApprovalRow, ledgerColumns } from './approval-row'
import { bulkNotice, decisionAnnouncement } from './approval-text'
import type { DecisionApplied, DecisionResult, DecisionState, SettledKind } from './approval-types'
import { ApprovalAgentStrip } from './approval-agent-strip'
import { ApprovalsBulkBar } from './approvals-bulk-bar'

const TAB_LABELS: Record<ApprovalView, string> = { pending: 'Awaiting approval', approved: 'Approved', sent_back: 'Sent back' }
const VIEW_PHRASE: Record<ApprovalView, string> = { pending: 'waiting for approval', approved: 'approved', sent_back: 'sent back' }
const EMPTY_PAGINATION = { current_page: 1, last_page: 1, per_page: APPROVAL_PAGE_SIZE, total: 0 }

type RowError = { text: string; conflict: boolean }
type Notice = { text: string; failures: Array<{ title: string; reason: string }> }

/** The counts the server sent: its own three numbers under the filters, or (an older back end) the unfiltered ones the dashboard already had. */
function countsFrom(data: WorkspaceResponse['data']): ApprovalCounts {
  const own = data.summary.approvals
  return own
    ? { pending: own.needs_review, approved: own.approved_review, sentBack: own.sent_back }
    : { pending: data.summary.pending_review, approved: data.summary.quick.approved_review, sentBack: data.summary.quick.sent_back }
}

export interface ApprovalsViewProps {
  onOpen: (task: WorkspaceTask) => void
  /** One decision, through the dashboard's single path (the task panel uses the same one). The answer is also announced to `subscribe`rs. */
  decide: (task: WorkspaceTask, decision: 'approve' | 'reject', remarks?: string) => Promise<DecisionResult>
  /** Sending back needs a reason, so the dashboard opens its dialog for it. */
  onSendBack: (task: WorkspaceTask) => void
  /** Hears every single decision, wherever it was made (a row, the task panel, the send-back dialog). Returns the way to stop listening. */
  subscribe: (listener: (event: DecisionApplied) => void) => () => void
  /** Tells the dashboard what "Approve selected" changed, so its own list and numbers follow. */
  onBulkDecided: (events: DecisionApplied[]) => void
}

/**
 * THE APPROVALS QUEUE: employee and department filters, three sub-tabs, one decision at a time or a small batch - and a decision never reloads the list.
 *
 * WHY IT DOES NOT FLASH. The old screen answered every Approve by bumping a reload counter that re-ran the fetch with a spinner, so every card unmounted, the page collapsed
 * to a spinner, scroll and focus were lost and the page number was only kept by luck. Here the answer carries the row the server read back; the row is patched IN PLACE and
 * stays where it is ("settled rows are sticky") until the page, a filter or the sub-tab changes, or "Refresh list" is pressed. The three counts move by what changed in the
 * row (lib/task/approvals.ts), the cursor moves to the next undecided row, and a polite live region says what happened. Filters, search and page are in the URL.
 *
 * A fetch that started before a decision comes back after it: its copy of a settled row is the old one, so settled rows are laid over the answer, never the other way round.
 */
export function ApprovalsView({ onOpen, decide, onSendBack, subscribe, onBulkDecided }: ApprovalsViewProps) {
  const [filters, setFilters] = useState<ApprovalFilters>(DEFAULT_APPROVAL_FILTERS)
  /** The URL has been read and the filters are the real ones: nothing loads before this, so there is no first request with the wrong filters. */
  const [urlRead, setUrlRead] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [rows, setRows] = useState<WorkspaceTask[]>([])
  /** The sub-tab the rows on screen belong to: while a new one loads the old rows stay (dimmed) and keep the layout they came with. */
  const [rowsView, setRowsView] = useState<ApprovalView>('pending')
  const [pagination, setPagination] = useState(EMPTY_PAGINATION)
  const [counts, setCounts] = useState<ApprovalCounts | null>(null)
  const [viewer, setViewer] = useState<{ can_approve: boolean } | undefined>(undefined)
  const [loaded, setLoaded] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set())
  const [settled, setSettled] = useState<ReadonlyMap<string, SettledKind>>(() => new Map())
  const [rowErrors, setRowErrors] = useState<ReadonlyMap<string, RowError>>(() => new Map())
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [confirmBulk, setConfirmBulk] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [announce, setAnnounce] = useState('')
  const [options, setOptions] = useState<ProjectOptions | null>(null)
  const [listUsers, setListUsers] = useState<Array<{ id: string; name: string }>>([])
  const [reloadTick, setReloadTick] = useState(0)
  const [focusAfter, setFocusAfter] = useState<{ seq: number; id: string | null } | null>(null)

  // Mirrors for the handlers (a handler must read what is true now, not what it closed over).
  const rowsRef = useRef<WorkspaceTask[]>([])
  const countsRef = useRef<ApprovalCounts | null>(null)
  const busyRef = useRef<Set<string>>(new Set())
  const settledRef = useRef<Map<string, SettledKind>>(new Map())
  /** The row the server sent back for each decision made on this screen, laid over any list that was fetched before it. */
  const settledTasks = useRef<Map<string, WorkspaceTask>>(new Map())
  const decisionStamp = useRef(0)
  const loadSeq = useRef(0)
  const contextKey = useRef('')
  const forceReset = useRef(false)
  const focusFirstAfterLoad = useRef(false)
  const focusSeq = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef<HTMLParagraphElement>(null)

  const commitCounts = useCallback((next: ApprovalCounts | null) => { countsRef.current = next; setCounts(next) }, [])
  const commitRows = useCallback((next: WorkspaceTask[]) => {
    rowsRef.current = next
    setRows(next)
    // A tick on a row that left, was decided or can no longer be decided by this viewer means nothing any more.
    setSelected((previous) => (previous.size ? pruneSelection(previous, next, new Set(settledRef.current.keys())) : previous))
  }, [])
  const markBusy = useCallback((ids: string[], on: boolean) => {
    for (const id of ids) { if (on) busyRef.current.add(id); else busyRef.current.delete(id) }
    setBusy(new Set(busyRef.current))
  }, [])
  const markSettled = useCallback((id: string, kind: SettledKind) => {
    settledRef.current.set(id, kind)
    setSettled(new Map(settledRef.current))
  }, [])
  const setRowError = useCallback((id: string, value: RowError | null) => {
    setRowErrors((previous) => {
      if (!value && !previous.has(id)) return previous
      const next = new Map(previous)
      if (value) next.set(id, value); else next.delete(id)
      return next
    })
  }, [])
  const resetTransient = useCallback(() => {
    settledTasks.current.clear(); settledRef.current.clear()
    setSettled(new Map()); setRowErrors(new Map()); setSelected(new Set()); setNotice(null)
  }, [])

  // The URL: read once after mount (a shared link or a reload lands on the same view), then kept written.
  useEffect(() => {
    queueMicrotask(() => {
      const fromUrl = readApprovalFilters(window.location.search)
      setFilters(fromUrl); setSearchInput(fromUrl.q); setUrlRead(true)
    })
  }, [])
  useEffect(() => {
    if (!urlRead) return
    const search = writeApprovalFilters(filters, window.location.search)
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search ? `?${search}` : ''}`)
  }, [filters, urlRead])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = searchInput.trim()
      setFilters((current) => (current.q === q ? current : { ...current, q, page: 1 }))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  // The people and departments for the two pickers, once. Everyone active, uncapped; the list response's own (capped) users are the fallback.
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      taskService.getProjectOptions(getLaravelContext())
        .then((response) => { if (active) setOptions(response.data) })
        .catch(() => { /* the pickers fall back to the people on the list */ })
    })
    return () => { active = false }
  }, [])

  const load = useCallback(async () => {
    // Only the NEWEST request may write to the screen.
    const seq = ++loadSeq.current
    const stamp = decisionStamp.current
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) { setError('Your ERP session is unavailable. Please sign in again.'); setFetching(false); return }
    setFetching(true); setError('')
    try {
      const response = await taskService.getWorkspace(context, { scope: 'all', ...toWorkspaceParams(filters) })
      if (seq !== loadSeq.current) return
      const data = response.data
      const lastPage = data.pagination.last_page
      if (!data.tasks.length && filters.page > Math.max(1, lastPage)) {
        // The page it asked for is gone (its last rows were decided): ask for the last one that exists.
        setFilters((current) => ({ ...current, page: clampPage(current.page, lastPage) }))
        return
      }
      const key = `${filters.view}|${filters.employee}|${filters.department}|${filters.q}|${filters.page}`
      const fresh = contextKey.current !== key || forceReset.current
      contextKey.current = key; forceReset.current = false
      if (fresh) resetTransient()
      commitRows(fresh ? data.tasks : data.tasks.map((task) => settledTasks.current.get(task.id) ?? task))
      setRowsView(filters.view); setPagination(data.pagination); setListUsers(data.filters.users); setViewer(data.viewer)
      // A decision made while this request was out has already moved the counts: its answer would put the old ones back.
      if (fresh || stamp === decisionStamp.current) commitCounts(countsFrom(data))
      setLoaded(true)
      if (focusFirstAfterLoad.current) {
        focusFirstAfterLoad.current = false
        const first = data.tasks.find((task) => isSelectable(task, data.viewer, new Set(), new Set()))
        setFocusAfter({ seq: ++focusSeq.current, id: first?.id ?? null })
      }
    } catch (reason) {
      if (seq === loadSeq.current) setError(reason instanceof Error ? reason.message : 'Unable to load the approvals.')
    } finally { if (seq === loadSeq.current) setFetching(false) }
  }, [filters, commitRows, commitCounts, resetTransient])

  useEffect(() => { if (urlRead) queueMicrotask(() => { void load() }) }, [load, reloadTick, urlRead])

  const refresh = useCallback(() => { forceReset.current = true; setReloadTick((value) => value + 1) }, [])

  /** One decision, wherever it was made: patch the row where it stands, move the counts by what changed, say what happened. */
  const applyDecision = useCallback(({ outcome, before, after }: DecisionApplied) => {
    const kind = settleKind(before, after)
    decisionStamp.current += 1
    settledTasks.current.set(after.id, after)
    markSettled(after.id, kind)
    const visible = rowsRef.current.some((row) => row.id === after.id)
    commitRows(patchRow(rowsRef.current, after))
    if (visible && countsRef.current) commitCounts(adjustCounts(countsRef.current, before, after))
    setRowError(after.id, null)
    setAnnounce(decisionAnnouncement(outcome === 'already_approved' ? 'already' : kind, after.title, countsRef.current?.pending ?? null))
  }, [markSettled, commitRows, commitCounts, setRowError])
  useEffect(() => subscribe(applyDecision), [subscribe, applyDecision])

  // Move the cursor once the DOM shows the new state.
  useEffect(() => {
    if (!focusAfter) return
    const target = focusAfter.id ? listRef.current?.querySelector<HTMLElement>(`[data-approve-btn="${focusAfter.id}"]`) : null
    ;(target ?? doneRef.current ?? listRef.current)?.focus()
  }, [focusAfter])

  const change = useCallback((patch: Partial<ApprovalFilters>) => {
    setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
  }, [])
  const clearFilters = () => { setSearchInput(''); change({ employee: '', department: '', q: '' }) }
  const goToPage = (page: number) => {
    change({ page })
    listRef.current?.scrollIntoView({ block: 'start' })
  }

  const approveOne = useCallback(async (task: WorkspaceTask) => {
    if (busyRef.current.has(task.id)) return
    const rowEl = listRef.current?.querySelector(`[data-approval-row="${task.id}"]`)
    const hadFocus = !!rowEl && (rowEl.contains(document.activeElement) || document.activeElement === document.body)
    markBusy([task.id], true); setRowError(task.id, null)
    const result = await decide(task, 'approve')
    markBusy([task.id], false)
    if (!result.ok) { setRowError(task.id, { text: result.error, conflict: result.conflict }); return }
    if (hadFocus) setFocusAfter({ seq: ++focusSeq.current, id: nextFocusId(rowsRef.current, new Set(settledRef.current.keys()), task.id) })
  }, [decide, markBusy, setRowError])

  const toggle = useCallback((id: string) => {
    setSelected((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }, [])

  const settledIds = useMemo(() => new Set(settled.keys()), [settled])
  const decisionOf = (row: WorkspaceTask): DecisionState => (viewer?.can_approve === false ? 'none' : row.approval?.can_decide === false ? 'waiting' : 'can')
  const selectableIds = useMemo(
    () => (rowsView === 'pending' ? rows.filter((row) => isSelectable(row, viewer, busy, settledIds)).map((row) => row.id) : []),
    [rows, rowsView, viewer, busy, settledIds],
  )
  const ticked = selectableIds.filter((id) => selected.has(id))

  async function approveSelected() {
    setConfirmBulk(false)
    const ids = ticked.slice()
    if (!ids.length || bulkBusy) return
    setBulkBusy(true); setNotice(null); setError(''); markBusy(ids, true)
    try {
      const response = await taskService.bulkApproveTasks(getLaravelContext(), ids)
      const { results } = response.data
      const out = bulkOutcome(results)
      const events: DecisionApplied[] = []
      for (const result of results) {
        if (!result.ok || !result.task) continue
        const before = rowsRef.current.find((row) => row.id === String(result.task_id))
        if (before) events.push({ outcome: result.outcome as ApprovalOutcome, before, after: result.task })
      }
      events.forEach(applyDecision)
      if (events.length) onBulkDecided(events)
      const titleOf = (id: string) => rowsRef.current.find((row) => row.id === id)?.title ?? `Task ${id}`
      const text = bulkNotice(out)
      // The ones that were refused stay ticked, with their reasons, so they can be seen and tried again.
      setSelected(new Set(out.failed.map((failure) => failure.id)))
      setNotice({ text, failures: out.failed.map((failure) => ({ title: titleOf(failure.id), reason: failure.reason })) })
      setAnnounce(text)
      const next = rowsRef.current.find((row) => !settledRef.current.has(row.id) && decisionOf(row) === 'can' && row.status === 'COMPLETED')
      setFocusAfter({ seq: ++focusSeq.current, id: next?.id ?? null })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to approve the selected tasks.')
    } finally { markBusy(ids, false); setBulkBusy(false) }
  }

  useEffect(() => {
    if (!selected.size) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelected(new Set()) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected.size])

  const employeeList = useMemo(() => employeeOptions(options?.users ?? [], listUsers, filters.employee, rows), [options, listUsers, filters.employee, rows])
  const departmentList = useMemo(() => departmentOptions(options?.departments ?? [], filters.department, rows), [options, filters.department, rows])
  const labelOf = (list: Array<{ value: string; label: string }>, id: string) => list.find((option) => option.value === id)?.label ?? ''
  const described = describeApprovalFilters(filters, labelOf(employeeList, filters.employee), labelOf(departmentList, filters.department))
  const activeCount = countActiveFilters(filters)

  const tabs: PageTab[] = (['pending', 'approved', 'sent_back'] as const).map((id) => ({
    id, label: TAB_LABELS[id],
    count: counts ? (id === 'pending' ? counts.pending : id === 'approved' ? counts.approved : counts.sentBack) : null,
  }))

  const showBox = rowsView === 'pending' && viewer?.can_approve !== false
  const allDone = rowsView === 'pending' && rows.length > 0 && rows.every((row) => settled.has(row.id))
  const remaining = counts?.pending ?? 0
  const from = rows.length ? (pagination.current_page - 1) * pagination.per_page + 1 : 0
  const emptyText = described.length
    ? `${withFilters(`No tasks ${VIEW_PHRASE[filters.view]}`, described.join(', '))}.`
    : filters.view === 'pending' ? 'Nothing is waiting for approval.' : filters.view === 'approved' ? 'Nothing has been approved yet.' : 'Nothing has been sent back.'

  return (
    <div className="space-y-4">
      <ApprovalAgentStrip onChanged={refresh} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {counts
            ? <p className="text-base font-medium">{approvalsSummaryLine(counts, described.join(', '))}</p>
            : <Skeleton className="h-6 w-80 max-w-full" />}
          {viewer?.can_approve === false && <p className="text-sm text-muted-foreground">Only managers and administrators can decide. You can see the queue.</p>}
        </div>
        {(settled.size > 0 || rowErrors.size > 0) && (
          <Button type="button" variant="ghost" size="sm" onClick={refresh}><RefreshCw className="size-3.5" aria-hidden="true" />Refresh list</Button>
        )}
      </div>

      <PageTabs tabs={tabs} active={filters.view} onChange={(id) => change({ view: id as ApprovalView })} label="Approval queue" idPrefix="apv" />

      <TabPanel id={filters.view} active={filters.view} idPrefix="apv">
        <div className="space-y-3 pt-3">
          <ApprovalFilterBar
            searchInput={searchInput} onSearch={setSearchInput}
            employee={filters.employee} department={filters.department} employees={employeeList} departments={departmentList}
            activeCount={activeCount} onEmployee={(value) => change({ employee: value })} onDepartment={(value) => change({ department: value })} onClear={clearFilters}
          />

          <p className="sr-only" role="status" aria-live="polite">{announce}</p>

          {notice && (
            <div role="status" className="rounded-xl border bg-muted/30 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p>{notice.text}</p>
                <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="rounded p-0.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" aria-hidden="true" /></button>
              </div>
              {notice.failures.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-red-700 dark:text-red-300">
                  {notice.failures.map((failure) => <li key={`${failure.title}-${failure.reason}`}><span className="font-medium">{failure.title}</span>: {failure.reason}</li>)}
                </ul>
              )}
            </div>
          )}

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-red-700 dark:text-red-300">
              <span>{error}</span>
              <Button type="button" variant="outline" size="sm" onClick={refresh}>Try again</Button>
            </div>
          )}

          <div ref={listRef} tabIndex={-1} className="scroll-mt-4 outline-none" aria-busy={fetching && loaded}>
            {!loaded ? (
              error ? null : (
                <div role="status" className="divide-y rounded-xl border bg-card" aria-label="Loading the approval queue">
                  {Array.from({ length: 6 }, (_, index) => <div key={index} className="px-4 py-3"><Skeleton className="h-10 w-full" /></div>)}
                </div>
              )
            ) : !rows.length ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border bg-card px-6 py-14 text-center text-sm text-muted-foreground">
                <p>{emptyText}</p>
                {activeCount > 0 && <Button type="button" variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
              </div>
            ) : (
              <section className="@container overflow-hidden rounded-xl border bg-card">
                <div className={`hidden items-center gap-x-3 @6xl:gap-x-4 border-b bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground @6xl:grid ${ledgerColumns(showBox)}`}>
                  {showBox && (
                    <label className="flex size-6 cursor-pointer items-center justify-center">
                      <Checkbox
                        size="sm" aria-label="Select every task on this page that you can approve" disabled={!selectableIds.length}
                        checked={selectableIds.length > 0 && ticked.length === selectableIds.length} indeterminate={ticked.length > 0 && ticked.length < selectableIds.length}
                        onCheckedChange={(on) => setSelected(on ? new Set(selectableIds) : new Set())}
                      />
                    </label>
                  )}
                  <span>Task</span><span>Employee</span><span>Department</span><span>Updated</span><span>Status</span>
                  {rowsView === 'approved' ? <span className="text-right">Signed</span> : <span className="sr-only">Actions</span>}
                </div>
                <ul className={`divide-y transition-opacity duration-150 motion-reduce:transition-none ${fetching ? 'pointer-events-none opacity-60' : ''}`}>
                  {rows.map((task) => (
                    <ApprovalRow
                      key={task.id} task={task} view={rowsView} showBox={showBox} decision={decisionOf(task)} selected={selected.has(task.id)}
                      busy={busy.has(task.id)} settled={settled.get(task.id) ?? null} error={rowErrors.get(task.id) ?? null}
                      onToggle={toggle} onOpen={onOpen} onApprove={approveOne} onSendBack={onSendBack} onRefresh={refresh}
                    />
                  ))}
                </ul>
                {allDone && (
                  <p ref={doneRef} tabIndex={-1} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-3 text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Everything on this page is decided.
                    {remaining > 0 && (
                      <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => { focusFirstAfterLoad.current = true; refresh() }}>
                        Load the next {Math.min(remaining, APPROVAL_PAGE_SIZE)}
                      </Button>
                    )}
                  </p>
                )}
              </section>
            )}
          </div>

          {loaded && rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="tabular-nums text-muted-foreground">Showing {from}-{from + rows.length - 1} of {pagination.total}</span>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="outline" size="sm" disabled={filters.page <= 1 || fetching} onClick={() => goToPage(filters.page - 1)}>Previous</Button>
                <span className="tabular-nums">Page {pagination.current_page} of {pagination.last_page}</span>
                <Button type="button" variant="outline" size="sm" disabled={filters.page >= pagination.last_page || fetching} onClick={() => goToPage(filters.page + 1)}>Next</Button>
              </div>
            </div>
          )}
        </div>
      </TabPanel>

      {ticked.length > 0 && (
        <ApprovalsBulkBar
          count={ticked.length} selectableCount={selectableIds.length} busy={bulkBusy}
          onApprove={() => setConfirmBulk(true)} onSelectAll={() => setSelected(new Set(selectableIds))} onClear={() => setSelected(new Set())}
        />
      )}

      <ConfirmDialog
        open={confirmBulk} onOpenChange={setConfirmBulk} busy={bulkBusy} tone="default" confirmLabel="Approve"
        title={`Approve ${ticked.length} task${ticked.length === 1 ? '' : 's'}?`}
        description="Each one is marked approved under your name. A task that is one step of a longer approval records only your step."
        onConfirm={() => void approveSelected()}
      />
    </div>
  )
}
