'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutGrid,
  List,
  ListChecks,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { StatusBadge } from '@/components/ui/status-badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { cardQuery, columnCountText, dueDisplay, formatDueDay, groupFromSearch, type MyTaskCard } from '@/lib/task/ongoing-display'
import { priorityChoices } from '@/lib/task/priority-choices'
import { ongoingLast } from '@/lib/task/task-kind'
import { readTaskParam, withoutTaskParam } from '@/lib/task/task-link'
import { taskService } from '@/services/task'
import { OngoingBadge } from './ongoing-badge'
import { PriorityBadge } from './priority-badge'
import { PriorityLabelsProvider } from './priority-labels'
import type {
  MyTask,
  MyTaskGroup,
  MyTaskSummary,
  TaskPagination,
  TaskPriorityOption,
  TaskStatus,
  TaskStatusOption,
} from '@/types/task-management'

/**
 * Fallback vocabulary for the first render, before the API answers. A tenant's
 * custom statuses replace this once `filters.status_options` arrives.
 */
const SYSTEM_STATUS_OPTIONS: TaskStatusOption[] = (
  [['PENDING', 'Pending'], ['IN-PROGRESS', 'In Progress'], ['ON HOLD', 'On Hold'], ['COMPLETED', 'Completed']] as const
).map(([category, name], index) => ({
  id: null, name, category, color: null, sort_order: index, is_system: true, active: true,
}))
import { MyTaskDetailsDrawer } from './my-task-details-drawer'
import { QuickAddTaskBar } from './quick-add-task-bar'
import { SupportQueuePanel } from './support-queue-panel'
import { TaskSourceChip } from './task-source-chip'
import { TaskReminderToast } from './task-reminder-toast'
import { WorkspaceBulkActionBar } from './workspace-bulk-action-bar'
import { bulkResultMessage } from './bulk-result-message'

const EMPTY_SUMMARY: MyTaskSummary = {
  due_today: 0,
  on_hold: 0,
  in_progress: 0,
  completed_this_month: 0,
}

const EMPTY_PAGINATION: TaskPagination = {
  current_page: 1,
  last_page: 1,
  per_page: 20,
  total: 0,
}

const GROUPS: Array<{ value: MyTaskGroup; label: string }> = [
  { value: 'all', label: 'All Tasks' },
  { value: 'today', label: 'Today' },
  { value: 'due_today', label: 'Today Due' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'recent', label: 'Recent' },
  { value: 'subordinates', label: 'Subordinate Tasks' },
  // Standing responsibilities (the organizations this person looks after): no date, so they are not in Today, Today Due or Upcoming, and are listed here instead.
  { value: 'ongoing', label: 'Ongoing responsibilities' },
]

export function MyTasksView() {
  const [tasks, setTasks] = useState<MyTask[]>([])
  const [summary, setSummary] = useState(EMPTY_SUMMARY)
  const [pagination, setPagination] = useState(EMPTY_PAGINATION)
  const [group, setGroup] = useState<MyTaskGroup>('all')
  const [status, setStatus] = useState<string>('all')
  const [statusOptions, setStatusOptions] = useState<TaskStatusOption[]>(SYSTEM_STATUS_OPTIONS)
  // A priority is a name: the organisation's own list (Urgent, High, Medium, Low and any it added), as the server sends it with each answer. Null until the first answer.
  const [priorityOptions, setPriorityOptions] = useState<TaskPriorityOption[] | null>(null)
  const [priority, setPriority] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [view, setView] = useState<'list' | 'board'>('list')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [message, setMessage] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  /** "Finished this month" opens the work finished since the 1st, not every completed task there has ever been: `YYYY-MM-DD`, or null. */
  const [completedSince, setCompletedSince] = useState<string | null>(null)
  /** The address is read once, before the first load, so a link to `?group=ongoing` opens on it without loading the wrong list first. */
  const [addressRead, setAddressRead] = useState(false)

  useEffect(() => {
    queueMicrotask(() => {
      const named = groupFromSearch(window.location.search)
      if (named) setGroup(named)
      // `?task=<id>` (a ticket's task card and a CRM record's "Task in My Tasks" link here) opens that task's panel. Read once, then taken out of the address, so a refresh returns to the list.
      const wanted = readTaskParam(window.location.search)
      if (wanted) {
        window.history.replaceState(window.history.state, '', withoutTaskParam(window.location.href))
        setSelectedTaskId(wanted)
      }
      setAddressRead(true)
    })
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setSearch(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadTasks = useCallback(async () => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    // A selection from a different page/filter/group is about to disappear
    // from `tasks` - see task-workspace.tsx's identical load()-time reset.
    setSelectedIds(new Set())
    try {
      const response = await taskService.getMyTasks(context, {
        group,
        search: search || undefined,
        status: status === 'all' ? undefined : status,
        priority: priority === 'all' ? undefined : priority,
        completedSince: completedSince ?? undefined,
        page,
        perPage: 20,
      })
      setTasks(response.data.tasks)
      setSummary(response.data.summary)
      setPagination(response.data.pagination)
      if (response.data.filters.status_options?.length) {
        setStatusOptions(response.data.filters.status_options)
      }
      if (response.data.filters.priority_options?.length) {
        setPriorityOptions(response.data.filters.priority_options)
      }
    } catch (reason) {
      setTasks([])
      setError(reason instanceof Error ? reason.message : 'Unable to load tasks.')
    } finally {
      setLoading(false)
    }
  }, [completedSince, group, page, priority, search, status])

  useEffect(() => {
    if (!addressRead) return
    // Deferred so the load's first setState lands after this render.
    queueMicrotask(() => {
      void loadTasks()
    })
  }, [addressRead, loadTasks, reloadKey])

  function selectGroup(nextGroup: MyTaskGroup) {
    setGroup(nextGroup)
    setCompletedSince(null)
    setPage(1)
  }

  /** A card opens the list it counts: the same group, status and window the number was made from. */
  function openCard(card: MyTaskCard) {
    const query = cardQuery(card)
    setGroup(query.group); setStatus(query.status); setCompletedSince(query.completedSince); setPage(1)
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

  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${selectedIds.size} selected task${selectedIds.size === 1 ? '' : 's'}?`)) return
    setBulkBusy(true); setError('')
    try {
      const response = await taskService.bulkDeleteTasks(getLaravelContext(), Array.from(selectedIds))
      setMessage(bulkResultMessage('Deleted', response.data))
      clearSelection(); setReloadKey((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to delete the selected tasks.')
    } finally { setBulkBusy(false) }
  }

  // Each card opens exactly what it counts (lib/task/ongoing-display.ts cardQuery): "Finished this month" is the work finished since the 1st, not all-time.
  const cards = useMemo(() => [
    { title: 'Due Today', value: summary.due_today, subtitle: 'Requires action today', icon: Clock, card: 'due_today' as const },
    { title: 'On Hold', value: summary.on_hold, subtitle: 'Waiting for progress', icon: AlertCircle, card: 'on_hold' as const },
    { title: 'In Progress', value: summary.in_progress, subtitle: 'Currently being worked', icon: ListChecks, card: 'in_progress' as const },
    { title: 'Completed', value: summary.completed_this_month, subtitle: 'Finished this month', icon: CheckCircle2, card: 'completed_this_month' as const },
  ], [summary])

  // The All tab keeps the responsibilities, after the dated work, each with its "Ongoing" badge.
  const shown = useMemo(() => (group === 'all' ? ongoingLast(tasks) : tasks), [group, tasks])

  return (
    <PriorityLabelsProvider options={priorityOptions}>
    <div className="flex h-full flex-col gap-6">
      <TaskReminderToast />
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My Tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your assigned work and verified reporting-line tasks</p>
        </div>
      </div>
      {/*
        The employee's own "jot this down" create path. This screen had no
        create affordance at all before this — the old "Assign Task" button
        above opened CreateTaskModal, an assigner's form (department/job-role/
        skills/KRA/KPA/observer); that stays removed, since this screen is a
        person's own work, not where someone assigns work to others.
      */}
      <QuickAddTaskBar onCreated={() => { setMessage('Task added.'); setReloadKey((value) => value + 1) }} />
      {message && <div role="status" className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">{message}</div>}
      {/* Tickets nobody holds yet, inside this screen (no sidebar entry of its own). Draws nothing unless the feature is on and somebody is waiting. */}
      <SupportQueuePanel onClaimed={(text) => { setMessage(text); setReloadKey((value) => value + 1) }} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Real buttons, so Enter and Space work (a Card with role="button" and a click handler ignored the keyboard). */}
        {cards.map(({ title, value, subtitle, icon: Icon, card }) => (
          <button key={title} type="button" onClick={() => openCard(card)} className="rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full cursor-pointer transition-colors hover:border-primary/40">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{title}</CardTitle>
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums">{value}</div>
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <div role="group" aria-label="Task groups" className="flex items-center gap-5 overflow-x-auto border-b">
        {GROUPS.map((item) => (
          <Button
            key={item.value}
            variant="ghost"
            aria-pressed={group === item.value}
            onClick={() => selectGroup(item.value)}
            className={cn(
              'h-auto shrink-0 rounded-none border-b-2 px-1 pb-3',
              group === item.value ? 'border-primary text-primary' : 'border-transparent text-muted-foreground',
            )}
          >
            {item.label}
            {item.value === 'ongoing' && summary.ongoing !== undefined && <span className="ml-1.5 tabular-nums text-muted-foreground">{summary.ongoing}</span>}
          </Button>
        ))}
      </div>
      {completedSince && (
        <div className="-mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 pl-3 pr-1 font-medium">
            Showing: finished since {formatDueDay(completedSince)}
            <button type="button" onClick={() => setCompletedSince(null)} aria-label="Remove the finished-this-month filter" className="rounded-full p-1 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border bg-card/40 p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search tasks"
              placeholder="Search title, description, or assigner…"
              className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <Select
            value={status}
            onChange={(value) => { setStatus(value); setCompletedSince(null); setPage(1) }}
            options={[
              // The tenant's vocabulary from the API, so administrator-defined
              // statuses are filterable instead of only the four system ones.
              { label: 'All Statuses', value: 'all' },
              ...statusOptions.map((option) => ({
                label: option.name, value: option.is_system ? option.category : option.name,
              })),
            ]}
            className="w-full sm:w-44"
          />
          <Select
            value={priority}
            onChange={(value) => { setPriority(value); setPage(1) }}
            options={[
              { label: 'All Priorities', value: 'all' },
              // The organisation's own list, as the server sent it (Urgent first); the three it has always had until the first answer.
              ...priorityChoices(priorityOptions).map((choice) => ({ label: choice.label, value: choice.name })),
            ]}
            className="w-full sm:w-40"
          />
        </div>

        <div className="flex rounded-lg border bg-muted/30 p-1">
          <Button variant="ghost" size="icon" aria-label="List view" onClick={() => setView('list')} className={view === 'list' ? 'bg-background text-primary shadow-sm' : ''}>
            <List className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Board view" onClick={() => setView('board')} className={view === 'board' ? 'bg-background text-primary shadow-sm' : ''}>
            <LayoutGrid className="size-4" />
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {loading ? (
          <div className="flex h-64 items-center justify-center rounded-xl border"><Spinner /></div>
        ) : error ? (
          <div className="flex h-64 flex-col items-center justify-center gap-4 rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
            <AlertCircle className="size-9 text-destructive" />
            <div><p className="font-semibold">Unable to load tasks</p><p className="text-sm text-muted-foreground">{error}</p></div>
            <Button variant="outline" onClick={() => setReloadKey((value) => value + 1)}>Try again</Button>
          </div>
        ) : view === 'list' ? (
          <TaskTable tasks={shown} onSelect={setSelectedTaskId} selectedIds={selectedIds} onToggle={toggleSelected} onToggleAll={toggleAllSelected} />
        ) : (
          <TaskBoard tasks={shown} onSelect={setSelectedTaskId} />
        )}
      </div>

      {!loading && !error && pagination.total > 0 && (
        <div className="flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">{pagination.total} task{pagination.total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <span>Page {pagination.current_page} of {pagination.last_page}</span>
            <Button variant="outline" size="sm" disabled={page >= pagination.last_page} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      )}

      <MyTaskDetailsDrawer
        taskId={selectedTaskId}
        open={selectedTaskId !== null}
        onClose={() => setSelectedTaskId(null)}
        onUpdated={() => setReloadKey((value) => value + 1)}
      />
      <WorkspaceBulkActionBar
        count={selectedIds.size}
        busy={bulkBusy}
        people={[]}
        allowReassign={false}
        onReassign={() => { /* not offered here */ }}
        onDelete={() => void bulkDelete()}
        onClear={clearSelection}
      />
    </div>
    </PriorityLabelsProvider>
  )
}

function TaskTable({ tasks, onSelect, selectedIds, onToggle, onToggleAll }: {
  tasks: MyTask[]
  onSelect: (id: string) => void
  selectedIds: Set<string>
  onToggle: (id: string) => void
  onToggleAll: (checked: boolean) => void
}) {
  const allSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id))
  // Below `sm` the secondary columns (assigned by, department, start, due, priority) fold into a line under the title, so the table is three columns and never scrolls sideways.
  const wide = 'hidden sm:table-cell'
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"><input type="checkbox" checked={allSelected} onChange={(event) => onToggleAll(event.target.checked)} aria-label="Select all tasks on this page" /></TableHead>
              <TableHead>Task</TableHead>
              <TableHead className={wide}>Assigned By</TableHead>
              <TableHead className={wide}>Department</TableHead>
              <TableHead className={wide}>Start Date</TableHead>
              <TableHead className={wide}>Due Date</TableHead>
              <TableHead className={wide}>Priority</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tasks.map((task) => (
              <TableRow key={task.id} className={cn('cursor-pointer', selectedIds.has(task.id) && 'bg-primary/5')} onClick={() => onSelect(task.id)}>
                <TableCell onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selectedIds.has(task.id)} onChange={() => onToggle(task.id)} aria-label={`Select ${task.title}`} /></TableCell>
                <TableCell>
                  {/* A real button, so a keyboard user can open the task and focus comes back to it when the panel closes (the panel looks for data-task-open). The row click stays for the mouse. */}
                  <button
                    type="button"
                    data-task-open={task.id}
                    onClick={(event) => { event.stopPropagation(); onSelect(task.id) }}
                    className="rounded-sm text-left font-medium outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {task.title}
                  </button>
                  <p className="max-w-[16rem] truncate text-xs text-muted-foreground sm:max-w-sm">{task.description || 'No description'}</p>
                  <TaskSourceChip source={task.source} className="mt-1" />
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:hidden">
                    <DueText task={task} />
                    <PriorityBadge priority={task.priority ?? task.task_type} />
                  </p>
                </TableCell>
                <TableCell className={wide}>{task.owner}</TableCell>
                <TableCell className={wide}>{task.department || '—'}</TableCell>
                <TableCell className={wide}>{task.planned_start_date ? formatDay(task.planned_start_date) : '—'}</TableCell>
                <TableCell className={wide}><DueText task={task} icon /></TableCell>
                <TableCell className={wide}><PriorityBadge priority={task.priority ?? task.task_type} /></TableCell>
                <TableCell><StatusBadge status={task.status} label={task.status_label || undefined} /></TableCell>
              </TableRow>
            ))}
            {tasks.length === 0 && (
              <TableRow><TableCell colSpan={8} className="h-44 text-center text-muted-foreground">No tasks match the selected filters.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function TaskBoard({ tasks, onSelect }: { tasks: MyTask[]; onSelect: (id: string) => void }) {
  const statuses: TaskStatus[] = ['PENDING', 'IN-PROGRESS', 'ON HOLD', 'COMPLETED']
  return (
    <div className="grid min-h-80 gap-3 overflow-x-auto lg:grid-cols-4">
      {statuses.map((status) => {
        const matching = tasks.filter((task) => task.status === status)
        return (
          <section key={status} className="min-w-60 rounded-xl border bg-muted/10 p-3">
            {/* The number is the cards on THIS page: the footer below holds the total. */}
            <div className="mb-3 flex items-center justify-between"><StatusBadge status={status} /><span className="text-xs text-muted-foreground">{columnCountText(matching.length)}</span></div>
            <div className="space-y-3">
              {matching.map((task) => (
                <button key={task.id} type="button" data-task-open={task.id} onClick={() => onSelect(task.id)} className="w-full rounded-xl border bg-card p-4 text-left shadow-sm outline-none transition hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
                  <p className="text-sm font-semibold">{task.title}</p>
                  {/* A card is itself a button, so the chip is text here: a link inside a button is invalid HTML. The task panel it opens has the link. */}
                  <TaskSourceChip source={task.source} linked={false} className="mt-1.5" />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><DueText task={task} /><span aria-hidden="true">·</span><PriorityBadge priority={task.priority ?? task.task_type} />
                    {/* Columns are the system categories, so a custom label is
                        only visible if the card carries it. */}
                    {task.status_label && <StatusBadge status={task.status} label={task.status_label} size="sm" />}</div>
                </button>
              ))}
              {matching.length === 0 && <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">No tasks</div>}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** The word where the due date goes: "Ongoing" for a responsibility, the date for an action, and "No due date" for a task somebody left undated. */
function DueText({ task, icon = false }: { task: MyTask; icon?: boolean }) {
  const due = dueDisplay(task, formatDay, 'No due date')
  if (due.kind === 'ongoing') return <OngoingBadge />
  return <span className="flex items-center gap-2">{icon && <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />}{due.text}</span>
}

function formatDay(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
