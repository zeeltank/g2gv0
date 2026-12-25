'use client'

/**
 * Talent Management -> Onboarding & Employee Lifecycle Center.
 *
 * Backed end to end by the Laravel /api/onboarding/* module. Nothing on this
 * screen is placeholder data: every key figure, table row, timeline entry,
 * workstream row and the hire strip is fetched, and every button either mutates
 * through the API or navigates.
 *
 * The page reads top to bottom: one sentence on how things stand, the key figures
 * once, four tabs, and under them the hire the tab is about (the hire strip) and
 * the tab's own content. A journey is picked from the search box, by drilling into
 * a key figure, or with "Change hire": the list sheet doubles as the selector and
 * the strip and the tabs follow whatever is selected. With none selected the task
 * table says so once and takes the whole width.
 *
 * The Payroll step is connected to HRIT: it shows what the person was hired on,
 * whether Payroll > Salary Structure holds their pay heads, and links there for
 * anybody whose menu has it (the pay heads themselves are set in HRIT, not here).
 */

import * as React from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Check, ChevronDown, Filter, MoreHorizontal, Plus, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { KpiCard } from '@/components/shared/dashboard/kpi-card'
import { Meter } from '@/components/shared/dashboard/meter'
import { Panel } from '@/components/shared/dashboard/panel'
import { RowShell } from '@/components/shared/dashboard/row-shell'
import { DASHBOARD_GRID } from '@/components/shared/dashboard/dashboard-page'
import { PageTabs, tabButtonId, tabPanelId } from '@/components/shared/scaffolds/page-tabs'
import { useAuth } from '@/hooks/use-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { isTalentEmployeeMode } from '@/lib/talent/employee-mode'
import {
  EMPLOYEE_DIRECTORY_ACCESS_LINK,
  HRIT_SALARY_STRUCTURE_ACCESS_LINK,
  TALENT_RECRUITMENT_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import {
  useJourneyDetail,
  useLifecycleTimeline,
  useOnboardingFilters,
  useOnboardingJourneys,
  useOnboardingMutations,
  useOnboardingOverview,
  useOnboardingProbation,
  useOnboardingTasks,
  useOnboardingWorkstreamData,
  useOnboardingWorkstreams,
  type MutationResult,
} from '@/hooks/use-onboarding'
import {
  ACTION_PARAM,
  ALL,
  NEW_JOURNEY_ACTION,
  PaginationBar,
  ResultBanner,
  TableMessageRow,
  TableSkeleton,
  TaskOwnerCell,
  activeFilter,
  kpiAriaLabel,
  onboardingSummary,
  stageStatusWord,
  taskOwnerOf,
  taskStatusVariant,
  withoutActionParam,
} from './onboarding-shared'
import {
  ConfirmDialog,
  ContactsSheet,
  DocumentsSheet,
  JourneyListSheet,
  JourneySheet,
  LinkEmployeeDialog,
  LinkEmployeeStrip,
  NotesSheet,
  ProbationDecisionDialog,
  ProbationWindowDialog,
  StageDialog,
  StartFromOfferDialog,
  TaskFiltersSheet,
  TaskSheet,
  withAll,
  type TaskMoreFilters,
} from './onboarding-sheets'
import { MyOnboarding } from './my-onboarding'
import { NO_HIRE_TEXT, NO_HIRE_TITLE, NoHireNotice, OnboardingHireStrip } from './onboarding-hire-strip'
import { OFFER_ID_PARAM, consumeOfferParam, withoutOfferParam } from './onboarding-offer-param'
import { useOrgReference } from './org-reference'
import { ScreenLoadError, isPermissionRefusal } from './screen-access'
import { JourneyTab, ProbationTab, StageMarker, TimelineTab, type WorkstreamKey } from './onboarding-tabs'
import { OnboardingWorkstreamSheet, WorkstreamReadiness } from './onboarding-workstream-sheet'
import type {
  JourneyFilters,
  OnbDocument,
  OnbJourney,
  OnbKpi,
  OnbProbation,
  OnbStage,
  OnbTask,
  ProbationFilters,
} from '@/services/talent/onboarding'

type TabId = 'preboarding' | 'journey' | 'probation' | 'timeline'

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'preboarding', label: 'Preboarding' },
  { id: 'journey', label: 'Onboarding journey' },
  { id: 'probation', label: 'Probation and confirmation' },
  { id: 'timeline', label: 'Lifecycle timeline' },
]

/** The five key figures sit in one row from a tablet up (the shared KPI_GRID is built for six). */
const KPI_ROW = 'grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5'

const EMPTY_MORE_FILTERS: TaskMoreFilters = {
  owner_id: ALL,
  status: ALL,
  due_from: '',
  due_to: '',
  overdue_only: false,
}

/**
 * The Onboarding screen. An ordinary employee gets "My onboarding" (their own journey, nobody else's); everybody who runs onboarding keeps the management
 * center below, unchanged. The gate calls only useAuth(), so no hook of either screen is ever called conditionally.
 */
export function OnboardingCenter() {
  const { user } = useAuth()
  return isTalentEmployeeMode(user?.role) ? <MyOnboarding /> : <OnboardingManagementCenter />
}

export function OnboardingManagementCenter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { resolveAccessLink } = useSidebarNavigation()
  const offerIdInUrl = searchParams.get(OFFER_ID_PARAM)
  const actionInUrl = searchParams.get(ACTION_PARAM)

  /* -- Screen state -- */
  const [activeTab, setActiveTab] = React.useState<TabId>('preboarding')
  const [refreshKey, setRefreshKey] = React.useState(0)
  const [result, setResult] = React.useState<MutationResult | null>(null)
  const [selectedJourneyId, setSelectedJourneyId] = React.useState<number | null>(null)
  const [journeyTouched, setJourneyTouched] = React.useState(false)

  const bumpRefresh = React.useCallback(() => setRefreshKey((value) => value + 1), [])

  const report = React.useCallback(
    async (operation: Promise<MutationResult>) => {
      const outcome = await operation
      setResult(outcome)
      if (outcome.ok) bumpRefresh()
      return outcome
    },
    [bumpRefresh],
  )

  /* -- Filter options + the journey the screen opens on -- */
  const { options, defaultJourneyId, loading: optionsLoading, error: optionsError, retry: retryOptions } =
    useOnboardingFilters(refreshKey)

  // Adopt the API's default journey once, and only until the user picks one.
  const effectiveJourneyId = journeyTouched
    ? selectedJourneyId
    : selectedJourneyId ?? (defaultJourneyId ? Number(defaultJourneyId) : null)

  const journeyKey = effectiveJourneyId ? String(effectiveJourneyId) : undefined

  /* -- Task table state -- */
  const [taskSearch, setTaskSearch] = React.useState('')
  const [taskCategory, setTaskCategory] = React.useState(ALL)
  const [taskOwner, setTaskOwner] = React.useState(ALL)
  const [moreFilters, setMoreFilters] = React.useState<TaskMoreFilters>(EMPTY_MORE_FILTERS)
  const [taskPage, setTaskPage] = React.useState(1)
  const [taskPerPage, setTaskPerPage] = React.useState(25)
  const [selectedTaskIds, setSelectedTaskIds] = React.useState<number[]>([])

  /*
   * Which workstream's RECORDED DATA is open, if any.
   *
   * The five cards below were filter chips: clicking one narrowed the task
   * table and nothing else. They now also open the evidence behind the count -
   * which laptop and its serial, which policy version was signed, whether
   * payroll can actually run. Null means no panel, which is the default.
   */
  const [wsPanel, setWsPanel] = React.useState<WorkstreamKey | null>(null)
  // The sheet is opened from a row of the readiness list, which is a button of the page and not a Radix trigger: focus is given back to it by hand (hooks/use-return-focus.ts).
  const wsFocus = useReturnFocus()

  const taskFilters = React.useMemo(
    () => ({
      journey_id: journeyKey,
      search: taskSearch || undefined,
      category: activeFilter(taskCategory),
      owner_id: activeFilter(taskOwner === ALL ? moreFilters.owner_id : taskOwner),
      status: activeFilter(moreFilters.status),
      due_from: moreFilters.due_from || undefined,
      due_to: moreFilters.due_to || undefined,
      overdue_only: moreFilters.overdue_only || undefined,
      page: taskPage,
      per_page: taskPerPage,
    }),
    [journeyKey, taskSearch, taskCategory, taskOwner, moreFilters, taskPage, taskPerPage],
  )

  /* -- Journey list sheet state -- */
  const [journeyListOpen, setJourneyListOpen] = React.useState(false)
  const [journeyListTitle, setJourneyListTitle] = React.useState('Onboarding Journeys')
  const [journeyFilters, setJourneyFilters] = React.useState<JourneyFilters>({ page: 1, per_page: 25 })

  /* -- Probation tab state -- */
  const [probationFilters, setProbationFilters] = React.useState<ProbationFilters>({ page: 1, per_page: 25 })

  /* -- Dialog / sheet state -- */
  const [taskSheetOpen, setTaskSheetOpen] = React.useState(false)
  const [editingTask, setEditingTask] = React.useState<OnbTask | null>(null)
  const [journeySheetOpen, setJourneySheetOpen] = React.useState(false)
  const [editingJourney, setEditingJourney] = React.useState<OnbJourney | null>(null)
  // "Link employee": the small dialog that puts a journey with no employee record on one. Opened from a button, so focus is given back to it by hand (hooks/use-return-focus.ts).
  const [linkOpen, setLinkOpen] = React.useState(false)
  const linkFocus = useReturnFocus()
  const [offerDialogOpen, setOfferDialogOpen] = React.useState(false)
  const consumedOfferId = React.useRef<string | null>(null)
  // The id the address bar was last cleaned of, so the replace happens once per handoff.
  const cleanedOfferId = React.useRef<string | null>(null)
  // The offer a Recruitment handoff asked for. It is read from the address bar
  // ONCE, the parameter is then removed from the URL, and this is cleared when
  // the dialog closes - so reopening the dialog never re-selects a stale offer.
  const [pendingOfferId, setPendingOfferId] = React.useState<string | null>(null)
  const [filtersSheetOpen, setFiltersSheetOpen] = React.useState(false)
  const [documentsOpen, setDocumentsOpen] = React.useState(false)
  const [contactsOpen, setContactsOpen] = React.useState(false)
  const [notesOpen, setNotesOpen] = React.useState(false)
  const [stageDialog, setStageDialog] = React.useState<OnbStage | null>(null)

  React.useEffect(() => {
    if (!offerIdInUrl) {
      // Nothing in the address: the next handoff, even for the same offer, is a new one.
      consumedOfferId.current = null
      cleanedOfferId.current = null
      return
    }
    if (optionsLoading) return
    const step = consumeOfferParam(offerIdInUrl, consumedOfferId.current)
    consumedOfferId.current = step.consumed
    if (step.offerId) {
      setPendingOfferId(step.offerId)
      setOfferDialogOpen(true)
    }
    // Whether it was new or already handled, it does not belong in the address any more.
    if (cleanedOfferId.current !== offerIdInUrl) {
      cleanedOfferId.current = offerIdInUrl
      const here = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
      router.replace(withoutOfferParam(here, searchParams), { scroll: false })
    }
  }, [offerIdInUrl, optionsLoading, pathname, router, searchParams])

  /*
   * `?action=new-journey` (the link of the Talent dashboard): open the New journey sheet ONCE, then take the key out of the address bar. The same contract as the offer handoff above;
   * an unknown key is ignored (nothing opens, the address is left alone). The flag is cleared when the key is gone, so a second link in the same visit opens it again.
   */
  const handledAction = React.useRef(false)

  React.useEffect(() => {
    if (actionInUrl !== NEW_JOURNEY_ACTION) {
      handledAction.current = false
      return
    }
    if (handledAction.current || optionsLoading) return
    handledAction.current = true
    setEditingJourney(null)
    setJourneySheetOpen(true)
    const here = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
    router.replace(withoutActionParam(here, searchParams), { scroll: false })
  }, [actionInUrl, optionsLoading, pathname, router, searchParams])

  /* The organisation's own lists, fetched only when a form that needs them opens. */
  const orgReference = useOrgReference(offerDialogOpen || journeySheetOpen)
  const [probationWindowRow, setProbationWindowRow] = React.useState<OnbProbation | null>(null)
  const [probationDecision, setProbationDecision] = React.useState<{
    row: OnbProbation
    decision: 'confirm' | 'extend' | 'terminate'
  } | null>(null)
  const [confirmation, setConfirmation] = React.useState<{
    title: string
    description?: string
    confirmLabel?: string
    destructive?: boolean
    run: () => Promise<MutationResult>
  } | null>(null)

  /* -- Data -- */
  const { kpis, totals, loading: kpisLoading, error: kpisError, retry: retryKpis } =
    useOnboardingOverview(undefined, refreshKey)

  const { tasks, pagination: taskPagination, summary: taskSummary, loading: tasksLoading, error: tasksError, retry: retryTasks } =
    useOnboardingTasks(taskFilters, refreshKey)

  const { workstreams, loading: workstreamsLoading, error: workstreamsError, retry: retryWorkstreams } =
    useOnboardingWorkstreams(journeyKey, refreshKey)

  /* The evidence behind those counts, for the same journey: read when a workstream's sheet is opened (and again after each save), not on every visit. */
  const { data: wsData, loading: wsLoading, error: wsError, retry: retryWorkstreamData } =
    useOnboardingWorkstreamData(wsPanel ? effectiveJourneyId : null, refreshKey)

  const {
    journey, stages, stageProgress, contacts, notes, documents,
    loading: detailLoading, error: detailError, retry: retryDetail,
  } = useJourneyDetail(effectiveJourneyId, refreshKey)

  const {
    journeys, pagination: journeyPagination, loading: journeysLoading,
    error: journeysError, retry: retryJourneys,
  } = useOnboardingJourneys(journeyFilters, journeyListOpen, refreshKey)

  const {
    rows: probationRows, pagination: probationPagination, summary: probationSummary,
    loading: probationLoading, error: probationError, retry: retryProbation,
  } = useOnboardingProbation(probationFilters, activeTab === 'probation', refreshKey)

  const { timeline, loading: timelineLoading, error: timelineError, retry: retryTimeline } =
    useLifecycleTimeline(effectiveJourneyId, activeTab === 'timeline', refreshKey)

  const mutations = useOnboardingMutations()

  /* -- Helpers -- */
  const selectJourney = React.useCallback((id: number | null) => {
    setSelectedJourneyId(id)
    setJourneyTouched(true)
    setTaskPage(1)
    setSelectedTaskIds([])
  }, [])

  const openJourneyList = React.useCallback((title: string, filters: Partial<JourneyFilters> = {}) => {
    setJourneyListTitle(title)
    setJourneyFilters({ page: 1, per_page: 25, ...filters })
    setJourneyListOpen(true)
  }, [])

  /** A key-figure card drills into whatever it counts. */
  const drillIntoKpi = React.useCallback(
    (kpi: OnbKpi) => {
      if (kpi.id === 'probation-due') {
        setProbationFilters({ page: 1, per_page: 25, due_in_days: '30', confirmation_status: 'pending' })
        setActiveTab('probation')
        return
      }

      if (kpi.id === 'onboarding-completion') {
        setMoreFilters({ ...EMPTY_MORE_FILTERS, status: 'pending' })
        setActiveTab('preboarding')
        setTaskPage(1)
        return
      }

      openJourneyList(kpi.title, kpi.filter as Partial<JourneyFilters>)
    },
    [openJourneyList],
  )

  /**
   * A task cannot exist without a journey (journey_id is required), so Add Task
   * routes to whatever is actually missing instead of sitting disabled: pick a
   * hire when journeys exist, create the first one when none do.
   */
  const hasJourneys = (options?.journeys.length ?? 0) > 0

  const startAddTask = React.useCallback(() => {
    if (effectiveJourneyId) {
      setEditingTask(null)
      setTaskSheetOpen(true)
      return
    }

    if (hasJourneys) {
      openJourneyList('Select a hire to add a task for')
      return
    }

    setEditingJourney(null)
    setJourneySheetOpen(true)
  }, [effectiveJourneyId, hasJourneys, openJourneyList])

  /** "Browse journeys" is a dead end on an empty tenant - offer creation instead. */
  const browseOrCreateJourneys = React.useCallback(() => {
    if (hasJourneys) {
      openJourneyList('Onboarding Journeys')
      return
    }

    setEditingJourney(null)
    setJourneySheetOpen(true)
  }, [hasJourneys, openJourneyList])

  const addTaskHint = effectiveJourneyId
    ? 'Add a preboarding task for this hire'
    : hasJourneys
      ? 'Select a hire first'
      : 'Create an onboarding journey first'

  const toggleTaskSelection = (id: number) => {
    setSelectedTaskIds((state) =>
      state.includes(id) ? state.filter((value) => value !== id) : [...state, id],
    )
  }

  const allVisibleSelected = tasks.length > 0 && tasks.every((task) => selectedTaskIds.includes(task.id))

  const clearFilters = () => {
    setTaskSearch('')
    setTaskCategory(ALL)
    setTaskOwner(ALL)
    setMoreFilters(EMPTY_MORE_FILTERS)
    setTaskPage(1)
  }

  const activeFilterCount =
    (taskCategory !== ALL ? 1 : 0) +
    (taskOwner !== ALL ? 1 : 0) +
    (moreFilters.owner_id !== ALL ? 1 : 0) +
    (moreFilters.status !== ALL ? 1 : 0) +
    (moreFilters.due_from ? 1 : 0) +
    (moreFilters.due_to ? 1 : 0) +
    (moreFilters.overdue_only ? 1 : 0)

  /** Export what the task table currently shows, client-side - no new endpoint. */
  const exportTasks = () => {
    if (tasks.length === 0) {
      setResult({ ok: false, message: 'There is nothing to export.' })
      return
    }

    const header = ['Task', 'Category', 'Due Date', 'Owner', 'Status']
    const rows = tasks.map((task) => [
      task.title,
      task.category_label ?? '',
      task.due_date_label ?? '',
      taskOwnerOf(task).name,
      task.status_label ?? '',
    ])

    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')

    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `onboarding-tasks-${journey?.journey_code ?? 'all'}.csv`
    link.click()
    URL.revokeObjectURL(url)

    setResult({ ok: true, message: `Exported ${tasks.length} task(s).` })
  }

  const remindOpenTasks = async () => {
    const open = tasks.filter((task) => task.status !== 'completed').map((task) => task.id)

    if (open.length === 0) {
      setResult({ ok: false, message: 'There are no open tasks with which to record reminder activity.' })
      return
    }

    await report(mutations.bulkTasks('remind', open))
  }

  /* A refused screen says so once, with nothing to press, instead of nine "Retry" strips. */
  const refusal = [optionsError, kpisError, tasksError, detailError].find((message) => isPermissionRefusal(message))

  if (refusal) {
    return (
      <div className="flex h-full flex-col gap-6 bg-background">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-medium text-foreground">Onboarding & Employee Lifecycle Center</h1>
          <p className="text-sm text-muted-foreground">Manage end-to-end employee onboarding and lifecycle milestones.</p>
        </div>
        <ScreenLoadError screen="Onboarding" message={refusal} />
      </div>
    )
  }

  const summary = onboardingSummary(totals)
  const stagesDone = stages.filter((stage) => stage.status === 'completed').length

  /* HRIT's Salary Structure: the payroll step links to it only for a person whose menu has it (resolveAccessLink falls back to the dashboard for anybody else). */
  const salaryStructureLink = resolveAccessLink(HRIT_SALARY_STRUCTURE_ACCESS_LINK)
  const openSalaryStructure =
    salaryStructureLink !== '/dashboard' && journey?.employee_id ? () => router.push(salaryStructureLink) : undefined

  const startNewJourney = () => {
    setEditingJourney(null)
    setJourneySheetOpen(true)
  }

  /** The one "choose a hire" state, for the tabs that are about one hire. */
  const noHire = (
    <NoHireNotice hasJourneys={hasJourneys} onBrowse={() => openJourneyList('Onboarding Journeys')} onCreate={startNewJourney} />
  )

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-background pb-8 pr-1 custom-scrollbar">
      {/* ============================== Header ============================== */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl font-medium text-foreground">Onboarding & Employee Lifecycle Center</h1>
          {summary ? (
            <p className="max-w-3xl text-base text-foreground" data-testid="onboarding-summary">
              {summary}
            </p>
          ) : kpisLoading ? (
            <Skeleton className="h-5 w-96 max-w-full" />
          ) : (
            <p className="text-base text-muted-foreground">Manage end-to-end employee onboarding and lifecycle milestones.</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <div className="relative hidden w-64 md:block">
            <Search aria-hidden="true" className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search for a hire, press Enter"
              aria-label="Search hires"
              className="bg-background pl-9"
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const value = (event.target as HTMLInputElement).value.trim()
                openJourneyList(value ? `Results for “${value}”` : 'Onboarding Journeys', { search: value })
              }}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2 bg-background">
                More actions <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={startNewJourney}>New journey</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setOfferDialogOpen(true)}>
                Start from accepted offer
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openJourneyList('Onboarding Journeys')}>
                Browse all journeys
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={remindOpenTasks} disabled={mutations.saving}>
                Record reminder activity for open tasks
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportTasks}>Export tasks (CSV)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button className="gap-2" title={addTaskHint} onClick={startAddTask}>
            <Plus className="size-4" /> Add task
          </Button>
        </div>
      </header>

      {result && <ResultBanner result={result} onDismiss={() => setResult(null)} />}

      {optionsError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3">
          <span className="text-sm text-foreground">{optionsError}</span>
          <Button variant="outline" size="sm" onClick={retryOptions}>
            Try again
          </Button>
        </div>
      )}

      {/* ============================== Key figures, once ============================== */}
      <div className={KPI_ROW}>
        {kpisLoading &&
          Array.from({ length: 5 }).map((_, index) => <KpiCard key={index} label="Key figure" value="" state="loading" />)}

        {!kpisLoading && kpisError && (
          <div role="alert" className="col-span-full flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3">
            <span className="text-sm text-foreground">{kpisError}</span>
            <Button variant="outline" size="sm" onClick={retryKpis}>
              Try again
            </Button>
          </div>
        )}

        {!kpisLoading &&
          !kpisError &&
          kpis.map((kpi) => (
            <KpiCard
              key={kpi.id}
              label={kpi.title}
              value={kpi.value}
              caption={kpi.subtitle}
              onSelect={() => drillIntoKpi(kpi)}
              ariaLabel={kpiAriaLabel(kpi)}
              testId={`onboarding-kpi-${kpi.id}`}
            >
              {kpi.progress !== undefined && <Meter percent={kpi.progress} />}
            </KpiCard>
          ))}
      </div>

      {/* =============================== Tabs =============================== */}
      <PageTabs
        tabs={TABS}
        active={activeTab}
        onChange={(id) => setActiveTab(id as TabId)}
        label="Onboarding sections"
        idPrefix="onb"
      />

      <div
        role="tabpanel"
        id={tabPanelId('onb', activeTab)}
        aria-labelledby={tabButtonId('onb', activeTab)}
        tabIndex={0}
        className="flex flex-col gap-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* ============ The hire the tab is about (not on Probation: that is a list across all hires) ============ */}
        {activeTab !== 'probation' && (
          <>
            <OnboardingHireStrip
              journey={journey}
              loading={detailLoading}
              error={detailError}
              stagesDone={stagesDone}
              stagesTotal={stages.length}
              progress={stageProgress}
              documentCount={documents.length}
              contactCount={contacts.length}
              noteCount={notes.length}
              onRetry={retryDetail}
              onChangeHire={() => openJourneyList('Onboarding Journeys')}
              onEditJourney={() => {
                setEditingJourney(journey)
                setJourneySheetOpen(true)
              }}
              onViewEmployee={() => router.push(resolveAccessLink(EMPLOYEE_DIRECTORY_ACCESS_LINK))}
              onOpenDocuments={() => setDocumentsOpen(true)}
              onOpenContacts={() => setContactsOpen(true)}
              onOpenNotes={() => setNotesOpen(true)}
            />

            <LinkEmployeeStrip
              journey={journey}
              onLink={(event) => {
                linkFocus.remember(event.currentTarget)
                setLinkOpen(true)
              }}
            />
          </>
        )}

        {/* ============================== Preboarding ============================== */}
        {activeTab === 'preboarding' && (
          <>
            <div className={DASHBOARD_GRID}>
              <Panel
                title="Preboarding tasks"
                description={journey ? `The checklist of ${journey.name}.` : 'Every open checklist across the journeys.'}
                className={journey ? 'lg:col-span-8' : 'lg:col-span-12'}
                testId="onboarding-tasks"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[170px]">
                    <Select
                      value={taskCategory}
                      options={withAll(options?.categories ?? [], 'All tasks')}
                      onChange={(value) => {
                        setTaskCategory(value)
                        setTaskPage(1)
                      }}
                      aria-label="Filter by category"
                    />
                  </div>
                  <div className="w-[170px]">
                    <Select
                      value={taskOwner}
                      options={withAll(options?.owners ?? [], 'All owners')}
                      onChange={(value) => {
                        setTaskOwner(value)
                        setTaskPage(1)
                      }}
                      aria-label="Filter by owner"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setFiltersSheetOpen(true)}
                    aria-label={activeFilterCount > 0 ? `More filters, ${activeFilterCount} active` : 'More filters'}
                  >
                    <Filter className="size-4" />
                    More filters
                    {activeFilterCount > 0 && <span className="tabular-nums text-muted-foreground">({activeFilterCount})</span>}
                  </Button>
                  {activeFilterCount > 0 && (
                    <Button variant="ghost" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                </div>

                {selectedTaskIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                    <span className="text-sm text-foreground">{selectedTaskIds.length} selected</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={mutations.saving}
                      onClick={async () => {
                        await report(mutations.bulkTasks('complete', selectedTaskIds))
                        setSelectedTaskIds([])
                      }}
                    >
                      Mark complete
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={mutations.saving}
                      onClick={async () => {
                        await report(mutations.bulkTasks('remind', selectedTaskIds))
                        setSelectedTaskIds([])
                      }}
                    >
                      Record reminder activity
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      disabled={mutations.saving}
                      onClick={() =>
                        setConfirmation({
                          title: `Delete ${selectedTaskIds.length} task(s)?`,
                          description: 'They will no longer appear on this journey.',
                          confirmLabel: 'Delete',
                          destructive: true,
                          run: async () => {
                            const outcome = await mutations.bulkTasks('delete', selectedTaskIds)
                            setSelectedTaskIds([])
                            return outcome
                          },
                        })
                      }
                    >
                      Delete
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedTaskIds([])}>
                      Clear
                    </Button>
                  </div>
                )}

                <div className="-mx-5 -mb-5 overflow-x-auto border-t border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-10 pl-5">
                          <Checkbox
                            checked={allVisibleSelected}
                            indeterminate={selectedTaskIds.length > 0 && !allVisibleSelected}
                            onCheckedChange={(checked) =>
                              setSelectedTaskIds(checked ? tasks.map((task) => task.id) : [])
                            }
                            aria-label="Select all tasks"
                          />
                        </TableHead>
                        <TableHead>Task</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Due date</TableHead>
                        <TableHead>Owner</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="w-12 pr-5">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tasksLoading && <TableSkeleton columns={7} />}

                      {!tasksLoading && tasksError && (
                        <TableMessageRow
                          colSpan={7}
                          tone="error"
                          title="Could not load preboarding tasks"
                          description={tasksError}
                          action={
                            <Button variant="outline" size="sm" onClick={retryTasks}>
                              Try again
                            </Button>
                          }
                        />
                      )}

                      {/* THE ONE EMPTY STATE of the screen: with no hire chosen the table says so here, once; the other tabs show the same sentence in a card. */}
                      {!tasksLoading && !tasksError && tasks.length === 0 && (
                        <TableMessageRow
                          colSpan={7}
                          title={effectiveJourneyId ? 'No tasks match these filters' : NO_HIRE_TITLE}
                          description={
                            effectiveJourneyId
                              ? 'Add a task, or clear the filters to see everything.'
                              : NO_HIRE_TEXT
                          }
                          action={
                            effectiveJourneyId ? (
                              <div className="flex gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setEditingTask(null)
                                    setTaskSheetOpen(true)
                                  }}
                                >
                                  Add task
                                </Button>
                                {activeFilterCount > 0 && (
                                  <Button variant="ghost" size="sm" onClick={clearFilters}>
                                    Clear filters
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <div className="flex gap-2">
                                {hasJourneys && (
                                  <Button variant="outline" size="sm" onClick={() => openJourneyList('Onboarding Journeys')}>
                                    Browse journeys
                                  </Button>
                                )}
                                <Button size="sm" onClick={startNewJourney}>
                                  New journey
                                </Button>
                              </div>
                            )
                          }
                        />
                      )}

                      {!tasksLoading &&
                        !tasksError &&
                        tasks.map((task) => (
                          <TableRow key={task.id}>
                            <TableCell className="py-3 pl-5">
                              <Checkbox
                                checked={selectedTaskIds.includes(task.id)}
                                onCheckedChange={() => toggleTaskSelection(task.id)}
                                aria-label={`Select ${task.title}`}
                              />
                            </TableCell>
                            <TableCell className="py-3 text-sm text-foreground">
                              <button
                                type="button"
                                className="text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => {
                                  setEditingTask(task)
                                  setTaskSheetOpen(true)
                                }}
                              >
                                {task.title}
                              </button>
                            </TableCell>
                            <TableCell className="py-3 text-sm text-muted-foreground">
                              {task.category_label ?? '—'}
                            </TableCell>
                            <TableCell className="py-3 text-sm text-muted-foreground">
                              <span className="flex flex-wrap items-center gap-2">
                                {task.due_date_label ?? '—'}
                                {task.is_overdue && (
                                  <StatusBadge variant="error" size="sm">
                                    Overdue
                                  </StatusBadge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="py-3">
                              <TaskOwnerCell task={task} />
                            </TableCell>
                            <TableCell className="py-3">
                              <StatusBadge variant={taskStatusVariant(task.status)} size="sm">
                                {task.status === 'completed' && <Check aria-hidden="true" className="mr-1 inline size-3" />}
                                {task.status_label}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="py-3 pr-5 text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`Actions for ${task.title}`}
                                  className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <MoreHorizontal aria-hidden="true" className="size-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onClick={() =>
                                      report(mutations.completeTask(task.id, task.status === 'completed'))
                                    }
                                  >
                                    {task.status === 'completed' ? 'Reopen' : 'Mark complete'}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setEditingTask(task)
                                      setTaskSheetOpen(true)
                                    }}
                                  >
                                    Edit task
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => report(mutations.bulkTasks('remind', [task.id]))}>
                                    Record reminder activity
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive"
                                    onClick={() =>
                                      setConfirmation({
                                        title: 'Delete this task?',
                                        description: task.title,
                                        confirmLabel: 'Delete',
                                        destructive: true,
                                        run: () => mutations.deleteTask(task.id),
                                      })
                                    }
                                  >
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>

                  <PaginationBar
                    page={taskPagination.page}
                    perPage={taskPagination.per_page}
                    total={taskPagination.total}
                    lastPage={taskPagination.last_page}
                    onPageChange={setTaskPage}
                    onPerPageChange={(value) => {
                      setTaskPerPage(value)
                      setTaskPage(1)
                    }}
                  />
                </div>
              </Panel>

              {/* The stage plan of the chosen hire. With no hire the table above takes the whole width. */}
              {journey && (
                <Panel
                  title="Journey progress"
                  description={stages.length > 0 ? `${stagesDone} of ${stages.length} stages complete` : undefined}
                  state={detailLoading ? 'loading' : stages.length === 0 ? 'empty' : 'ready'}
                  emptyText="This journey has no stages yet."
                  className="lg:col-span-4"
                  testId="onboarding-stage-panel"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Stages complete</span>
                      <span className="tabular-nums text-foreground">{stageProgress}%</span>
                    </div>
                    <Meter percent={stageProgress} />
                  </div>

                  <ol aria-label="Stages of the journey" className="-mx-3 flex flex-col">
                    {stages.map((stage) => (
                      <li key={stage.id}>
                        <RowShell
                          onSelect={() => setStageDialog(stage)}
                          ariaLabel={`${stage.title}: ${stageStatusWord(stage.status)}. Edit this stage`}
                          className="flex items-start gap-3"
                        >
                          <span className="mt-0.5">
                            <StageMarker status={stage.status} />
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="text-sm text-foreground">{stage.title}</span>
                            <span className="text-xs text-muted-foreground">
                              {[stageStatusWord(stage.status), stage.date_label].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </RowShell>
                      </li>
                    ))}
                  </ol>
                </Panel>
              )}
            </div>

            {/* What each part of the hire's setup has recorded: IT, learning, payroll, benefits, compliance. One row each; Open shows it in a sheet. */}
            {effectiveJourneyId && (
              <WorkstreamReadiness
                workstreams={workstreams}
                loading={workstreamsLoading}
                error={workstreamsError}
                onRetry={retryWorkstreams}
                onOpen={(key) => {
                  wsFocus.remember()
                  setWsPanel(key)
                }}
              />
            )}
          </>
        )}

        {activeTab === 'journey' && (
          <JourneyTab
            journey={journey}
            stages={stages}
            progress={stageProgress}
            loading={detailLoading}
            error={detailError}
            saving={mutations.saving}
            onEditStage={setStageDialog}
            onToggleStage={(stage) =>
              report(mutations.completeStage(stage.id, stage.status === 'completed'))
            }
            onRetry={retryDetail}
            emptyState={noHire}
          />
        )}

        {activeTab === 'probation' && (
          <ProbationTab
            rows={probationRows}
            pagination={probationPagination}
            summary={probationSummary}
            loading={probationLoading}
            error={probationError}
            saving={mutations.saving}
            filters={probationFilters}
            options={options}
            onFilterChange={(patch) => setProbationFilters((state) => ({ ...state, ...patch }))}
            onDecide={(row, decision) => setProbationDecision({ row, decision })}
            onEditWindow={setProbationWindowRow}
            onRetry={retryProbation}
          />
        )}

        {activeTab === 'timeline' && (
          <TimelineTab
            journey={journey}
            timeline={timeline}
            loading={timelineLoading || detailLoading}
            error={timelineError}
            onRetry={retryTimeline}
            emptyState={noHire}
          />
        )}
      </div>

      {totals && !kpisLoading && (
        <p className="text-xs text-muted-foreground">
          {totals.total_journeys} journey(s) · {totals.completed_tasks}/{totals.total_tasks} tasks complete ·{' '}
          {totals.overdue_tasks} overdue
          {taskSummary ? ` · ${taskSummary.total} task(s) in the current view` : ''}
        </p>
      )}

      {/* ============================== Overlays ============================== */}
      <OnboardingWorkstreamSheet
        open={wsPanel !== null}
        panel={wsPanel}
        journeyId={effectiveJourneyId}
        journeyName={journey?.name ?? null}
        data={wsData}
        loading={wsLoading}
        error={wsError}
        onRetry={retryWorkstreamData}
        libraryPolicies={options?.policies}
        saving={mutations.saving}
        onClose={() => setWsPanel(null)}
        onCloseAutoFocus={wsFocus.onCloseAutoFocus}
        onShowTasks={(key) => {
          setTaskCategory(key)
          setTaskPage(1)
          setActiveTab('preboarding')
          setWsPanel(null)
        }}
        onOpenSalaryStructure={openSalaryStructure}
        onIssueAsset={(id, payload) => report(mutations.issueAsset(id, payload))}
        onReturnAsset={(assetId) => report(mutations.returnAsset(assetId))}
        onEnrolBenefit={(id, payload) => report(mutations.enrolBenefit(id, payload))}
        onAcknowledgePolicy={(id, payload) => report(mutations.acknowledgePolicy(id, payload))}
        onSavePayroll={(id, payload) => report(mutations.savePayroll(id, payload))}
      />

      <TaskSheet
        open={taskSheetOpen}
        task={editingTask}
        journeyId={effectiveJourneyId}
        journeyName={journey?.name ?? null}
        options={options}
        saving={mutations.saving}
        onClose={() => setTaskSheetOpen(false)}
        onSubmit={async (payload) => {
          const outcome = await report(
            editingTask
              ? mutations.updateTask(editingTask.id, payload)
              : mutations.createTask(payload),
          )
          if (outcome.ok) setTaskSheetOpen(false)
        }}
      />

      <JourneySheet
        open={journeySheetOpen}
        journey={editingJourney}
        options={options}
        orgReference={orgReference}
        saving={mutations.saving}
        onClose={() => setJourneySheetOpen(false)}
        onSubmit={async (payload) => {
          // Not routed through report(): a refusal (422) belongs INSIDE the sheet, where the person is looking, not only in a banner behind the overlay.
          const outcome = await (
            editingJourney
              ? mutations.updateJourney(editingJourney.id, payload)
              : mutations.createJourney(payload)
          )
          if (!outcome.ok) return outcome
          setResult(outcome)
          bumpRefresh()
          setJourneySheetOpen(false)
          // Land on the journey that was just created, so Add Task works next.
          if (!editingJourney && outcome.id) selectJourney(outcome.id)
          return outcome
        }}
      />

      <LinkEmployeeDialog
        open={linkOpen}
        journey={journey}
        options={options}
        saving={mutations.saving}
        onClose={() => setLinkOpen(false)}
        onCloseAutoFocus={linkFocus.onCloseAutoFocus}
        onSubmit={async (employeeId) => {
          if (!journey) return { ok: false, message: 'Choose a journey first.' }
          // Not routed through report(): a refusal (422) belongs INSIDE the dialog, where the person is looking, not only in a banner behind the overlay.
          const outcome = await mutations.updateJourney(journey.id, { employee_id: employeeId })
          if (!outcome.ok) return outcome
          setResult(outcome)
          bumpRefresh()
          setLinkOpen(false)
          return outcome
        }}
      />

      <StartFromOfferDialog
        open={offerDialogOpen}
        options={options}
        orgReference={orgReference}
        initialOfferId={pendingOfferId}
        saving={mutations.saving}
        onClose={() => {
          setOfferDialogOpen(false)
          setPendingOfferId(null)
        }}
        onOpenRecruitment={() => {
          setOfferDialogOpen(false)
          setPendingOfferId(null)
          router.push(resolveAccessLink(TALENT_RECRUITMENT_ACCESS_LINK))
        }}
        onSubmit={async (offerId) => {
          // Not routed through report(): a refusal (422) belongs INSIDE the dialog,
          // where the person is looking, not only in a banner behind the overlay.
          const outcome = await mutations.createJourneyFromOffer(offerId)
          if (!outcome.ok) return outcome
          setResult(outcome)
          bumpRefresh()
          setOfferDialogOpen(false)
          setPendingOfferId(null)
          if (outcome.id) selectJourney(outcome.id)
          else openJourneyList('Onboarding Journeys')
          return outcome
        }}
      />

      <JourneyListSheet
        open={journeyListOpen}
        title={journeyListTitle}
        journeys={journeys}
        pagination={journeyPagination}
        loading={journeysLoading}
        error={journeysError}
        filters={journeyFilters}
        options={options}
        selectedId={effectiveJourneyId}
        onFilterChange={(patch) => setJourneyFilters((state) => ({ ...state, ...patch }))}
        onSelect={(selected) => {
          selectJourney(selected.id)
          setJourneyListOpen(false)
        }}
        onEdit={(selected) => {
          setEditingJourney(selected)
          setJourneySheetOpen(true)
        }}
        onDelete={(selected) =>
          setConfirmation({
            title: 'Delete this onboarding journey?',
            description: `${selected.name} (${selected.journey_code}) and all its tasks, stages, documents and notes will be removed.`,
            confirmLabel: 'Delete',
            destructive: true,
            run: async () => {
              const outcome = await mutations.deleteJourney(selected.id)
              if (outcome.ok && effectiveJourneyId === selected.id) selectJourney(null)
              return outcome
            },
          })
        }
        onClose={() => setJourneyListOpen(false)}
        onRetry={retryJourneys}
      />

      <TaskFiltersSheet
        open={filtersSheetOpen}
        value={moreFilters}
        options={options}
        onApply={(filters) => {
          setMoreFilters(filters)
          setTaskPage(1)
          setFiltersSheetOpen(false)
        }}
        onReset={() => {
          setMoreFilters(EMPTY_MORE_FILTERS)
          setTaskPage(1)
          setFiltersSheetOpen(false)
        }}
        onClose={() => setFiltersSheetOpen(false)}
      />

      <DocumentsSheet
        open={documentsOpen}
        documents={documents}
        options={options}
        saving={mutations.saving}
        journeyName={journey?.name ?? null}
        onClose={() => setDocumentsOpen(false)}
        onCreate={(payload) => {
          if (effectiveJourneyId) report(mutations.createDocument(effectiveJourneyId, payload))
        }}
        onUpload={(documentId, file) => report(mutations.uploadDocumentFile(documentId, file))}
        onStatusChange={(documentId, status: OnbDocument['status']) =>
          report(mutations.updateDocument(documentId, { status }))
        }
        onDelete={(documentId) =>
          setConfirmation({
            title: 'Delete this document?',
            confirmLabel: 'Delete',
            destructive: true,
            run: () => mutations.deleteDocument(documentId),
          })
        }
      />

      <ContactsSheet
        open={contactsOpen}
        contacts={contacts}
        journeyName={journey?.name ?? null}
        onClose={() => setContactsOpen(false)}
        onAssign={() => {
          setContactsOpen(false)
          setEditingJourney(journey)
          setJourneySheetOpen(true)
        }}
      />

      <NotesSheet
        open={notesOpen}
        notes={notes}
        saving={mutations.saving}
        journeyName={journey?.name ?? null}
        onClose={() => setNotesOpen(false)}
        onCreate={(payload) => {
          if (effectiveJourneyId) report(mutations.createNote(effectiveJourneyId, payload))
        }}
        onUpdate={(id, payload) => report(mutations.updateNote(id, payload))}
        onDelete={(id) =>
          setConfirmation({
            title: 'Delete this note?',
            confirmLabel: 'Delete',
            destructive: true,
            run: () => mutations.deleteNote(id),
          })
        }
      />

      <StageDialog
        open={Boolean(stageDialog)}
        stage={stageDialog}
        saving={mutations.saving}
        onClose={() => setStageDialog(null)}
        onSubmit={async (payload) => {
          if (!stageDialog) return
          const outcome = await report(mutations.updateStage(stageDialog.id, payload))
          if (outcome.ok) setStageDialog(null)
        }}
      />

      <ProbationWindowDialog
        open={Boolean(probationWindowRow)}
        row={probationWindowRow}
        saving={mutations.saving}
        onClose={() => setProbationWindowRow(null)}
        onSubmit={async (payload) => {
          if (!probationWindowRow) return
          const outcome = await report(mutations.updateProbation(probationWindowRow.id, payload))
          if (outcome.ok) setProbationWindowRow(null)
        }}
      />

      <ProbationDecisionDialog
        open={Boolean(probationDecision)}
        row={probationDecision?.row ?? null}
        decision={probationDecision?.decision ?? 'confirm'}
        saving={mutations.saving}
        onClose={() => setProbationDecision(null)}
        onSubmit={async (payload) => {
          if (!probationDecision) return
          const outcome = await report(
            mutations.decideProbation(probationDecision.row.id, probationDecision.decision, payload),
          )
          if (outcome.ok) setProbationDecision(null)
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmation)}
        title={confirmation?.title ?? ''}
        description={confirmation?.description}
        confirmLabel={confirmation?.confirmLabel}
        destructive={confirmation?.destructive}
        saving={mutations.saving}
        onClose={() => setConfirmation(null)}
        onConfirm={async () => {
          if (!confirmation) return
          await report(confirmation.run())
          setConfirmation(null)
        }}
      />
    </div>
  )
}
