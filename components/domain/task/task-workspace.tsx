'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Archive, CalendarDays, CheckCircle2, Clock, Eye, ListChecks, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import type { SearchableOption } from '@/components/ui/searchable-select'
import { Spinner } from '@/components/ui/spinner'
import { StatusBadge } from '@/components/ui/status-badge'
import { Toast } from '@/components/ui/toast'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import { DutyLinksView } from './duty-links/duty-links-view'
import { getLaravelContext } from '@/lib/laravel-context'
import { columnCountText, dueDisplay, pickOngoing, pickQuick, workloadBar } from '@/lib/task/ongoing-display'
import { adjustCounts, patchRow, stripApprovalKeys } from '@/lib/task/approvals'
import { optionLabel, ownColour, priorityTone } from '@/lib/task/priority-choices'
import { ApiError } from '@/services/core'
import { taskService } from '@/services/task'
import type {
  BacklogItem, TaskPriorityOption, TaskStatus, TaskStatusOption, WorkspaceQuick, WorkspaceScope, WorkspaceSort, WorkspaceSummary, WorkspaceTask,
} from '@/types/task-management'
import type { DecisionApplied, DecisionResult } from './approvals/approval-types'
import { ApprovalsView } from './approvals/approvals-view'
import { SendBackDialog } from './approvals/send-back-dialog'
import { BacklogBoard } from './backlog-board'
import { CreateTaskModal } from './create-task-modal'
import { NO_FILTERS, QUICK_LABELS, FilterPopover, LayoutToggle, QuickChips, SortSelect, type DashboardFilters, type DashboardLayout } from './dashboard-controls'
import { ExtensionRequestsView } from './extensions/extension-requests-view'
import { MyTaskDetailsDrawer } from './my-task-details-drawer'
import { OngoingBadge } from './ongoing-badge'
import { PriorityBadge } from './priority-badge'
import { PriorityLabelsProvider } from './priority-labels'
import { useMayCreateTask } from './use-may-create-task'
import { isPausedStatus } from '@/lib/task/overdue'
import { dueBadge } from './task-detail/date-utils'
import { DueChip } from './task-detail/properties-list'
import { TaskReminderToast } from './task-reminder-toast'
import { TaskSourceChip } from './task-source-chip'
import { WorkspaceBulkActionBar } from './workspace-bulk-action-bar'
import { bulkResultMessage } from './bulk-result-message'

const statusLabels: Record<TaskStatus, string> = {
  PENDING: 'Pending', 'IN-PROGRESS': 'In Progress', 'ON HOLD': 'On Hold', COMPLETED: 'Completed',
}

/**
 * What to call a task's status on screen. A tenant's custom status is a label
 * on one of the four system categories, so the label wins where it exists -
 * otherwise every "Awaiting Client" task reads as plain "On Hold".
 */
function statusText(task: Pick<WorkspaceTask, 'status' | 'status_label'>) {
  return task.status_label || statusLabels[task.status]
}

const EMPTY_PAGINATION = { current_page: 1, last_page: 1, per_page: 25, total: 0 }
const EMPTY_SUMMARY: WorkspaceSummary = {
  active: 0, pending_review: 0, blocked_overdue: 0, completed_this_month: 0,
  quick: { mine: 0, overdue: 0, due_today: 0, due_week: 0, unassigned: 0, approved_review: 0, sent_back: 0 },
  by_status: { PENDING: 0, 'IN-PROGRESS': 0, 'ON HOLD': 0, COMPLETED: 0 },
  by_priority: [],
  extension_pending: 0,
}

/**
 * THE FIVE THINGS THIS SCREEN SHOWS, as labelled tabs with counts.
 *
 * This was five icon-only buttons in one strip, mixing HOW tasks are drawn
 * (list, kanban) with WHAT is shown (approvals, backlog, analytics) - and the
 * button called "Board" opened the approvals queue while the kanban was called
 * "Grid". How tasks are drawn is now the List | Board toggle inside Tasks; the
 * tabs are only what is shown, each named and counted, and each its own
 * address (`?tab=`), so a link opens the same view.
 */
type DashTab = 'tasks' | 'approvals' | 'extensions' | 'duty_links' | 'backlog' | 'analytics'
const TAB_IDS: readonly DashTab[] = ['tasks', 'approvals', 'extensions', 'duty_links', 'backlog', 'analytics']

/** Read once on mount, so a shared link or a reload lands on the same view. Next's own hooks are not used: there is no Suspense boundary above this screen. */
function readUrl(): { tab: DashTab; layout: DashboardLayout } {
  const params = new URLSearchParams(window.location.search)
  const tab = params.get('tab') as DashTab | null
  return { tab: tab && TAB_IDS.includes(tab) ? tab : 'tasks', layout: params.get('layout') === 'board' ? 'board' : 'list' }
}

function writeUrl(tab: DashTab, layout: DashboardLayout) {
  const url = new URL(window.location.href)
  if (tab === 'tasks') url.searchParams.delete('tab'); else url.searchParams.set('tab', tab)
  if (layout === 'list' || tab !== 'tasks') url.searchParams.delete('layout'); else url.searchParams.set('layout', layout)
  // The Approvals tab keeps its own filters and page in the address (a_*): they belong to that tab and go when it is left.
  if (tab !== 'approvals') {
    const rest = new URLSearchParams(stripApprovalKeys(url.search.replace(/^\?/, '')))
    url.search = rest.toString()
  }
  window.history.replaceState(window.history.state, '', url)
}

/** The task behind the open panel. `row` is there when it came from this screen's own lists, and carries the approval state the panel's review actions need. */
type Selection = { id: string; row: WorkspaceTask | null }

export function TaskWorkspace() {
  const [tasks, setTasks] = useState<WorkspaceTask[]>([])
  const [summary, setSummary] = useState<WorkspaceSummary>(EMPTY_SUMMARY)
  const [tab, setTab] = useState<DashTab>('tasks')
  const [layout, setLayout] = useState<DashboardLayout>('list')
  const [scope, setScope] = useState<WorkspaceScope>('all')
  const [status, setStatus] = useState<string>('all')
  const [quick, setQuick] = useState<WorkspaceQuick | null>(null)
  /** The "Ongoing" chip: only the standing responsibilities (`kind=ongoing`). One at a time with `quick`, see pickQuick / pickOngoing. */
  const [kind, setKind] = useState<'ongoing' | null>(null)
  const [sort, setSort] = useState<WorkspaceSort>('due_desc')
  const [filters, setFilters] = useState<DashboardFilters>(NO_FILTERS)
  const [statusOptions, setStatusOptions] = useState<TaskStatusOption[]>([])
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([])
  const [pagination, setPagination] = useState(EMPTY_PAGINATION)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  // Board-only: which vocabulary TaskGrid builds its columns from.
  const [groupBy, setGroupBy] = useState<'status' | 'priority'>('status')
  const [priorityOptions, setPriorityOptions] = useState<TaskPriorityOption[]>([])
  const [backlogAdd, setBacklogAdd] = useState(0)
  /** True only right after "Add to Backlog": the board opens its add dialog once, not every time it is shown. */
  const [backlogOpenAdd, setBacklogOpenAdd] = useState(false)
  const [backlogCount, setBacklogCount] = useState<number | null>(null)
  const [promoting, setPromoting] = useState<BacklogItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [selected, setSelected] = useState<Selection | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  // "Assign Task" and "Assign" on a backlog item create a task: Role and Permissions decides who is offered them (lib/task/create-right.ts).
  const mayCreate = useMayCreateTask()
  const [reload, setReload] = useState(0)
  const [rejecting, setRejecting] = useState<WorkspaceTask | null>(null)
  const [rejectBusy, setRejectBusy] = useState(false)
  const [rejectError, setRejectError] = useState('')
  /** A decision made from the task panel: its answer (or its failure) shows here, over the panel, and clears itself. */
  const [toastNote, setToastNote] = useState<{ text: string; tone: 'info' | 'error' } | null>(null)
  /** The Approvals tab listens here, so a decision made anywhere (a row, the panel, the send-back dialog) reaches it once. */
  const decisionListeners = useRef(new Set<(event: DecisionApplied) => void>())
  const scopeRef = useRef<WorkspaceScope>('all')
  const summaryTimer = useRef<number | undefined>(undefined)
  const summarySeq = useRef(0)
  // Bulk selection: a Set of task ids, not WorkspaceTask rows - rows live in
  // `tasks` already, and an id-only selection survives a page's own data
  // being re-fetched without going stale against a stale WorkspaceTask copy.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [assigneeOptions, setAssigneeOptions] = useState<SearchableOption[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const urlRead = useRef(false)

  useEffect(() => {
    queueMicrotask(() => {
      const fromUrl = readUrl()
      setTab(fromUrl.tab); setLayout(fromUrl.layout)
      urlRead.current = true
    })
  }, [])
  useEffect(() => { if (urlRead.current) writeUrl(tab, layout) }, [tab, layout])

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadSeq = useRef(0)
  const load = useCallback(async () => {
    // Only the NEWEST request may write to the screen. The first, unfiltered request is the slow one: without this it
    // finished after a filter click and put the whole list back (found live: "Mine" showed 1 row, then 25).
    const seq = ++loadSeq.current
    setLoading(true); setError('')
    // A selection from a different page/filter/scope refers to rows that are
    // about to disappear from `tasks` - carrying it over would let someone
    // bulk-act on ids they can no longer see on screen.
    setSelectedIds(new Set())
    try {
      const response = await taskService.getWorkspace(getLaravelContext(), {
        scope, search: search || undefined, status: status === 'all' ? undefined : status,
        quick: quick ?? undefined, kind: kind ?? undefined, sort,
        priority: filters.priority || undefined, assigneeId: filters.assigneeId || undefined,
        from: filters.from || undefined, to: filters.to || undefined,
        page, perPage: EMPTY_PAGINATION.per_page,
      })
      if (seq !== loadSeq.current) return
      setTasks(response.data.tasks); setSummary(response.data.summary)
      setPagination(response.data.pagination)
      setStatusOptions(response.data.filters.status_options)
      setUsers(response.data.filters.users)
      // Already returned by this same call, previously fetched and
      // discarded - the priority-grouped Board needs it to build its
      // columns, ordered and colored, with no extra network round trip.
      setPriorityOptions(response.data.filters.priority_options)
    } catch (reason) {
      if (seq === loadSeq.current) setError(reason instanceof Error ? reason.message : 'Unable to load the task workspace.')
    } finally { if (seq === loadSeq.current) setLoading(false) }
  }, [page, scope, search, status, quick, kind, sort, filters])
  useEffect(() => {
    // Deferred so the load's first setState lands after this render. `reload`
    // is the manual refetch trigger the mutation handlers bump.
    queueMicrotask(() => { void load() })
  }, [load, reload])

  const goTo = (next: DashTab) => { setBacklogOpenAdd(false); setTab(next) }
  const showTasks = (next: WorkspaceQuick | null) => { const pick = pickQuick({ quick, kind }, next); setQuick(pick.quick); setKind(pick.kind); setPage(1); goTo('tasks') }

  /** Each card is the doorway to what it counts. */
  const cards: Array<{ title: string; value: number; subtitle: string; icon: typeof ListChecks; action: () => void }> = [
    // The standing responsibilities are not "active work": the number leaves them out, and says how many there are beside it.
    { title: 'Active Tasks', value: summary.active, subtitle: summary.ongoing ? `Open work across this scope, plus ${summary.ongoing} ongoing` : 'Open work across this scope', icon: ListChecks, action: () => showTasks('active') },
    { title: 'Pending Review', value: summary.pending_review, subtitle: 'Awaiting owner approval', icon: Clock, action: () => goTo('approvals') },
    { title: 'Blocked / Overdue', value: summary.blocked_overdue, subtitle: 'Requires attention', icon: AlertCircle, action: () => showTasks('attention') },
    { title: 'Completed', value: summary.completed_this_month, subtitle: 'Finished this month', icon: CheckCircle2, action: () => showTasks('completed_month') },
  ]

  const tabs: PageTab[] = [
    { id: 'tasks', label: 'Tasks', count: summary.active },
    { id: 'approvals', label: 'Approvals', count: summary.pending_review },
    { id: 'extensions', label: 'Extensions', count: summary.extension_pending },
    { id: 'duty_links', label: 'Duty links' },
    { id: 'backlog', label: 'Backlog', count: backlogCount },
    { id: 'analytics', label: 'Analytics' },
  ]

  const chipCounts: Partial<Record<WorkspaceQuick, number>> = {
    mine: summary.quick.mine, overdue: summary.quick.overdue, due_today: summary.quick.due_today,
    due_week: summary.quick.due_week, unassigned: summary.quick.unassigned,
    blocked: summary.by_status['ON HOLD'], needs_review: summary.pending_review,
  }
  const filtersApplied = [filters.priority, filters.assigneeId, filters.from, filters.to].filter(Boolean).length
  const anyFilter = Boolean(quick) || Boolean(kind) || filtersApplied > 0 || status !== 'all' || Boolean(search) || scope !== 'all'
  // The chip appears once the server sends the number, and stays while it is the filter in force even if the count is 0.
  const ongoingChip = summary.ongoing !== undefined && (summary.ongoing > 0 || kind === 'ongoing')
    ? { count: summary.ongoing, active: kind === 'ongoing', onToggle: () => { const pick = pickOngoing({ quick, kind }); setQuick(pick.quick); setKind(pick.kind); setPage(1) } }
    : undefined
  const clearAll = () => {
    setQuick(null); setKind(null); setFilters(NO_FILTERS); setStatus('all'); setScope('all'); setSearchInput(''); setSearch(''); setPage(1)
  }

  useEffect(() => { scopeRef.current = scope }, [scope])
  useEffect(() => () => window.clearTimeout(summaryTimer.current), [])

  /**
   * A silent correction of the dashboard numbers a moment after a decision (one request, no spinner, nothing else touched). The cards, the tab badge and the Analytics are
   * counted by the server, and a decision can move more than the local adjustment knows: a task sent back also leaves "Completed", for one.
   */
  const refreshSummarySoon = useCallback(() => {
    window.clearTimeout(summaryTimer.current)
    summaryTimer.current = window.setTimeout(() => {
      const seq = ++summarySeq.current
      taskService.getWorkspace(getLaravelContext(), { scope: scopeRef.current, page: 1, perPage: 1 })
        .then((response) => { if (seq === summarySeq.current) setSummary(response.data.summary) })
        .catch(() => { /* the numbers already moved locally; the next normal load corrects them */ })
    }, 800)
  }, [])

  /** What a decision changes on this screen outside the Approvals tab: the row in the Tasks list and the three review numbers. The list is not reloaded. */
  const afterDecisions = useCallback((events: DecisionApplied[]) => {
    if (!events.length) return
    setTasks((current) => events.reduce((rows, event) => patchRow(rows, event.after), current))
    setSummary((current) => {
      const moved = events.reduce(
        (counts, event) => adjustCounts(counts, event.before, event.after),
        { pending: current.pending_review, approved: current.quick.approved_review, sentBack: current.quick.sent_back },
      )
      return { ...current, pending_review: moved.pending, quick: { ...current.quick, approved_review: moved.approved, sent_back: moved.sentBack } }
    })
    refreshSummarySoon()
  }, [refreshSummarySoon])

  const subscribeDecisions = useCallback((listener: (event: DecisionApplied) => void) => {
    decisionListeners.current.add(listener)
    return () => { decisionListeners.current.delete(listener) }
  }, [])

  /**
   * ONE DECISION, ONE PATH: the Approvals rows, the task panel and the send-back dialog all come through here. It never reloads a list. The server answers with the row as it
   * reads after the write (an older back end does not, so the one row is fetched), and what comes back is handed to the Tasks list, the numbers and the Approvals tab.
   */
  const decideTask = useCallback(async (task: WorkspaceTask, decision: 'approve' | 'reject', remarks = ''): Promise<DecisionResult> => {
    const context = getLaravelContext()
    try {
      const response = await taskService.decideWorkspaceTask(context, task.id, decision, remarks.trim())
      let after = response.data?.task ?? null
      if (!after) {
        try { after = (await taskService.getWorkspaceTask(context, task.id)).data } catch { after = null }
      }
      const outcome = response.data?.outcome ?? (decision === 'approve' ? 'approved' : 'sent_back')
      const settledRow: WorkspaceTask = after ?? (decision === 'approve'
        ? { ...task, approved: true, approve_status: 'approved' }
        : { ...task, approved: false, approve_status: 'rejected', approve_remarks: remarks.trim() || null, status: 'ON HOLD' })
      const event: DecisionApplied = { outcome, before: task, after: settledRow }
      afterDecisions([event])
      decisionListeners.current.forEach((listener) => listener(event))
      return { ok: true, message: response.message, ...event }
    } catch (reason) {
      return { ok: false, error: reason instanceof Error ? reason.message : 'Unable to update approval.', conflict: reason instanceof ApiError && reason.status === 409 }
    }
  }, [afterDecisions])

  /*
   * A REJECTION MUST CARRY ITS REASON.
   *
   * The endpoint and the service both accept `remarks`, and this never sent any - so `approve_remarks` was NULL on every rejection ever recorded. Three things depend on it:
   * the employee is told why their work came back, the notification template reads {payload.approve_remarks}, and the capability evidence a rejection now raises cites it.
   * Sending a task back with no stated reason produces a mark on someone's record that nobody can contest.
   *
   * It is asked for in a dialog (it used to be window.prompt, which a browser can block and which cannot validate). The panel is closed first so two overlays are never
   * stacked. Approval needs no reason, so it is not asked for one.
   */
  const openSendBack = useCallback((task: WorkspaceTask) => {
    setSelected(null); setRejectError(''); setRejecting(task)
  }, [])
  const submitSendBack = async (reason: string) => {
    if (!rejecting) return
    setRejectBusy(true); setRejectError('')
    const result = await decideTask(rejecting, 'reject', reason)
    setRejectBusy(false)
    if (result.ok) { setRejecting(null); setToastNote({ text: 'Sent back for rework.', tone: 'info' }) } else setRejectError(result.error)
  }
  /** Approve or Send back pressed in the task panel. A failure is shown over the panel (the old banner sat behind it). */
  const decideFromPanel = async (task: WorkspaceTask, decision: 'approve' | 'reject') => {
    if (decision === 'reject') { openSendBack(task); return }
    const result = await decideTask(task, 'approve')
    if (result.ok) { setSelected(null); setToastNote({ text: result.message || 'Approved.', tone: 'info' }) } else setToastNote({ text: result.error, tone: 'error' })
  }
  const archive = async (task: WorkspaceTask) => {
    if (!window.confirm(`Archive “${task.title}”?`)) return
    try {
      const response = await taskService.archiveWorkspaceTask(getLaravelContext(), task.id)
      setMessage(response.message); setSelected(null); setReload((value) => value + 1)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to archive task.') }
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  const toggleAllSelected = (checked: boolean) => {
    setSelectedIds(checked ? new Set(tasks.map((task) => task.id)) : new Set())
  }
  const clearSelection = () => setSelectedIds(new Set())

  /**
   * The user picker, fetched once the first time a selection exists rather
   * than on every Dashboard visit - most visits never bulk-reassign anything.
   */
  useEffect(() => {
    if (!selectedIds.size || assigneeOptions.length) return
    taskService.getAssignmentUsers(getLaravelContext())
      .then((people) => setAssigneeOptions(people.map((user) => ({
        value: String(user.id),
        label: [user.first_name, user.middle_name, user.last_name].filter(Boolean).join(' '),
      }))))
      .catch(() => { /* the picker shows no options; bulk delete still works */ })
  }, [selectedIds.size, assigneeOptions.length])

  const bulkReassign = async (assigneeId: string) => {
    setBulkBusy(true); setError(''); setMessage('')
    try {
      const response = await taskService.bulkReassignTasks(getLaravelContext(), Array.from(selectedIds), assigneeId)
      setMessage(bulkResultMessage('Reassigned', response.data))
      clearSelection(); setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to reassign the selected tasks.')
    } finally { setBulkBusy(false) }
  }
  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${selectedIds.size} selected task${selectedIds.size === 1 ? '' : 's'}?`)) return
    setBulkBusy(true); setError(''); setMessage('')
    try {
      const response = await taskService.bulkDeleteTasks(getLaravelContext(), Array.from(selectedIds))
      setMessage(bulkResultMessage('Deleted', response.data))
      clearSelection(); setReload((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete the selected tasks.')
    } finally { setBulkBusy(false) }
  }

  const selectedRow = selected?.row ?? null
  const open = (task: WorkspaceTask) => setSelected({ id: task.id, row: task })

  return <PriorityLabelsProvider options={priorityOptions}><div className="space-y-6">
    <TaskReminderToast />
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-3xl font-bold tracking-tight">Task Management Dashboard</h1><p className="mt-1 text-sm text-muted-foreground">Track assignments, reviews, deadlines, and ownership.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Visible in every view: a notepad you have to navigate to is a
            notepad people stop using. It opens the add dialog straight away. */}
        <Button variant="outline" onClick={() => { setTab('backlog'); setBacklogOpenAdd(true); setBacklogAdd((n) => n + 1) }}>
          <ListChecks className="mr-2 size-4" />Add to Backlog
        </Button>
        {mayCreate && <Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 size-4" />Assign Task</Button>}
      </div>
    </div>
    {message && <div role="status" className="rounded-xl border border-success/30 bg-success/5 p-3 text-sm text-success">{message}</div>}
    {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ title, value, subtitle, icon: Icon, action }) =>
      <button key={title} type="button" onClick={action} className="text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">
        <Card className="h-full transition-colors hover:border-primary/40"><CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-sm">{title}</CardTitle><Icon className="size-4 text-muted-foreground" aria-hidden="true" /></CardHeader><CardContent><div className="text-3xl font-bold tabular-nums">{value}</div><p className="text-xs text-muted-foreground">{subtitle}</p></CardContent></Card>
      </button>)}
    </div>

    <PageTabs tabs={tabs} active={tab} onChange={(id) => goTo(id as DashTab)} label="Dashboard sections" idPrefix="tm-dash" />

    {/* TASKS ---------------------------------------------------------------- */}
    <TabPanel id="tasks" active={tab} idPrefix="tm-dash">
      <div className="space-y-4 pt-4">
        <div className="rounded-2xl border border-primary/10 bg-card p-3 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1 lg:max-w-[40%]"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} aria-label="Search tasks" placeholder="Search tasks, assignees, or projects..." className="h-10 w-full rounded-xl border border-input bg-muted/20 pl-9 pr-3 text-sm outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10" /></div>
            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:justify-end">
              <div className="lg:w-48"><Select aria-label="Workspace scope" value={scope} onChange={(value) => { setScope(value as WorkspaceScope); setPage(1) }} className="h-10" options={[
                { value: 'all', label: 'All Tasks Workspace' }, { value: 'mine', label: 'Assigned to me' }, { value: 'created', label: 'Created by me' }, { value: 'team', label: 'My team' }, { value: 'department', label: 'My department' },
              ]} /></div>
              <div className="lg:w-40"><Select aria-label="Status filter" value={status} onChange={(value) => { setStatus(value); setPage(1) }} className="h-10" options={[
                // The tenant's own vocabulary, not a hardcoded four - a custom
                // status filters by its label, a system one by its category.
                { value: 'all', label: 'All Statuses' },
                ...(statusOptions.length
                  ? statusOptions.map((option) => ({ value: option.is_system ? option.category : option.name, label: option.name }))
                  : Object.entries(statusLabels).map(([value, label]) => ({ value, label }))),
              ]} /></div>
              <FilterPopover filters={filters} priorities={priorityOptions} users={users} onChange={(next) => { setFilters(next); setPage(1) }} />
              <SortSelect value={sort} onChange={(next) => { setSort(next); setPage(1) }} />
              <LayoutToggle value={layout} onChange={setLayout} />
              {layout === 'board' && (
                <div className="flex h-10 items-center gap-1 rounded-xl border bg-muted/20 p-1 text-xs font-semibold">
                  <span className="px-2 text-muted-foreground">Group by</span>
                  {(['status', 'priority'] as const).map((value) => (
                    <button key={value} type="button" aria-pressed={groupBy === value} onClick={() => setGroupBy(value)} className={`h-8 rounded-lg px-3 capitalize transition ${groupBy === value ? 'bg-background text-primary shadow-sm ring-1 ring-primary/10' : 'text-muted-foreground hover:text-foreground'}`}>
                      {value}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <QuickChips active={quick} counts={chipCounts} ongoing={ongoingChip} onChange={(next) => { const pick = pickQuick({ quick, kind }, next); setQuick(pick.quick); setKind(pick.kind); setPage(1) }} />
          {/* A card's filter is not one of the chips, so it is shown, and removable, here. */}
          {quick && !(quick in chipCounts) && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 pl-3 pr-1 text-xs font-medium">
              Showing: {QUICK_LABELS[quick]}
              <button type="button" onClick={() => setQuick(null)} aria-label={`Remove filter ${QUICK_LABELS[quick]}`} className="rounded-full p-1 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button>
            </span>
          )}
          {anyFilter && <Button variant="ghost" size="sm" onClick={clearAll}>Clear all filters</Button>}
        </div>

        {loading ? <div className="flex h-72 items-center justify-center rounded-2xl border bg-card"><Spinner /></div>
          : !tasks.length ? <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-2xl border bg-card text-sm text-muted-foreground">No tasks match the selected filters.{anyFilter && <Button variant="outline" size="sm" onClick={clearAll}>Clear all filters</Button>}</div>
          : layout === 'list' ? <TaskTable tasks={tasks} onSelect={open} onArchive={archive} selectedIds={selectedIds} onToggle={toggleSelected} onToggleAll={toggleAllSelected} />
          : <TaskGrid tasks={tasks} onSelect={open} groupBy={groupBy} priorityOptions={priorityOptions} />}

        {/* The Dashboard is org-wide, so the list is almost always longer than one
            page. Same pager the My Tasks list uses. */}
        {!loading && !error && pagination.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{pagination.total} task{pagination.total === 1 ? '' : 's'}</span>
            <div className="flex items-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span>Page {pagination.current_page} of {pagination.last_page}</span>
              <Button variant="outline" size="sm" disabled={page >= pagination.last_page} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>
    </TabPanel>

    {/* APPROVALS ------------------------------------------------------------ */}
    <TabPanel id="approvals" active={tab} idPrefix="tm-dash">
      <div className="pt-4">
        <ApprovalsView onOpen={open} decide={decideTask} onSendBack={openSendBack} subscribe={subscribeDecisions} onBulkDecided={afterDecisions} />
      </div>
    </TabPanel>

    {/* EXTENSIONS ----------------------------------------------------------- */}
    <TabPanel id="extensions" active={tab} idPrefix="tm-dash">
      <div className="pt-4">
        <ExtensionRequestsView onChanged={() => setReload((value) => value + 1)} onOpenTask={(id) => setSelected({ id, row: null })} />
      </div>
    </TabPanel>

    {/* DUTY LINKS (S1, 30 Dec 2026): tasks made without a job-role duty, each with the duty it looks like; a manager approves or skips. Nothing is linked on its own. */}
    <TabPanel id="duty_links" active={tab} idPrefix="tm-dash">
      <div className="pt-4">
        <DutyLinksView onOpenTask={(id) => setSelected({ id, row: null })} />
      </div>
    </TabPanel>

    {/* BACKLOG -------------------------------------------------------------- */}
    <TabPanel id="backlog" active={tab} idPrefix="tm-dash">
      <div className="pt-4">
        {/* Its own data: the task filters above do not apply to it, so they are not shown here. */}
        <div className="rounded-2xl border bg-card p-4">
          <BacklogBoard key={backlogAdd} projectId={null} autoOpenAdd={backlogOpenAdd} onAssign={mayCreate ? (item) => setPromoting(item) : undefined} onCountChange={setBacklogCount} />
        </div>
      </div>
    </TabPanel>

    {/* ANALYTICS ------------------------------------------------------------ */}
    <TabPanel id="analytics" active={tab} idPrefix="tm-dash">
      <div className="space-y-4 pt-4">
        <div className="flex items-center gap-3 text-sm">
          <label htmlFor="analytics-scope" className="text-muted-foreground">Showing</label>
          <div className="w-56"><Select aria-label="Workspace scope" value={scope} onChange={(value) => { setScope(value as WorkspaceScope); setPage(1) }} className="h-10" options={[
            { value: 'all', label: 'All Tasks Workspace' }, { value: 'mine', label: 'Assigned to me' }, { value: 'created', label: 'Created by me' }, { value: 'team', label: 'My team' }, { value: 'department', label: 'My department' },
          ]} /></div>
        </div>
        <TaskAnalytics summary={summary} />
      </div>
    </TabPanel>

    {/* ONE PANEL, SHARED WITH MY TASKS. dashboardContext supplies the things
        MyTask (what the shared panel fetches) cannot carry on its own: the
        approval chain, and the approve/reject/archive actions that only make
        sense on this org-wide screen. Whether the viewer may use them is the
        server's `can` flags. */}
    <MyTaskDetailsDrawer
      taskId={selected?.id ?? null}
      open={!!selected}
      onClose={() => setSelected(null)}
      onUpdated={() => setReload((current) => current + 1)}
      dashboardContext={selectedRow ? {
        approved: selectedRow.approved,
        onApprove: () => void decideFromPanel(selectedRow, 'approve'),
        onReject: () => void decideFromPanel(selectedRow, 'reject'),
        onArchive: () => void archive(selectedRow),
      } : undefined}
    />

    <SendBackDialog task={rejecting} busy={rejectBusy} error={rejectError} onClose={() => setRejecting(null)} onSubmit={(reason) => void submitSendBack(reason)} />
    <Toast message={toastNote?.text ?? null} tone={toastNote?.tone ?? 'info'} onDismiss={() => setToastNote(null)} />

    {/* Assigning a backlog item opens the same drawer that creates every other
        task, pre-filled - one task-creation path in the product. */}
    {promoting && (
      <CreateTaskModal
        key={`promote-${promoting.id}`}
        isOpen
        initialTitle={promoting.title}
        initialDescription={promoting.notes ?? ''}
        initialProjectId={promoting.project_id}
        initialWorkstreamId={promoting.workstream_id ?? undefined}
        onClose={() => setPromoting(null)}
        onCreated={(text) => { setMessage(text); setPromoting(null); setBacklogOpenAdd(false); setBacklogAdd((n) => n + 1) }}
        onCreatedTaskId={(taskId) => {
          void taskService.assignBacklogItem(getLaravelContext(), promoting.id, taskId).catch(() => {
            // The task exists regardless; only the link is lost, and the item
            // stays OPEN rather than claiming an assignment it cannot show.
          })
        }}
      />
    )}

    <CreateTaskModal isOpen={createOpen} onClose={() => setCreateOpen(false)} onCreated={(value) => { setMessage(value); setReload((current) => current + 1) }} />
    <WorkspaceBulkActionBar
      count={selectedIds.size}
      busy={bulkBusy}
      people={assigneeOptions}
      allowReassign
      onReassign={(assigneeId) => void bulkReassign(assigneeId)}
      onDelete={() => void bulkDelete()}
      onClear={clearSelection}
    />
  </div></PriorityLabelsProvider>
}

function TaskTable({ tasks, onSelect, onArchive, selectedIds, onToggle, onToggleAll }: {
  tasks: WorkspaceTask[]
  onSelect: (task: WorkspaceTask) => void
  onArchive: (task: WorkspaceTask) => Promise<void>
  selectedIds: Set<string>
  onToggle: (id: string) => void
  onToggleAll: (checked: boolean) => void
}) {
  const allSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id))
  // Below `sm` the secondary columns (project, assignee, priority, due, actions) fold into a line under the title: three columns that fit a phone, no sideways scroll.
  const wide = 'hidden sm:table-cell'
  return <div className="overflow-hidden rounded-2xl border border-primary/10 bg-card shadow-sm"><div className="overflow-x-auto"><table className="w-full text-sm sm:min-w-[980px]">
    <thead className="bg-primary/[0.045]"><tr className="border-b text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      <th className="w-10 px-4 py-4"><input type="checkbox" checked={allSelected} onChange={(event) => onToggleAll(event.target.checked)} aria-label="Select all tasks on this page" /></th>
      <th className="px-3 py-4 sm:px-6">Task Name</th><th className={`${wide} px-5 py-4`}>Project</th><th className={`${wide} px-5 py-4`}>Assignee</th><th className={`${wide} px-5 py-4`}>Priority</th><th className="px-3 py-4 sm:px-5">Status</th><th className={`${wide} px-5 py-4`}>Due Date</th><th className={`${wide} px-6 py-4 text-right`}>Quick Actions</th>
    </tr></thead>
    <tbody>{tasks.map((task) => {
      // A responsibility has no due date to be late on: no overdue tint, and "Ongoing" where the date goes.
      const due = dueDisplay(task, formatDueDate, '—')
      const tone = due.kind === 'date' ? dueBadge(task.due_date, task.status === 'COMPLETED', isPausedStatus(task.status))?.tone : undefined
      return <tr key={task.id} className={`border-b last:border-0 hover:bg-muted/30 ${selectedIds.has(task.id) ? 'bg-primary/5' : tone === 'overdue' ? 'bg-destructive/[0.03]' : ''}`}>
        <td className="px-4 py-4"><input type="checkbox" checked={selectedIds.has(task.id)} onChange={() => onToggle(task.id)} aria-label={`Select ${task.title}`} /></td>
        <td className="px-3 py-4 sm:px-6">
          <button data-task-open={task.id} onClick={() => onSelect(task)} className="max-w-72 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <p className="font-semibold">{task.title}</p>
            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{task.description}</p>
            {/* The chip is text here: the title is itself a button, and a link inside a button is invalid HTML. The panel it opens has the link. */}
            <TaskSourceChip source={task.source} linked={false} className="mt-1" />
          </button>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:hidden">
            {task.assignee && <span>{task.assignee}</span>}
            {due.kind === 'ongoing' ? <OngoingBadge /> : <span className="tabular-nums">{due.text}</span>}
            <PriorityBadge priority={task.priority} />
          </p>
        </td>
        <td className={`${wide} px-5 py-4`}>{task.project}</td>
        <td className={`${wide} px-5 py-4`}>{task.assignee}</td>
        <td className={`${wide} px-5 py-4`}><PriorityBadge priority={task.priority} /></td>
        <td className="px-3 py-4 sm:px-5"><StatusBadge status={task.status} label={statusText(task)} /></td>
        <td className={`${wide} whitespace-nowrap px-5 py-4`}><div className="space-y-1">
          {due.kind === 'ongoing' ? <OngoingBadge /> : <div className="tabular-nums">{due.text}</div>}
          {['overdue', 'soon'].includes(tone ?? '') && <DueChip due={task.due_date} finished={task.status === 'COMPLETED'} paused={isPausedStatus(task.status)} />}
        </div></td>
        <td className={`${wide} px-6 py-4`}><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" title="View task" aria-label={`View ${task.title}`} onClick={() => onSelect(task)}><Eye className="size-4" /></Button><Button variant="ghost" size="icon" title="Archive task" aria-label={`Archive ${task.title}`} onClick={() => void onArchive(task)}><Archive className="size-4 text-destructive" /></Button></div></td>
      </tr>
    })}</tbody></table></div></div>
}

/** HEX equivalents of this grid's own status dots, so both grouping modes render through one inline-style path. */
const STATUS_DOT_COLORS: Record<string, string> = {
  todo: '#64748b', progress: '#2563eb', review: '#f59e0b', blocked: '#f43f5e', done: '#10b981',
}
/** A custom priority with no color set yet, and the catch-all "no priority" bucket, both read as this rather than no dot at all. */
const NEUTRAL_DOT_COLOR = '#94a3b8'

function TaskGrid({ tasks, onSelect, groupBy, priorityOptions }: {
  tasks: WorkspaceTask[]
  onSelect: (task: WorkspaceTask) => void
  groupBy: 'status' | 'priority'
  priorityOptions: TaskPriorityOption[]
}) {
  const statusColumns = [
    { id: 'todo', label: 'To Do', color: STATUS_DOT_COLORS.todo, tasks: tasks.filter((task) => task.status === 'PENDING') },
    { id: 'progress', label: 'In Progress', color: STATUS_DOT_COLORS.progress, tasks: tasks.filter((task) => task.status === 'IN-PROGRESS') },
    { id: 'review', label: 'Review', color: STATUS_DOT_COLORS.review, tasks: tasks.filter((task) => task.status === 'COMPLETED' && !task.approved) },
    { id: 'blocked', label: 'Blocked', color: STATUS_DOT_COLORS.blocked, tasks: tasks.filter((task) => task.status === 'ON HOLD') },
    { id: 'done', label: 'Done', color: STATUS_DOT_COLORS.done, tasks: tasks.filter((task) => task.status === 'COMPLETED' && task.approved) },
  ]

  // Ordered by the tenant's own sort_order, active levels only - the same
  // vocabulary the priority picker offers, so a column exists for every
  // priority a task could actually carry. A trailing catch-all holds tasks
  // whose priority is null or names a level this grid doesn't know about
  // (e.g. a now-deactivated custom level), so nothing silently disappears.
  const knownNames = new Set(priorityOptions.map((option) => option.name))
  const priorityColumns = [
    ...priorityOptions
      .filter((option) => option.active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((option) => ({
        id: option.id ?? option.name,
        label: optionLabel(option),
        color: option.color ?? NEUTRAL_DOT_COLOR,
        tasks: tasks.filter((task) => task.priority === option.name),
      })),
    {
      id: 'unspecified',
      label: 'No Priority',
      color: NEUTRAL_DOT_COLOR,
      tasks: tasks.filter((task) => !task.priority || !knownNames.has(task.priority)),
    },
  ]

  const columns = groupBy === 'priority' ? priorityColumns : statusColumns

  return <div className="overflow-x-auto rounded-2xl border border-primary/10 bg-card shadow-sm">
    <div className="grid" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))`, minWidth: columns.length * 220 }}>
      {columns.map((column) => <section key={column.id} className="min-h-[320px] border-r border-border/60 p-3 last:border-r-0">
        <header className="mb-3 flex items-center justify-between px-1 py-1">
          <div className="flex items-center gap-2"><span className="size-1.5 rounded-full" style={{ background: column.color }} /><h3 className="text-xs font-semibold uppercase tracking-[0.08em]">{column.label}</h3></div>
          {/* The cards on THIS page: the server's total is in the pager under the list. */}
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{columnCountText(column.tasks.length)}</span>
        </header>
        <div className="space-y-3">{column.tasks.map((task) => {
          const initials = task.assignee.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '—'
          // The card's top edge is the priority's own colour when the server gave it one (Urgent has one like the rest), else the product's colour for the four levels, else neutral.
          const own = ownColour(priorityOptions.find((option) => option.name === task.priority)?.color)
          const accent = priorityTone(task.priority).edge
          const due = dueDisplay(task, formatShortDate, 'No date')
          return <button key={task.id} data-task-open={task.id} onClick={() => onSelect(task)} style={own ? { borderTopColor: own } : undefined} className={`w-full rounded-2xl border border-t-2 bg-background p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${accent}`}>
            <PriorityBadge priority={task.priority} className="border-0 bg-transparent px-0 py-0 text-[10px] uppercase" />
            <h4 className="mt-3 line-clamp-2 min-h-10 text-sm font-semibold leading-5">{task.title}</h4>
            {/* A card is itself a button, so the chip is text here (a link inside a button is invalid HTML); the panel it opens has the link. */}
            <TaskSourceChip source={task.source} linked={false} className="mt-1.5" />
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-[11px] text-muted-foreground">
              {due.kind === 'ongoing' ? <OngoingBadge /> : <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" aria-hidden="true" />{due.text}</span>}
              <span title={task.assignee} className="flex size-6 items-center justify-center rounded-full border border-primary/20 bg-primary/5 text-[9px] font-semibold text-primary">{initials}</span>
            </div>
          </button>
        })}</div>
      </section>)}
    </div>
  </div>
}

/**
 * Status and priority spread, from the SERVER's counts across the whole scope.
 * This used to tally the 25 tasks on the Tasks page and present the result as
 * the organisation's distribution; a Dashboard of 700 tasks reported the shape
 * of one page of them.
 */
function TaskAnalytics({ summary }: { summary: WorkspaceSummary }) {
  const statuses = Object.keys(statusLabels) as TaskStatus[]
  const total = statuses.reduce((sum, status) => sum + summary.by_status[status], 0)
  const prioritised = summary.by_priority.reduce((sum, row) => sum + row.count, 0)
  return <div className="space-y-4">
    <div className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader><CardTitle>Status Distribution</CardTitle></CardHeader><CardContent className="space-y-4">{statuses.map((status) => { const count = summary.by_status[status]; return <div key={status}><div className="mb-1 flex items-center justify-between text-sm"><StatusBadge status={status} label={statusLabels[status]} /><span className="tabular-nums">{count} <span className="text-xs text-muted-foreground">({total ? Math.round(count * 100 / total) : 0}%)</span></span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${total ? count * 100 / total : 0}%` }} /></div></div> })}</CardContent></Card>
      <Card><CardHeader><CardTitle>Priority Distribution</CardTitle></CardHeader><CardContent className="space-y-3">{summary.by_priority.length ? summary.by_priority.map((row) => <div key={row.priority}><div className="mb-1 flex items-center justify-between text-sm"><PriorityBadge priority={row.priority === 'None' ? null : row.priority} />{row.priority === 'None' && <span className="text-xs text-muted-foreground">No priority</span>}<span className="tabular-nums">{row.count} <span className="text-xs text-muted-foreground">({prioritised ? Math.round(row.count * 100 / prioritised) : 0}%)</span></span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/70" style={{ width: `${prioritised ? row.count * 100 / prioritised : 0}%` }} /></div></div>) : <p className="text-sm text-muted-foreground">No tasks to show.</p>}</CardContent></Card>
    </div>
    <TeamWorkloadPanel />
  </div>
}

/**
 * Per-assignee active/overdue counts, from the real getWorkspaceWorkload
 * endpoint - already functional, zero backend changes needed, just never
 * called. Replaces the capability the old task-workload-view.tsx used to
 * provide (deleted as dead code: wrong generic Task[] type, and a
 * hardcoded maxCapacity = 5 guess with no server-side backing).
 *
 * The bar's scale is relative to the busiest person ON THIS TEAM, derived
 * from the response itself - not an invented capacity constant. The
 * endpoint returns no capacity figure at all, so none is shown.
 */
function TeamWorkloadPanel() {
  const [workload, setWorkload] = useState<Array<{ id: string; name: string; active_tasks: number; overdue_tasks: number }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    // Deferred so the load's first setState lands after this render.
    queueMicrotask(() => {
      if (!active) return
      taskService.getWorkspaceWorkload(getLaravelContext())
        .then((response) => { if (active) setWorkload(response.data) })
        .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load team workload.') })
        .finally(() => { if (active) setLoading(false) })
    })
    return () => { active = false }
  }, [])

  const maxActive = Math.max(1, ...workload.map((person) => person.active_tasks))
  const sorted = [...workload].sort((a, b) => b.active_tasks - a.active_tasks)
  // Active work only: the server leaves a person's standing responsibilities out of these numbers, so 21 organizations looked after is not "21 active".

  return <Card>
    <CardHeader><CardTitle>Team Workload</CardTitle></CardHeader>
    <CardContent>
      {loading ? <div className="flex h-24 items-center justify-center"><Spinner /></div>
        : error ? <p className="text-sm text-destructive">{error}</p>
        : !sorted.length ? <p className="text-sm text-muted-foreground">No active assignments to show.</p>
        : <div className="space-y-4">{sorted.map((person) => {
          const bar = workloadBar(person, maxActive)
          return (
            <div key={person.id}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium">{person.name}</span>
                <span className="text-muted-foreground">
                  {person.active_tasks} active
                  {person.overdue_tasks > 0 && <span className="ml-2 font-semibold text-destructive">{person.overdue_tasks} overdue</span>}
                </span>
              </div>
              {/* The bar says in words what it draws, for anyone who cannot see it. */}
              <div role="progressbar" aria-label={bar.text} aria-valuemin={0} aria-valuemax={bar.max} aria-valuenow={bar.now} className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${bar.percent}%` }} />
              </div>
            </div>
          )
        })}</div>}
    </CardContent>
  </Card>
}

function formatDueDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString() : '—'
}

function formatShortDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'No date'
}
