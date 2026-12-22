'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { civilFromDays, formatSpan, parseDay } from '@/lib/gantt/dates'
import { proposeMoveDependents, type MoveDependentsProposal } from '@/lib/gantt/deps'
import type { DragIntent } from '@/lib/gantt/intents'
import { barKeyAction, BAR_KEY_HELP, describePlan, liveMessage, treeKeyAction } from '@/lib/gantt/keyboard'
import { ancestorKeys, visibleKeys, type LayoutRow } from '@/lib/gantt/layout'
import { moveability, taskOf, windowOf, type RowKey, type TaskId } from '@/lib/gantt/model'
import { deltaDaysFromPx, type GanttScale, type Timeline } from '@/lib/gantt/scale'
import { cn } from '@/lib/utils'
import type { GanttFeedParams } from '@/types/gantt'
import { buildChartModel, chartRange, type ChartModel } from './chart-model'
import type { DragPart } from './drag'
import type { FilterNames } from './filter-chips'
import { activeFilterCount, listOf, mergeFilters, type GanttFilters } from './filters'
import { GanttChart, type GanttChartHandle } from './gantt-chart'
import { GanttController, type MoveOutcome } from './gantt-controller'
import { GanttDatePopover, GanttEventPopover, GanttMilestonePopover, type DatesTask, type Measurable, type SaveDates } from './gantt-date-popover'
import type { GanttFilterFeatures } from './gantt-filters-popover'
import { GanttLegend } from './gantt-legend'
import { MoveDependents } from './gantt-move-dependents'
import { ConflictBanner, FailureBanner, NoticeBanner, ReadOnlyBanner, SkippedNote, ViolationStrip } from './gantt-notices'
import type { RowHandlers } from './gantt-row'
import { GanttEmpty, GanttError, GanttSkeleton, GanttTooMany } from './gantt-states'
import { GanttToolbar } from './gantt-toolbar'
import { GanttTray } from './gantt-tray'
import { dueText, rowTitle, savingText } from './text'
import { useFilterOptions } from './use-filter-options'
import { usePointerDrag } from './use-pointer-drag'

/**
 * THE REUSABLE GANTT (Docs/support-projects/briefs/B2-split.md: the frozen interface; CONTRACT D15: our own component on the B1 core).
 *
 * `GanttView` owns its data: it reads the feed, keeps the moves that are on their way, writes through the schedule routes, refetches by B1's policy and says what happened. A host passes a
 * query and a few callbacks and nothing else. It knows nothing about its host: a project's Timeline tab, the list's Timeline view and the Dependencies screen all draw it the same way.
 *
 * The pieces, each in its own file: the controller (data and moves; no DOM), the chart model (range, layout, lines; pure), the treegrid (rows, shapes, the two layers), the toolbar, the
 * notices, the legend, the tray, the dates popover, the three states. This file joins them and holds what a person is doing right now: which row is selected, which group is folded, which
 * drag is under way, which popover is open.
 *
 * ── HOW A MOVE HAPPENS, WHICHEVER WAY IT IS MADE ─────────────────────────────
 *
 *   a drag of the bar or of a resize zone   usePointerDrag -> a preview that is drawn through the same `shown` overlay a pending move uses -> on release `controller.commit`
 *   an arrow key on a bar                   barKeyAction -> `controller.move` (planned like a drag, committed at once, announced)
 *   typed or stepped dates                  the dates popover -> `controller.plan` + `controller.commit`, a refusal written in the popover
 *   a chip from the tray                    a drag onto a day, or its Schedule button -> the same popover
 *
 * and every one ends in `controller.commit`, which shows the new dates at once, sends one request, keeps the bar there until the server answers and puts it back if the server says no.
 */

export { NO_GANTT_FILTERS, type GanttFilters } from './filters'
export type { GanttFilterFeatures } from './gantt-filters-popover'

export interface GanttViewProps {
  /** What to draw: the feed query of lib/gantt/feed-query.ts (project(s), from / to, include). A change refetches. */
  params: GanttFeedParams
  /** 'day' | 'week' | 'month' (controlled, so a host can keep it in the URL). */
  scale: GanttScale
  onScaleChange: (scale: GanttScale) => void
  /** Controlled for the same reason. */
  filters: GanttFilters
  onFiltersChange: (filters: GanttFilters) => void
  /** Which filters beyond Assignee, Status and Department the toolbar offers. Left out: those three only, as before the merge. */
  filterFeatures?: GanttFilterFeatures
  /** The host opens its own task editor; the Gantt never edits a task's text itself. */
  onOpenTask: (taskId: string) => void
  /** Host buttons for the toolbar's right end ("+ Task", "Link ticket"). */
  actions?: ReactNode
  /** Shown instead of the chart when the feed has no rows. */
  empty?: ReactNode
  /** When set, every move is refused with this sentence (the bars are shown disabled with the reason). */
  readOnlyReason?: string
  /**
   * Take the whole height of the parent (which must be a bounded flex column): the toolbar stays on top, the chart takes what is left and scrolls inside itself with its header held, and the
   * tray and the legend stay at the foot. Left off, the chart is as tall as 72 % of the window at most and the page scrolls (the Dependencies tab).
   */
  fill?: boolean
  className?: string
}

const SCALE_LABEL: Record<GanttScale, string> = { day: 'day', week: 'week', month: 'month' }

/** A click that arrives this soon after a drag was let go is the drag's own click, not a new one. */
const CLICK_AFTER_DRAG_MS = 400

interface BarContext {
  key: RowKey
  taskId: TaskId
  part: DragPart
  timeline: Timeline
}

type PopoverState = { kind: 'dates'; taskId: TaskId; key: RowKey | null } | { kind: 'milestone'; key: RowKey } | { kind: 'event'; key: RowKey }

function intentFor(part: DragPart, deltaDays: number): DragIntent {
  switch (part) {
    case 'resize-start':
      return { kind: 'resize-start', deltaDays }
    case 'resize-end':
      return { kind: 'resize-end', deltaDays }
    case 'add-start':
      return { kind: 'add-start', deltaDays }
    default:
      return { kind: 'move', deltaDays }
  }
}

function partOf(event: PointerEvent<HTMLElement>): DragPart {
  const found = (event.target as HTMLElement).closest('[data-gantt-part]')?.getAttribute('data-gantt-part')
  return found === 'resize-start' || found === 'resize-end' || found === 'add-start' ? found : 'move'
}

export function GanttView({ params, scale, onScaleChange, filters, onFiltersChange, filterFeatures, onOpenTask, actions, empty, readOnlyReason, fill = false, className }: GanttViewProps) {
  const [controller] = useState(() => new GanttController())
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  const chart = useRef<GanttChartHandle>(null)
  const uid = useId()
  const trayId = `${uid}-tray`
  const helpId = `${uid}-keys`

  // The query as text, so that a host that builds `params` anew on every render does not refetch on every render.
  const queryKey = JSON.stringify(mergeFilters(params, filters))
  const query = useMemo(() => JSON.parse(queryKey) as GanttFeedParams, [queryKey])
  useEffect(() => {
    controller.connect()
    return () => controller.disconnect()
  }, [controller])
  useEffect(() => {
    controller.setQuery(query)
  }, [controller, query])
  useEffect(() => {
    controller.setReadOnlyReason(readOnlyReason ?? null)
  }, [controller, readOnlyReason])

  const [collapsed, setCollapsed] = useState<ReadonlySet<RowKey>>(() => new Set())
  const [activeKey, setActiveKey] = useState<RowKey | null>(null)
  const [selectedKey, setSelectedKey] = useState<RowKey | null>(null)
  const [trayOpen, setTrayOpen] = useState(true)
  const [edges, setEdges] = useState({ left: false, right: false })
  const [drag, setDrag] = useState<{ taskId: TaskId; outcome: MoveOutcome } | null>(null)
  const [dropDay, setDropDay] = useState<number | null>(null)
  const [popover, setPopover] = useState<PopoverState | null>(null)
  const anchorRef = useRef<Measurable | null>(null)
  const originRef = useRef<HTMLElement | null>(null)
  const closedTask = useRef<TaskId | null>(null)
  const lastDragEnd = useRef(-Infinity)
  const lastDays = useRef<number | null>(null)
  const refusedOnce = useRef(false)

  const { feed, shown } = snapshot
  const { options, ensure: ensureOptions, searchProjects } = useFilterOptions({ wantProjects: filterFeatures?.projects === true })
  // A choice that arrived in the address has to be named on its chip before anyone opens the popover.
  const hasChoice = filters.assigneeIds.length > 0 || filters.departmentId !== null || listOf(filters.projectIds).length > 0
  useEffect(() => {
    if (hasChoice) ensureOptions()
  }, [hasChoice, ensureOptions])
  // On a timeline that is a portfolio the person may be chosen from everybody; on one project, from the people who have work on it.
  const people = useMemo(() => {
    const known = new Map<string, string>()
    if (filterFeatures?.projects === true) for (const user of options.users) known.set(user.id, user.name)
    for (const person of snapshot.people) known.set(person.id, person.name)
    return [...known].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [filterFeatures?.projects, options.users, snapshot.people])
  const projectsKnown = useMemo(() => {
    const known = new Map<string, { id: string; name: string; projectId: string | null }>()
    for (const project of snapshot.projects) known.set(project.id, project)
    for (const project of options.projects) known.set(project.id, project)
    return [...known.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [snapshot.projects, options.projects])
  const chipNames = useMemo<FilterNames>(
    () => ({
      projects: new Map(projectsKnown.map((project) => [project.id, project.name])),
      workstreams: new Map(snapshot.workstreams.map((workstream) => [workstream.id, workstream.name])),
      people: new Map(people.map((person) => [person.id, person.name])),
      departments: new Map((options.departments ?? []).map((department) => [department.id, department.name])),
    }),
    [projectsKnown, snapshot.workstreams, people, options.departments],
  )
  const appliedRange = feed?.meta.range ?? null
  // The chart is read again when a filter changes, and that is an update nobody sees happen: say how many filters are on, but not for the filters the page opened with.
  const filterCount = activeFilterCount(filters)
  const announcedCount = useRef(filterCount)
  useEffect(() => {
    if (announcedCount.current === filterCount) return
    announcedCount.current = filterCount
    controller.announce(filterCount === 0 ? 'Filters cleared' : filterCount === 1 ? '1 filter applied' : `${filterCount} filters applied`)
  }, [controller, filterCount])
  const referenceYear = feed ? civilFromDays(feed.meta.today).year : new Date().getFullYear()

  const overlay = useMemo(() => (drag && drag.outcome.ok ? new Map([[drag.taskId, drag.outcome.target]]) : undefined), [drag])
  const floating = useMemo(() => {
    if (!drag) return null
    const outcome = drag.outcome
    if (outcome.ok) return { taskId: drag.taskId, text: describePlan(outcome, referenceYear) }
    return outcome.code === 'unchanged' ? null : { taskId: drag.taskId, text: outcome.message }
  }, [drag, referenceYear])

  // The range comes from the feed and the moves on their way, NOT from a drag under way: a bar pulled past the edge must not stretch the timeline under the pointer.
  const range = useMemo(() => (feed ? chartRange(feed, scale, shown) : null), [feed, scale, shown])
  const model = useMemo<ChartModel | null>(() => (feed && range ? buildChartModel({ feed, scale, range, collapsed, shown, overlay }) : null), [feed, scale, range, collapsed, shown, overlay])
  const modelRef = useRef<ChartModel | null>(null)
  useLayoutEffect(() => {
    modelRef.current = model
  })

  // What a screen reader is told about the dependency lines of a task: the sentence of each, at both ends.
  const notes = useMemo(() => {
    const byTask = new Map<TaskId, string[]>()
    for (const drawn of model?.edges ?? []) {
      for (const taskId of [drawn.edge.predecessorTaskId, drawn.edge.successorTaskId]) byTask.set(taskId, [...(byTask.get(taskId) ?? []), drawn.label])
    }
    return byTask
  }, [model])
  const notesFor = (item: LayoutRow): readonly string[] => (item.taskId === null ? [] : (notes.get(item.taskId) ?? []))

  /* ── what a task may do, and what a popover shows of it ──────────────── */

  const blockedFor = (item: LayoutRow): string | null => {
    // An event has no task to move and says why: its days belong to the Task Calendar.
    if (item.row.kind === 'event') return item.moveability?.reason ?? null
    if (item.taskId === null) return null
    const entry = snapshot.pending.entries[item.taskId]
    return readOnlyReason ?? item.moveability?.reason ?? (entry?.phase === 'conflict' ? 'Choose Use mine or Keep theirs for this task first.' : null)
  }

  const datesTask = (taskId: TaskId): DatesTask | null => {
    if (!feed) return null
    const key = feed.keysByTaskId.get(taskId)?.[0]
    const row = key === undefined ? undefined : feed.byKey.get(key)
    const task = row ? taskOf(row) : null
    if (!row || !task || key === undefined) return null
    let projectWindow: DatesTask['projectWindow'] = null
    for (const above of ancestorKeys(feed, key)) {
      const parent = feed.byKey.get(above)
      if (parent && parent.kind === 'project') {
        projectWindow = { start: parent.start, due: parent.due }
        break
      }
    }
    const entry = snapshot.pending.entries[taskId]
    return {
      taskId,
      title: rowTitle(row),
      window: shown.get(taskId) ?? windowOf(task),
      blockedReason: readOnlyReason ?? moveability(task).reason ?? (entry?.phase === 'conflict' ? 'Choose Use mine or Keep theirs for this task first.' : null),
      projectWindow,
    }
  }

  /* ── groups, selection, focus ────────────────────────────────────────── */

  const setGroup = (key: RowKey, open: boolean) => {
    if (!feed || !model) return
    const next = new Set(collapsed)
    if (open) next.delete(key)
    else next.add(key)
    setCollapsed(next)
    const title = feed.byKey.get(key)?.title ?? ''
    if (open) controller.announce(liveMessage({ type: 'expanded', title, rows: visibleKeys(model.feed, next).length - visibleKeys(model.feed, collapsed).length }))
    else controller.announce(liveMessage({ type: 'collapsed', title }))
  }

  const focusRowAt = (index: number, cell: number | null) => {
    const target = model?.layout.rows[index]
    if (!target) return
    setActiveKey(target.key)
    chart.current?.focusRow(target.key, cell)
  }

  const showFirstViolation = () => {
    const edge = model?.violated[0]
    const row = edge ? model?.layout.byTaskId.get(edge.edge.successorTaskId) : undefined
    if (!row) return
    setSelectedKey(row.key)
    setActiveKey(row.key)
    chart.current?.scrollRowIntoView(row.index)
    if (row.geometry.type === 'bar') chart.current?.scrollToDay(row.geometry.startDay)
    else if (row.geometry.type === 'deadline') chart.current?.scrollToDay(row.geometry.day)
    queueMicrotask(() => chart.current?.focusShape(row.key))
  }

  /* ── popovers ────────────────────────────────────────────────────────── */

  const openAt = (next: PopoverState, anchor: HTMLElement | null, origin: HTMLElement | null) => {
    anchorRef.current = anchor ? { getBoundingClientRect: () => anchor.getBoundingClientRect() } : null
    originRef.current = origin
    setPopover(next)
  }

  const closePopover = () => {
    if (popover?.kind === 'dates') closedTask.current = popover.taskId
    else closedTask.current = null
    setPopover(null)
  }

  /** Focus goes back to what opened the popover; when that is gone (a chip that became a bar) to the bar the task now has. */
  const returnFocus = () => {
    const origin = originRef.current
    if (origin && origin.isConnected) {
      origin.focus()
      return
    }
    const taskId = closedTask.current
    const row = taskId === null ? undefined : modelRef.current?.layout.byTaskId.get(taskId)
    if (row) chart.current?.focusShape(row.key)
  }

  const saveDates = (taskId: TaskId, dates: SaveDates): string | null => {
    const outcome = controller.plan(taskId, { kind: 'set', ...dates })
    if (outcome.ok) {
      controller.commit(outcome)
      closePopover()
      return null
    }
    if (outcome.code === 'unchanged') {
      closePopover()
      return null
    }
    return outcome.message
  }

  /* ── the drag of a bar ───────────────────────────────────────────────── */

  const preview = (context: BarContext, deltaX: number) => {
    const days = deltaDaysFromPx(context.timeline, deltaX)
    if (days === lastDays.current) return
    lastDays.current = days
    const outcome = controller.plan(context.taskId, intentFor(context.part, days))
    // A bar that may not be moved says why once, as soon as the pointer has really started to drag it.
    if (!outcome.ok && outcome.code !== 'unchanged' && !refusedOnce.current) {
      refusedOnce.current = true
      controller.refuse(outcome)
    }
    setDrag({ taskId: context.taskId, outcome })
  }

  const endDrag = () => {
    lastDays.current = null
    refusedOnce.current = false
    lastDragEnd.current = performance.now()
    setDrag(null)
  }

  const barDrag = usePointerDrag<BarContext>({
    onStarted: (context, deltaX) => preview(context, deltaX),
    onMoved: (context, deltaX) => preview(context, deltaX),
    onCommitted: (context, deltaX) => {
      const days = deltaDaysFromPx(context.timeline, deltaX)
      const outcome = controller.plan(context.taskId, intentFor(context.part, days))
      if (outcome.ok) controller.commit(outcome)
      else if (!refusedOnce.current) controller.refuse(outcome)
      endDrag()
    },
    onAborted: (context, _reason, wasDragging) => {
      endDrag()
      if (wasDragging) controller.announce(liveMessage({ type: 'cancelled' }, { title: feed?.byKey.get(context.key)?.title }))
    },
  })

  /* ── the keys ────────────────────────────────────────────────────────── */

  const focusNeighbour = (item: LayoutRow, rowDelta: -1 | 1) => {
    const rows = model?.layout.rows
    if (!rows) return
    for (let index = item.index + rowDelta; index >= 0 && index < rows.length; index += rowDelta) {
      if (rows[index].geometry.type === 'none' || rows[index].geometry.type === 'summary') continue
      setActiveKey(rows[index].key)
      chart.current?.focusShape(rows[index].key)
      return
    }
  }

  const onShapeKeyDown = (event: KeyboardEvent<HTMLElement>, item: LayoutRow) => {
    const action = barKeyAction(event)
    if (action.type === 'none' || action.type === 'cancel') return
    if (action.type === 'intent') {
      if (item.row.kind === 'event') {
        // A locked row is never moved by a key; it says why, so the key is not silent.
        event.preventDefault()
        controller.announce(`${item.row.title} is locked. ${item.moveability?.reason ?? ''}`.trim())
        return
      }
      if (item.taskId === null) return
      event.preventDefault()
      controller.move(item.taskId, action.intent)
      return
    }
    event.preventDefault()
    if (action.type === 'open-popover') openFor(item, event.currentTarget)
    else focusNeighbour(item, action.rowDelta)
  }

  const openFor = (item: LayoutRow, element: HTMLElement) => {
    if (item.row.kind === 'milestone') openAt({ kind: 'milestone', key: item.key }, element, element)
    else if (item.row.kind === 'event') openAt({ kind: 'event', key: item.key }, element, element)
    else if (item.taskId !== null) openAt({ kind: 'dates', taskId: item.taskId, key: item.key }, element, element)
  }

  const onTreeKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!model) return
    const target = event.target as HTMLElement
    const rowElement = target.closest<HTMLElement>('[data-gantt-row]')
    if (!rowElement || target.closest('[data-gantt-cell="shape"]')) return
    const key = rowElement.getAttribute('data-gantt-row') as string
    const item = model.layout.byKey.get(key)
    if (!item) return
    const cells = chart.current?.cellsOf(key) ?? []
    const cell = target === rowElement ? null : cells.indexOf(target)
    // A key pressed on something that is neither the row nor one of its controls (the chevron) is that control's own.
    if (cell === -1) return
    const result = treeKeyAction(event, { row: item.index, cell }, { rowCount: model.layout.rows.length, cellCount: cells.length, hasChildren: item.hasChildren, expanded: item.expanded })
    switch (result.type) {
      case 'none':
        return
      case 'focus':
        event.preventDefault()
        focusRowAt(result.focus.row, result.focus.cell)
        return
      case 'expand':
        event.preventDefault()
        setGroup(item.key, true)
        return
      case 'collapse':
        event.preventDefault()
        setGroup(item.key, false)
        return
      case 'activate':
        // Enter on a button is that button's own click.
        if (cell !== null) return
        event.preventDefault()
        if (item.hasChildren) setGroup(item.key, item.expanded === false)
        else if (item.row.kind === 'milestone') openAt({ kind: 'milestone', key: item.key }, rowElement, rowElement)
        else if (item.row.kind === 'event') openAt({ kind: 'event', key: item.key }, rowElement, rowElement)
        else if (item.taskId !== null) onOpenTask(item.taskId)
        return
    }
  }

  /* ── what the rows do ────────────────────────────────────────────────── */

  const rowHandlers: RowHandlers = {
    onToggle: (key) => setGroup(key, collapsed.has(key)),
    onSelect: (key) => {
      setSelectedKey(key)
      setActiveKey(key)
    },
    onOpenTitle: (item) => {
      if (item.row.kind === 'milestone' || item.row.kind === 'event') {
        const title = chart.current?.cellsOf(item.key)[0] ?? null
        openAt({ kind: item.row.kind, key: item.key }, title, title)
      } else if (item.taskId !== null) onOpenTask(item.taskId)
    },
    onRowFocus: (item) => setActiveKey(item.key),
    shape: {
      dragFor: (item) => {
        const taskId = item.taskId
        const timeline = model?.timeline
        if (taskId === null || !timeline || item.geometry.type === 'summary' || item.geometry.type === 'milestone' || item.geometry.type === 'event') return undefined
        return barDrag.dragProps((event) => ({ key: item.key, taskId, part: partOf(event), timeline }))
      },
      onClick: (event, item) => {
        setSelectedKey(item.key)
        setActiveKey(item.key)
        if (performance.now() - lastDragEnd.current < CLICK_AFTER_DRAG_MS) return
        openFor(item, event.currentTarget)
      },
      onKeyDown: onShapeKeyDown,
      onFocus: (item) => setActiveKey(item.key),
    },
  }

  /* ── the tray ────────────────────────────────────────────────────────── */

  const dropOnDay = (taskId: TaskId, day: number | null) => {
    if (day === null) {
      controller.announce('Dropped outside the timeline. Nothing changed')
      return
    }
    controller.move(taskId, { kind: 'drop', day })
  }

  const computeProposal = (): MoveDependentsProposal | null => {
    if (!feed || !model) return null
    const roots = [...new Set(model.violated.map((edge) => edge.edge.predecessorTaskId))]
    return proposeMoveDependents({ feed, shown, rootTaskIds: roots })
  }

  /* ── what is drawn ───────────────────────────────────────────────────── */

  const unscheduled = model?.layout.unscheduled ?? []
  const savingCount = snapshot.saving.size
  const trayBlocked = (item: (typeof unscheduled)[number]): string | null => readOnlyReason ?? item.moveability.reason
  const failures = Object.entries(snapshot.pending.entries).flatMap(([taskId, entry]) => {
    if (entry.phase !== 'failed') return []
    const found = feed?.keysByTaskId.get(taskId)?.[0]
    const row = found === undefined ? undefined : feed?.byKey.get(found)
    const task = row ? taskOf(row) : null
    return [{ taskId, text: liveMessage({ type: 'failed', message: entry.message, restoredTo: task ? windowOf(task) : null }, { title: row?.title, referenceYear }) ?? entry.message }]
  })
  const conflicts = Object.entries(snapshot.pending.entries).flatMap(([taskId, entry]) => {
    if (entry.phase !== 'conflict') return []
    const found = feed?.keysByTaskId.get(taskId)?.[0]
    const row = found === undefined ? undefined : feed?.byKey.get(found)
    return [{ taskId, text: liveMessage({ type: 'conflict', message: entry.message, current: entry.current, updatedBy: entry.updatedBy }, { title: row?.title, referenceYear }) ?? entry.message }]
  })

  const dates = popover?.kind === 'dates' ? datesTask(popover.taskId) : null
  const milestoneRow = popover?.kind === 'milestone' && model ? model.layout.byKey.get(popover.key) : undefined
  const milestoneDay = milestoneRow && milestoneRow.row.kind === 'milestone' && milestoneRow.row.due !== null ? parseDay(milestoneRow.row.due) : null
  const eventRow = popover?.kind === 'event' && model ? model.layout.byKey.get(popover.key) : undefined
  const pinnedKeys = [activeKey, selectedKey, popover?.key ?? null].filter((key): key is RowKey => key !== null)

  let body: ReactNode
  if (snapshot.phase === 'error') {
    // The server's sentence about too many tasks is not a failure to retry: it is an instruction to narrow the view, and the toolbar above is where.
    body = snapshot.errorStatus === 422 && /narrow/i.test(snapshot.error ?? '') ? <GanttTooMany message={snapshot.error ?? ''} /> : <GanttError message={snapshot.error ?? ''} onRetry={() => controller.reload()} />
  }
  else if (!feed || !model) body = <GanttSkeleton />
  else if (feed.rows.length === 0) body = empty ?? <GanttEmpty />
  else {
    body = (
      <GanttChart
        ref={chart}
        model={model}
        refreshing={snapshot.refreshing}
        label={`Timeline, by ${SCALE_LABEL[scale]}`}
        activeKey={activeKey}
        selectedKey={selectedKey}
        saving={snapshot.saving}
        readOnlyReason={readOnlyReason ?? null}
        floating={floating}
        dropDay={dropDay}
        notesFor={notesFor}
        helpId={helpId}
        pinnedKeys={pinnedKeys}
        handlers={rowHandlers}
        onKeyDown={onTreeKeyDown}
        onScrollEdges={setEdges}
        fill={fill}
      />
    )
  }

  return (
    <section aria-label="Timeline" data-gantt data-dragging={drag !== null || dropDay !== null} className={cn('flex min-w-0 flex-col gap-3 data-[dragging=true]:select-none', fill && 'min-h-0 flex-1', className)}>
      <GanttToolbar
        scale={scale}
        onScaleChange={onScaleChange}
        onToday={() => chart.current?.scrollToToday()}
        onEarlier={() => chart.current?.scrollPage(-1)}
        onLater={() => chart.current?.scrollPage(1)}
        canEarlier={edges.left}
        canLater={edges.right}
        filters={filters}
        onFiltersChange={onFiltersChange}
        features={filterFeatures}
        people={people}
        departments={options.departments}
        projects={projectsKnown}
        projectsCapped={options.projectsCapped}
        workstreams={snapshot.workstreams}
        today={feed ? feed.meta.today : null}
        appliedRange={appliedRange}
        chipNames={chipNames}
        onFiltersOpen={ensureOptions}
        onSearchProjects={searchProjects}
        unscheduledCount={unscheduled.length}
        trayOpen={trayOpen}
        trayId={trayId}
        onToggleTray={() => setTrayOpen((open) => !open)}
        savingText={savingCount > 0 ? savingText(savingCount) : null}
        actions={actions}
      />
      {readOnlyReason && <ReadOnlyBanner reason={readOnlyReason} />}
      {model && model.violated.length > 0 && (
        <ViolationStrip count={model.violated.length} onShow={showFirstViolation}>
          {!readOnlyReason && <MoveDependents compute={computeProposal} referenceYear={referenceYear} onApply={async (proposal) => (await controller.moveDependents(proposal).then((result) => (result.ok ? null : result.message)))} />}
        </ViolationStrip>
      )}
      {conflicts.map((conflict) => (
        <ConflictBanner key={conflict.taskId} text={conflict.text} onMine={() => controller.resolve(conflict.taskId, 'mine')} onTheirs={() => controller.resolve(conflict.taskId, 'theirs')} />
      ))}
      {failures.map((failure) => (
        <FailureBanner key={failure.taskId} text={failure.text} onRetry={() => controller.retry(failure.taskId)} onDismiss={() => controller.dismissFailure(failure.taskId)} />
      ))}
      {snapshot.notices.map((notice) => (
        <NoticeBanner key={notice.id} text={notice.text} details={notice.details} onDismiss={() => controller.dismissNotice(notice.id)} />
      ))}
      {body}
      {snapshot.skipped > 0 && <SkippedNote count={snapshot.skipped} />}
      {model && (
        <GanttTray
          id={trayId}
          open={trayOpen}
          items={unscheduled}
          blockedReasonFor={trayBlocked}
          dayAtPoint={(x, y) => chart.current?.dayAtPoint(x, y) ?? null}
          onOver={setDropDay}
          onDrop={dropOnDay}
          onAborted={() => controller.announce('Cancelled. Nothing changed')}
          onSchedule={(taskId, button) => openAt({ kind: 'dates', taskId, key: null }, button, button)}
          className={fill ? 'max-h-[22dvh] shrink-0 overflow-y-auto' : undefined}
        />
      )}
      <GanttLegend />
      <GanttDatePopover
        open={popover?.kind === 'dates' && dates !== null}
        task={dates}
        referenceYear={referenceYear}
        anchor={anchorRef}
        onSave={(saved) => (popover?.kind === 'dates' ? saveDates(popover.taskId, saved) : null)}
        onClose={closePopover}
        onOpenTask={popover?.kind === 'dates' ? () => { const taskId = popover.taskId; closePopover(); onOpenTask(taskId) } : undefined}
        onReturnFocus={returnFocus}
      />
      <GanttMilestonePopover
        open={popover?.kind === 'milestone' && milestoneRow !== undefined}
        title={milestoneRow?.row.title ?? ''}
        date={milestoneDay === null ? 'no date' : formatSpan(milestoneDay, milestoneDay, referenceYear)}
        status={milestoneRow && milestoneRow.row.kind === 'milestone' ? (milestoneRow.row.status.toLowerCase() || 'upcoming') : ''}
        anchor={anchorRef}
        onClose={closePopover}
        onReturnFocus={returnFocus}
      />
      <GanttEventPopover
        open={popover?.kind === 'event' && eventRow !== undefined}
        title={eventRow?.row.title ?? ''}
        date={eventRow ? dueText(eventRow, model?.today ?? 0) : ''}
        reason={eventRow?.moveability?.reason ?? ''}
        anchor={anchorRef}
        onClose={closePopover}
        onReturnFocus={returnFocus}
      />
      <p id={helpId} className="sr-only">
        {BAR_KEY_HELP.map((entry) => `${entry.keys}: ${entry.does}`).join('. ')}
      </p>
      <div role="status" aria-live="polite" data-gantt-live className="sr-only">
        {snapshot.live && <span key={snapshot.live.id}>{snapshot.live.text}</span>}
      </div>
    </section>
  )
}
