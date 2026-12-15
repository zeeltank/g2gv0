'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ApprovalQueue } from './audit/approval-queue'
import {
  Search,
  Filter,
  Download,
  Settings,
  CheckCircle2,
  Edit3,
  MessageSquare,
  ArrowUpFromLine,
  ArrowDownToLine,
  ChevronRight,
  PlusCircle,
  Trash2,
  X,
  ChevronLeft,
  ExternalLink,
  History,
  XCircle,
  Link2,
  UserCheck,
  ArrowUpDown,
  Loader2,
  MonitorPlay,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  useAuditEntry,
  useAuditUserActions,
  useCompetencyAudit,
} from '@/hooks/use-competency-audit'
import { useAuth } from '@/hooks/use-auth'
import { usePendingApprovalCount } from '@/hooks/use-competency-approvals'
import { approvalsTabLabel } from '@/lib/competency/approval-queue-copy'
import { readsEveryone } from '@/lib/competency/record-readers'
import type { ApprovalSubjectType, AuditEntry, AuditListParams, AuditTab } from '@/services/competency'

/**
 * Tab ids are explicit constants, never derived from the labels: deriving them
 * is what left two sibling competency screens opening on a blank tab.
 */
const TABS: { id: AuditTab; label: string }[] = [
  { id: 'timeline', label: 'Activity timeline' },
  // The queue of things waiting for a decision: competencies, frameworks and role requirement changes (not the log of approval steps - that is the Activity timeline).
  { id: 'approvals', label: 'Approvals' },
  { id: 'comments', label: 'Comments' },
  { id: 'history', label: 'Version history' },
  { id: 'io', label: 'Imports and exports' },
  // Was "User Actions Log": one row per person, with what they did and which screens they opened.
  { id: 'actions', label: 'Activity by person' },
]

/**
 * The kinds of request the Approvals tab can open on (`?tab=approvals&subject=role-mapping`): the Framework screen's old `?tab=workflow` address sends people to the role requirement changes.
 * Anything else, or nothing, opens the whole queue.
 */
const SUBJECTS: ApprovalSubjectType[] = ['competency', 'framework', 'role-mapping']

const ALL = 'all'

const SORT_COLUMNS: { key: NonNullable<AuditListParams['sort']>; label: string }[] = [
  { key: 'date', label: 'Date and time' },
  { key: 'user', label: 'User' },
  { key: 'action', label: 'Action' },
  { key: 'type', label: 'Record type' },
  { key: 'record', label: 'Record name' },
]

const PER_PAGE_OPTIONS = [
  { label: '25 per page', value: '25' },
  { label: '50 per page', value: '50' },
  { label: '100 per page', value: '100' },
]

/** Columns the gear popover can hide. Date & Time and Action always stay. */
const TOGGLEABLE_COLUMNS = [
  { key: 'user', label: 'User' },
  { key: 'record_type', label: 'Record type' },
  { key: 'record_name', label: 'Record name' },
  { key: 'module', label: 'Module' },
] as const

type ColumnKey = (typeof TOGGLEABLE_COLUMNS)[number]['key']

interface DisplaySettings {
  columns: Record<ColumnKey, boolean>
  perPage: string
}

const DEFAULT_SETTINGS: DisplaySettings = {
  columns: { user: true, record_type: true, record_name: true, module: true },
  perPage: '25',
}

const SETTINGS_KEY = 'cm-audit:display-settings'

function readSettings(): DisplaySettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS

  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS

    const parsed = JSON.parse(raw) as Partial<DisplaySettings>
    return {
      columns: { ...DEFAULT_SETTINGS.columns, ...(parsed.columns ?? {}) },
      perPage: parsed.perPage ?? DEFAULT_SETTINGS.perPage,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

/**
 * The row icon follows the derived action class, with a few exact-verb cases. One neutral colour (15 Dec 2026: it was indigo, cyan, violet, orange and primary); only the two kinds that
 * carry a meaning keep one - a removal or a send-back is red, and a decision that went through is green. The word beside the icon always says the same thing, so colour never carries it alone.
 */
function actionIcon(entry: Pick<AuditEntry, 'action' | 'action_class'>) {
  const className = 'w-4 h-4 shrink-0'
  const quiet = `${className} text-muted-foreground`

  switch (entry.action) {
    case 'Rejected':
      return <XCircle className={`${className} text-destructive`} aria-hidden="true" />
    case 'Imported':
      return <ArrowDownToLine className={quiet} aria-hidden="true" />
    case 'Exported':
    case 'Uploaded':
      return <ArrowUpFromLine className={quiet} aria-hidden="true" />
    case 'Mapped':
    case 'Unmapped':
      return <Link2 className={quiet} aria-hidden="true" />
    case 'Assigned':
    case 'Unassigned':
      return <UserCheck className={quiet} aria-hidden="true" />
    default:
      break
  }

  switch (entry.action_class) {
    case 'create':
      return <PlusCircle className={quiet} aria-hidden="true" />
    case 'update':
      return <Edit3 className={quiet} aria-hidden="true" />
    case 'delete':
      return <Trash2 className={`${className} text-destructive`} aria-hidden="true" />
    case 'approval':
      return <CheckCircle2 className={`${className} text-success`} aria-hidden="true" />
    case 'comment':
      return <MessageSquare className={quiet} aria-hidden="true" />
    case 'io':
      return <ArrowUpFromLine className={quiet} aria-hidden="true" />
    default:
      return <History className={quiet} aria-hidden="true" />
  }
}

function csvCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function downloadCsv(rows: AuditEntry[]) {
  const header = ['Date & Time', 'User', 'Action', 'Record Type', 'Record Name', 'Module', 'Details']
  const body = rows.map((row) =>
    [row.date, row.user, row.action, row.record_type, row.record_name, row.module, row.description]
      .map(csvCell)
      .join(','),
  )

  const blob = new Blob([[header.join(','), ...body].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `competency-audit-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export function CmAudit() {
  const router = useRouter()
  const { user } = useAuth()
  // The number waiting on the Approvals tab (10 Dec 2026). One small read, only for the people who may read the queue, silent when it fails; the open queue keeps it current (see usePendingApprovalCount).
  const pendingApprovals = usePendingApprovalCount(readsEveryone(user?.role))

  // `?tab=approvals` opens that tab, so a link from another screen (the Competency Library's "Open approvals") lands where the work is; any of the six tab ids works, and a missing or unknown one
  // opens the Activity Timeline. Read once, on open, and nothing is written to the address: this screen keeps no other state there, so a click on a tab stays a click.
  const searchParams = useSearchParams()
  const requestedTab = searchParams?.get('tab') ?? null
  // `?subject=role-mapping` opens the Approvals queue on "Role requirement changes" (where the Framework screen's old Workflow & review tab leads now); read once, like the tab.
  const requestedSubject = SUBJECTS.find((subject) => subject === searchParams?.get('subject')) ?? 'all'
  const [activeTab, setActiveTab] = useState<AuditTab>(() => TABS.find((tab) => tab.id === requestedTab)?.id ?? 'timeline')
  const [selectedActivity, setSelectedActivity] = useState<number | null>(null)

  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [range, setRange] = useState(ALL)
  const [recordType, setRecordType] = useState(ALL)
  const [moduleFilter, setModuleFilter] = useState(ALL)
  const [userFilter, setUserFilter] = useState(ALL)
  const [actionClass, setActionClass] = useState(ALL)
  const [showAdvanced, setShowAdvanced] = useState(false)

  const [sort, setSort] = useState<NonNullable<AuditListParams['sort']>>('date')
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)

  // Read once on mount rather than during render, so server and client markup
  // match before hydration.
  const [settings, setSettings] = useState<DisplaySettings>(DEFAULT_SETTINGS)
  useEffect(() => {
    // Deferred so the read lands after this render rather than cascading out
    // of the effect body.
    queueMicrotask(() => {
      setSettings(readSettings())
    })
  }, [])

  const persistSettings = useCallback((next: DisplaySettings) => {
    setSettings(next)
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
    } catch {
      // A full or blocked localStorage must not break the screen.
    }
  }, [])

  // Debounce the keyword box so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const filters = useMemo<AuditListParams>(
    () => ({
      search: search || undefined,
      range: range === ALL ? undefined : range,
      record_type: recordType === ALL ? undefined : recordType,
      module: moduleFilter === ALL ? undefined : moduleFilter,
      user_id_filter: userFilter === ALL ? undefined : userFilter,
      action_class: actionClass === ALL ? undefined : actionClass,
    }),
    [search, range, recordType, moduleFilter, userFilter, actionClass],
  )

  const params = useMemo<AuditListParams>(
    () => ({
      ...filters,
      tab: activeTab,
      sort,
      direction,
      page,
      per_page: Number(settings.perPage),
    }),
    [filters, activeTab, sort, direction, page, settings.perPage],
  )

  const {
    loading,
    error,
    entries,
    pagination,
    metrics,
    metricsLoading,
    filterOptions,
    exporting,
    exportError,
    retry,
    exportRows,
  } = useCompetencyAudit(params)

  const userActions = useAuditUserActions(filters, activeTab === 'actions')
  const detail = useAuditEntry(selectedActivity)

  // Any change to what is being filtered invalidates the current page number.
  // Adjusted during render rather than in an effect: the page number is
  // derived from the filters, so resetting it is not a side effect and an
  // effect would render one frame on a page that no longer exists.
  const filtersKey = JSON.stringify(filters)
  const pageKey = `${filtersKey}|${activeTab}|${settings.perPage}`
  const [lastPageKey, setLastPageKey] = useState(pageKey)

  if (lastPageKey !== pageKey) {
    setLastPageKey(pageKey)
    setPage(1)
  }

  const hasActiveFilters =
    Boolean(search) ||
    range !== ALL ||
    recordType !== ALL ||
    moduleFilter !== ALL ||
    userFilter !== ALL ||
    actionClass !== ALL

  const clearAll = () => {
    setSearchInput('')
    setSearch('')
    setRange(ALL)
    setRecordType(ALL)
    setModuleFilter(ALL)
    setUserFilter(ALL)
    setActionClass(ALL)
  }

  const toggleSort = (key: NonNullable<AuditListParams['sort']>) => {
    if (sort === key) {
      setDirection((current) => (current === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSort(key)
    setDirection(key === 'date' ? 'desc' : 'asc')
  }

  const handleExport = async () => {
    const rows = await exportRows()
    if (rows.length) downloadCsv(rows)
  }

  const openRecord = (entry: Pick<AuditEntry, 'submenu_id'>) => {
    if (!entry.submenu_id) return
    router.push(`/module/competency-management/${entry.submenu_id}/${entry.submenu_id}`)
  }

  const withOption = (options: { value: string; label: string; count?: number }[] | undefined, allLabel: string) => [
    { label: allLabel, value: ALL },
    ...(options ?? []).map((option) => ({
      label: option.count === undefined ? option.label : `${option.label} (${option.count})`,
      value: option.value,
    })),
  ]

  // Five figures, each a number with its label and what it counts (15 Dec 2026: the round coloured icon tiles are gone - they said nothing the label did not). Each is still a shortcut.
  // "Approvals" counted the approval STEPS written to the activity log (approved, sent back, submitted, verified, published...), not the requests waiting in the Approvals tab, yet it opened
  // that tab: the number and where it led disagreed. It is "Approval steps" now and opens the timeline narrowed to those steps; the queue is one click away on the Approvals tab.
  const kpis = [
    {
      key: 'total',
      value: metrics?.total,
      label: 'All activity',
      onClick: () => setActionClass(ALL),
    },
    {
      key: 'approvals',
      value: metrics?.approvals,
      label: 'Approval steps',
      onClick: () => {
        setActiveTab('timeline')
        setActionClass('approval')
      },
    },
    {
      key: 'updates',
      value: metrics?.updates,
      label: 'Updates',
      onClick: () => {
        setActiveTab('timeline')
        setActionClass('update')
      },
    },
    {
      key: 'comments',
      value: metrics?.comments,
      label: 'Comments',
      onClick: () => setActiveTab('comments'),
    },
    {
      key: 'io',
      value: metrics?.imports_exports,
      label: 'Imports and exports',
      onClick: () => setActiveTab('io'),
    },
  ]

  const lastPage = pagination?.last_page ?? 1
  const pageNumbers = useMemo(() => {
    const pages: (number | 'gap')[] = []
    const push = (value: number | 'gap') => {
      if (value === 'gap' || (value >= 1 && value <= lastPage && !pages.includes(value))) {
        pages.push(value)
      }
    }

    push(1)
    if (page > 3) push('gap')
    for (let candidate = page - 1; candidate <= page + 1; candidate++) push(candidate)
    if (page < lastPage - 2) push('gap')
    push(lastPage)

    return pages
  }, [page, lastPage])

  const rangeStart = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.per_page + 1 : 0
  const rangeEnd = pagination ? Math.min(pagination.page * pagination.per_page, pagination.total) : 0

  return (
    /* min-w-0 so a wide table scrolls inside its own container instead of
       stretching the page and clipping the cards and filter bar above it. */
    <div className="flex flex-col gap-6 p-6 min-h-max min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {/* The page title is the menu's name (15 Dec 2026): Approvals & Audit Trail. It was "Audit & Activity Center". */}
          <h1 className="text-2xl font-semibold text-foreground">Approvals &amp; Audit Trail</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Decide what waits for approval, and see who changed what across competencies and related records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-10 px-4 gap-2"
            onClick={handleExport}
            disabled={exporting || loading}
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
            {exporting ? 'Exporting…' : 'Export'}
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="h-10 w-10 p-0"
                aria-label="Display settings"
              >
                <Settings className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-4" align="end">
              <p className="text-sm font-medium text-foreground mb-3">Display settings</p>
              <p className="text-xs font-medium text-muted-foreground mb-2">
                Columns
              </p>
              <div className="flex flex-col gap-2 mb-4">
                {TOGGLEABLE_COLUMNS.map((column) => (
                  <label key={column.key} className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border accent-primary"
                      checked={settings.columns[column.key]}
                      onChange={(event) =>
                        persistSettings({
                          ...settings,
                          columns: { ...settings.columns, [column.key]: event.target.checked },
                        })
                      }
                    />
                    {column.label}
                  </label>
                ))}
              </div>
              <p className="text-xs font-medium text-muted-foreground mb-2">
                Rows per page
              </p>
              <Select
                options={PER_PAGE_OPTIONS}
                value={settings.perPage}
                onChange={(value) => persistSettings({ ...settings, perPage: value })}
                className="h-9 w-full"
                aria-label="Rows per page"
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-4 min-w-0">
        {kpis.map((kpi) => (
          <Card key={kpi.key} className="min-w-0">
            <CardContent className="p-0">
              <button
                type="button"
                onClick={kpi.onClick}
                className="w-full text-left p-4 flex flex-col gap-1 rounded-xl hover:bg-muted/30 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-sm font-medium text-foreground">{kpi.label}</span>
                {metricsLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <span className="text-2xl font-semibold text-foreground leading-none tabular-nums">
                    {(kpi.value ?? 0).toLocaleString()}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {metrics?.range_label ?? 'All time'}
                </span>
              </button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col gap-3 bg-card rounded-xl">
          {/* One row, as designed. NOTE Select's own root is always
              `inline-block w-full` and the className lands on its inner button,
              so the width has to live on a wrapper - putting it on the Select
              leaves every control claiming a full-width flex line. */}
          <div className="flex items-center gap-3 min-w-0 overflow-x-auto g2g-scrollbar">
            <div className="w-40 shrink-0">
              <Select
                options={withOption(filterOptions?.date_ranges, 'All time')}
                value={range}
                onChange={setRange}
                placeholder="All time"
                className="h-10 bg-background"
                aria-label="Date range"
              />
            </div>
            <div className="w-44 shrink-0">
              <Select
                options={withOption(filterOptions?.record_types, 'All record types')}
                value={recordType}
                onChange={setRecordType}
                placeholder="All record types"
                className="h-10 bg-background"
                aria-label="Record type"
              />
            </div>
            <div className="w-44 shrink-0">
              <Select
                options={withOption(filterOptions?.modules, 'All modules')}
                value={moduleFilter}
                onChange={setModuleFilter}
                placeholder="All modules"
                className="h-10 bg-background"
                aria-label="Module"
              />
            </div>
            <div className="w-40 shrink-0">
              <Select
                options={withOption(filterOptions?.users, 'All users')}
                value={userFilter}
                onChange={setUserFilter}
                placeholder="All users"
                className="h-10 bg-background"
                aria-label="User"
              />
            </div>

            <div className="relative flex-1 min-w-[160px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Search by keyword…"
                aria-label="Search by keyword"
                className="h-10 pl-8 bg-background border-border"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>

            <Button
              variant="outline"
              className={`h-10 px-4 gap-2 bg-background border-border text-sm shrink-0 ${showAdvanced ? 'border-primary text-primary' : ''}`}
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((current) => !current)}
            >
              <Filter className="w-4 h-4" aria-hidden="true" /> Filters
            </Button>

            <Button
              variant="link"
              className="text-primary font-medium text-sm shrink-0 px-0 disabled:opacity-40"
              onClick={clearAll}
              disabled={!hasActiveFilters}
            >
              Clear all
            </Button>
          </div>

          {showAdvanced && (
            <div className="flex items-center gap-3 border-t border-border pt-3 min-w-0">
              <span className="text-xs font-medium text-muted-foreground shrink-0">
                Action type
              </span>
              <div className="w-56 shrink-0">
                <Select
                  options={withOption(filterOptions?.action_classes, 'All actions')}
                  value={actionClass}
                  onChange={setActionClass}
                  placeholder="All actions"
                  className="h-9 bg-background"
                  aria-label="Action type"
                />
              </div>
              <span className="text-xs text-muted-foreground truncate">
                Narrows every tab to one kind of action - the tabs themselves stay as they are.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Main Split View */}
      <Card className="flex flex-col overflow-hidden flex-1 min-h-[600px]">
        {/* A real tab list (role, selected state, arrow keys). It wraps instead of scrolling sideways, so no tab hides at 1280 px. */}
        <div role="tablist" aria-label="Approvals and audit trail sections" className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border px-6 pt-4 bg-muted/10">
          {TABS.map((tab, index) => {
            // Only the Approvals tab carries a number, and none at zero.
            const shown = approvalsTabLabel(tab.label, tab.id === 'approvals' ? pendingApprovals.count : null)
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                id={`audit-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                aria-label={shown.name}
                onClick={() => {
                  setActiveTab(tab.id)
                  setSelectedActivity(null)
                  userActions.selectUser(null)
                }}
                onKeyDown={(event) => {
                  const move = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null
                  if (move === null) return
                  event.preventDefault()
                  const target = TABS[(move + TABS.length) % TABS.length]
                  setActiveTab(target.id)
                  setSelectedActivity(null)
                  userActions.selectUser(null)
                  document.getElementById(`audit-tab-${target.id}`)?.focus()
                }}
                className={`pb-3 text-sm font-medium transition-colors relative whitespace-nowrap rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {shown.text}
                {isActive && (
                  <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />
                )}
              </button>
            )
          })}
        </div>

        {activeTab === 'approvals' ? (
          // Was a read-only filter on approval log rows, which meant the module
          // had nowhere to actually approve a competency or publish a framework.
          <div className="flex-1 overflow-auto g2g-scrollbar bg-card p-6">
            <ApprovalQueue onPendingCount={pendingApprovals.report} initialSubject={requestedSubject} />
          </div>
        ) : activeTab === 'actions' ? (
          <UserActionsTab state={userActions} />
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Table */}
            <div
              className={`flex flex-col h-full min-w-0 border-r border-border ${selectedActivity ? 'w-2/3' : 'w-full'}`}
            >
              <div className="flex-1 overflow-auto g2g-scrollbar relative bg-card">
                {error ? (
                  <div className="p-6">
                    <ErrorState
                      title="Could not load the activity log"
                      description={error}
                      retry={retry}
                    />
                  </div>
                ) : loading ? (
                  <div role="status" aria-label="Loading activity…" className="p-6 flex flex-col gap-3">
                    {Array.from({ length: 8 }).map((_, index) => (
                      <Skeleton key={index} className="h-12 w-full" />
                    ))}
                  </div>
                ) : entries.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={<History className="w-10 h-10" />}
                      title="No activity found"
                      description={
                        hasActiveFilters
                          ? 'No entries match the current filters. Try clearing them.'
                          : 'Activity will appear here as competencies, frameworks, assessments and certifications are changed.'
                      }
                      action={
                        hasActiveFilters ? (
                          <Button variant="outline" onClick={clearAll}>
                            Clear filters
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                ) : (
                  <Table className="w-full text-sm">
                    <TableHeader className="bg-muted/30 border-b border-border sticky top-0 z-20">
                      <TableRow className="hover:bg-transparent">
                        {SORT_COLUMNS.filter(
                          (column) =>
                            column.key === 'date' ||
                            column.key === 'action' ||
                            settings.columns[
                              (column.key === 'type' ? 'record_type' : column.key === 'record' ? 'record_name' : column.key) as ColumnKey
                            ],
                        ).map((column) => (
                          <TableHead key={column.key} className="px-6 py-3 font-medium text-foreground" aria-sort={sort === column.key ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}>
                            <button
                              type="button"
                              onClick={() => toggleSort(column.key)}
                              className="inline-flex items-center gap-2 rounded-sm hover:text-primary transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {column.label}
                              <ArrowUpDown
                                className={`w-4 h-4 ${sort === column.key ? 'text-primary' : 'text-muted-foreground/50'}`}
                                aria-hidden="true"
                              />
                            </button>
                          </TableHead>
                        ))}
                        {settings.columns.module && (
                          <TableHead className="px-6 py-3 font-medium text-foreground">Module</TableHead>
                        )}
                        <TableHead className="px-6 py-3 font-medium text-foreground text-center">
                          Details
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-border">
                      {entries.map((row) => (
                        <TableRow
                          key={row.id}
                          className={`hover:bg-muted/30 cursor-pointer ${selectedActivity === row.id ? 'bg-primary/5' : ''}`}
                          onClick={() => setSelectedActivity(row.id)}
                        >
                          <TableCell className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                            {row.date ?? '-'}
                          </TableCell>
                          {settings.columns.user && (
                            <TableCell className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-[10px] font-medium text-secondary-foreground shrink-0 border border-border">
                                  {row.initials}
                                </div>
                                <span className="font-medium text-foreground whitespace-nowrap">
                                  {row.user}
                                </span>
                              </div>
                            </TableCell>
                          )}
                          <TableCell className="px-6 py-4">
                            <div className="flex items-center gap-2 text-foreground font-medium">
                              {actionIcon(row)}
                              {row.action}
                            </div>
                          </TableCell>
                          {settings.columns.record_type && (
                            <TableCell className="px-6 py-4 text-foreground">{row.record_type}</TableCell>
                          )}
                          {settings.columns.record_name && (
                            <TableCell className="px-6 py-4 max-w-[260px]">
                              {row.submenu_id ? (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    openRecord(row)
                                  }}
                                  className="text-primary font-semibold hover:underline text-left truncate block w-full"
                                  title={row.record_name ?? undefined}
                                >
                                  {row.record_name ?? '-'}
                                </button>
                              ) : (
                                <span className="text-foreground truncate block">
                                  {row.record_name ?? '-'}
                                </span>
                              )}
                            </TableCell>
                          )}
                          {settings.columns.module && (
                            <TableCell className="px-6 py-4 text-muted-foreground">{row.module}</TableCell>
                          )}
                          <TableCell className="px-6 py-4 text-center">
                            {/* The row opens its details on a click; this is the same action for the keyboard and for a screen reader. */}
                            <button
                              type="button"
                              aria-label={`Show details: ${row.action}${row.record_name ? `, ${row.record_name}` : ''}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                setSelectedActivity(row.id)
                              }}
                              className="mx-auto flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <ChevronRight className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {/* Pagination */}
              <div className="p-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-card shrink-0">
                <span>
                  {pagination && pagination.total > 0
                    ? `Showing ${rangeStart.toLocaleString()} to ${rangeEnd.toLocaleString()} of ${pagination.total.toLocaleString()} activities`
                    : 'No activities to show'}
                </span>
                <div className="flex items-center gap-2">
                  {/* Sized wrapper, not a width on the Select - see the filter
                      bar note above. */}
                  <div className="w-32 mr-2 shrink-0">
                    <Select
                      options={PER_PAGE_OPTIONS}
                      value={settings.perPage}
                      onChange={(value) => persistSettings({ ...settings, perPage: value })}
                      className="h-8 text-xs"
                      aria-label="Rows per page"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={page <= 1 || loading}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  {pageNumbers.map((value, index) =>
                    value === 'gap' ? (
                      <span key={`gap-${index}`} className="px-1" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <Button
                        key={value}
                        variant="outline"
                        size="sm"
                        className={`h-8 w-8 p-0 tabular-nums ${value === page ? 'bg-primary text-primary-foreground border-primary' : ''}`}
                        onClick={() => setPage(value)}
                        disabled={loading}
                        aria-label={`Page ${value}`}
                        aria-current={value === page ? 'page' : undefined}
                      >
                        {value}
                      </Button>
                    ),
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => setPage((current) => Math.min(lastPage, current + 1))}
                    disabled={page >= lastPage || loading}
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {exportError && (
                <div className="px-4 pb-3 text-xs text-destructive">{exportError}</div>
              )}
            </div>

            {/* Details panel */}
            {selectedActivity !== null && (
              <div className="w-1/3 flex flex-col h-full bg-muted/5 relative overflow-hidden">
                <div className="p-4 border-b border-border flex items-center justify-between bg-card z-10 shrink-0">
                  <h3 className="font-medium text-foreground text-sm">Activity details</h3>
                  <Button
                    variant="ghost"
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                    onClick={() => setSelectedActivity(null)}
                    aria-label="Close details"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>

                <div className="flex-1 overflow-auto g2g-scrollbar p-6 flex flex-col gap-6">
                  {detail.error ? (
                    <ErrorState
                      title="Could not load the details"
                      description={detail.error}
                      retry={detail.retry}
                    />
                  ) : detail.loading || !detail.entry ? (
                    <div className="flex flex-col gap-3">
                      <Skeleton className="h-40 w-full" />
                      <Skeleton className="h-28 w-full" />
                    </div>
                  ) : (
                    <>
                      {/* Overview */}
                      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
                        <div className="px-4 py-3 border-b border-border bg-muted/20">
                          <h4 className="text-sm font-medium text-foreground">Overview</h4>
                        </div>
                        <div className="p-4 flex flex-col gap-4">
                          <div className="grid grid-cols-3 gap-2">
                            <span className="text-sm text-muted-foreground">Date and time</span>
                            <span className="text-sm font-medium text-foreground col-span-2">
                              {detail.entry.date ?? '-'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 items-center">
                            <span className="text-sm text-muted-foreground">User</span>
                            <div className="flex items-center gap-2 col-span-2">
                              <div className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-[10px] font-medium text-secondary-foreground border border-border">
                                {detail.entry.initials}
                              </div>
                              <span className="text-sm font-medium text-foreground">
                                {detail.entry.user}
                              </span>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2 items-center">
                            <span className="text-sm text-muted-foreground">Action</span>
                            <div className="flex items-center gap-2 text-sm font-medium text-foreground col-span-2">
                              {actionIcon(detail.entry)}
                              {detail.entry.action}
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <span className="text-sm text-muted-foreground">Record type</span>
                            <span className="text-sm font-medium text-foreground col-span-2">
                              {detail.entry.record_type}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <span className="text-sm text-muted-foreground">Record name</span>
                            <span className="text-sm font-semibold text-foreground col-span-2 break-words">
                              {detail.entry.record_name ?? '-'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <span className="text-sm text-muted-foreground">Module</span>
                            <span className="text-sm font-medium text-foreground col-span-2">
                              {detail.entry.module}
                            </span>
                          </div>
                          {detail.entry.description && (
                            <div className="grid grid-cols-3 gap-2">
                              <span className="text-sm text-muted-foreground">Details</span>
                              <span className="text-sm text-foreground col-span-2 break-words">
                                {detail.entry.description}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Change summary - always present, so the panel has the
                          same shape for every entry. Only field-level edits
                          carry a diff; anything else says so explicitly rather
                          than silently dropping the card. */}
                      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
                        <div className="px-4 py-3 border-b border-border bg-muted/20 flex items-center justify-between gap-2">
                          <h4 className="text-sm font-medium text-foreground">Change summary</h4>
                          {detail.entry.has_changes && (
                            <span className="text-xs font-medium text-muted-foreground">
                              {detail.entry.changes_count} field{detail.entry.changes_count === 1 ? '' : 's'} changed
                            </span>
                          )}
                        </div>
                        {!detail.entry.has_changes ? (
                          <div className="p-4 flex items-start gap-3">
                            <History className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                            <p className="text-sm text-muted-foreground">
                              {detail.entry.action_class === 'create'
                                ? 'This entry recorded a new record, so there are no previous values to compare.'
                                : detail.entry.action_class === 'delete'
                                  ? 'This entry recorded a removal, so there are no field changes to compare.'
                                  : detail.entry.action_class === 'comment'
                                    ? 'This entry is a comment — it did not change any field.'
                                    : 'No field-level changes were recorded for this activity.'}
                            </p>
                          </div>
                        ) : (
                          <div className="p-0 overflow-x-auto">
                            <Table className="w-full text-xs">
                              <TableHeader className="bg-transparent">
                                <TableRow className="hover:bg-transparent">
                                  <TableHead className="h-8 font-semibold text-muted-foreground">Field</TableHead>
                                  <TableHead className="h-8 font-semibold text-muted-foreground">Old value</TableHead>
                                  <TableHead className="h-8 font-semibold text-muted-foreground">New value</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {detail.entry.changes.map((change) => (
                                  <TableRow key={change.field} className="hover:bg-muted/10">
                                    <TableCell className="font-medium text-foreground align-top py-3">
                                      {change.label}
                                    </TableCell>
                                    <TableCell className="text-muted-foreground align-top py-3 break-words">
                                      {change.old ?? <span className="italic">empty</span>}
                                    </TableCell>
                                    <TableCell className="text-foreground align-top py-3 break-words">
                                      {change.new ?? <span className="italic">empty</span>}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        )}
                      </div>

                      {/* Record Link */}
                      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden p-4">
                        <h4 className="text-sm font-medium text-foreground mb-3">Record link</h4>
                        {detail.entry.submenu_id ? (
                          <Button
                            variant="link"
                            className="p-0 h-auto gap-2 text-primary font-semibold text-sm"
                            onClick={() => openRecord(detail.entry!)}
                          >
                            Open {detail.entry.record_type} <ExternalLink className="w-4 h-4" />
                          </Button>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            This entry is not tied to a screen you can open.
                          </p>
                        )}
                      </div>

                      {/* Other activity on the same record */}
                      {detail.entry.related.length > 0 && (
                        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
                          <div className="px-4 py-3 border-b border-border bg-muted/20">
                            <h4 className="text-sm font-medium text-foreground">
                              Other activity on this record
                            </h4>
                          </div>
                          <div className="p-2 flex flex-col">
                            {detail.entry.related.map((related) => (
                              <button
                                key={related.id}
                                type="button"
                                onClick={() => setSelectedActivity(related.id)}
                                className="flex items-start gap-3 px-2 py-2.5 rounded-lg hover:bg-muted/40 text-left transition-colors"
                              >
                                <span className="mt-0.5">{actionIcon(related)}</span>
                                <span className="flex-1 min-w-0">
                                  <span className="block text-sm font-medium text-foreground truncate">
                                    {related.action} &middot; {related.user}
                                  </span>
                                  <span className="block text-xs text-muted-foreground">
                                    {related.date}
                                  </span>
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * User Actions Log tab
 * ------------------------------------------------------------------ */

function UserActionsTab({
  state,
}: {
  state: ReturnType<typeof useAuditUserActions>
}) {
  const { loading, error, users, selectedUserId, selectUser, detail, detailLoading, detailError, retry } = state

  return (
    <div className="flex flex-1 overflow-hidden">
      <div
        className={`flex flex-col h-full min-w-0 border-r border-border ${selectedUserId ? 'w-2/3' : 'w-full'}`}
      >
        <div className="flex-1 overflow-auto g2g-scrollbar bg-card">
          {error ? (
            <div className="p-6">
              <ErrorState title="Could not load the user actions log" description={error} retry={retry} />
            </div>
          ) : loading ? (
            <div role="status" aria-label="Loading activity by person…" className="p-6 flex flex-col gap-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<UserCheck className="w-10 h-10" />}
                title="No user activity yet"
                description="Once people start changing competency records, their activity is summarised here."
              />
            </div>
          ) : (
            <Table className="w-full text-sm">
              <TableHeader className="bg-muted/30 border-b border-border sticky top-0 z-20">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-6 py-3 font-medium text-foreground">User</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Actions</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Created</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Updated</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Deleted</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Approved</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-right">Comments</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground">Last active</TableHead>
                  <TableHead className="px-6 py-3 font-medium text-foreground text-center">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border">
                {users.map((row) => (
                  <TableRow
                    key={row.user_id ?? 'system'}
                    className={`hover:bg-muted/30 ${row.user_id ? 'cursor-pointer' : ''} ${selectedUserId === row.user_id ? 'bg-primary/5' : ''}`}
                    onClick={() => row.user_id && selectUser(row.user_id)}
                  >
                    <TableCell className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-secondary flex items-center justify-center text-[10px] font-medium text-secondary-foreground shrink-0 border border-border">
                          {row.initials}
                        </div>
                        <span className="font-medium text-foreground whitespace-nowrap">{row.user}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-6 py-4 text-right font-medium tabular-nums text-foreground">
                      {row.total.toLocaleString()}
                    </TableCell>
                    <TableCell className="px-6 py-4 text-right tabular-nums text-muted-foreground">{row.created}</TableCell>
                    <TableCell className="px-6 py-4 text-right tabular-nums text-muted-foreground">{row.updated}</TableCell>
                    <TableCell className="px-6 py-4 text-right tabular-nums text-muted-foreground">{row.deleted}</TableCell>
                    <TableCell className="px-6 py-4 text-right tabular-nums text-muted-foreground">{row.approved}</TableCell>
                    <TableCell className="px-6 py-4 text-right tabular-nums text-muted-foreground">{row.commented}</TableCell>
                    <TableCell className="px-6 py-4 text-muted-foreground whitespace-nowrap">
                      {row.last_active ?? '-'}
                    </TableCell>
                    <TableCell className="px-6 py-4 text-center">
                      {row.user_id ? (
                        // The row opens this person's activity on a click; this is the same action for the keyboard and for a screen reader.
                        <button
                          type="button"
                          aria-label={`Show activity of ${row.user}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (row.user_id) selectUser(row.user_id)
                          }}
                          className="mx-auto flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {selectedUserId !== null && (
        <div className="w-1/3 flex flex-col h-full bg-muted/5 overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between bg-card z-10 shrink-0">
            <h3 className="font-medium text-foreground text-sm">
              {detail?.user.name ?? 'User activity'}
            </h3>
            <Button
              variant="ghost"
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              onClick={() => selectUser(null)}
              aria-label="Close user activity"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-auto g2g-scrollbar p-6 flex flex-col gap-6">
            {detailError ? (
              <ErrorState title="Could not load this user's activity" description={detailError} />
            ) : detailLoading || !detail ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-40 w-full" />
                <Skeleton className="h-40 w-full" />
              </div>
            ) : (
              <>
                <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-border bg-muted/20">
                    <h4 className="text-sm font-medium text-foreground">Record changes</h4>
                  </div>
                  {detail.changes.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      No record changes in the selected range.
                    </p>
                  ) : (
                    <div className="p-2 flex flex-col">
                      {detail.changes.map((change) => (
                        <div key={change.id} className="flex items-start gap-3 px-2 py-2.5">
                          <span className="mt-0.5">{actionIcon(change)}</span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium text-foreground truncate">
                              {change.action} &middot; {change.record_type}
                            </span>
                            <span className="block text-xs text-muted-foreground truncate">
                              {change.record_name ?? change.description}
                            </span>
                            <span className="block text-xs text-muted-foreground/70">{change.date}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 border-b border-border bg-muted/20">
                    <h4 className="text-sm font-medium text-foreground">Screen access log</h4>
                  </div>
                  {detail.access_log.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      No screen-access events recorded for this user.
                    </p>
                  ) : (
                    <div className="p-2 flex flex-col">
                      {detail.access_log.map((access) => (
                        <div key={access.id} className="flex items-start gap-3 px-2 py-2.5">
                          <MonitorPlay className="w-4 h-4 text-muted-foreground mt-0.5" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium text-foreground truncate">
                              {access.screen}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {access.event} &middot; {access.date}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
