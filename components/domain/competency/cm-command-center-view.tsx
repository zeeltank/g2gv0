'use client'

import React from 'react'
import { Award, ChevronDown, ClipboardList, ListChecks, Star, Target, Users, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ALL_VALUE, ActionList, ActivityList, ColumnChart, DASHBOARD_GRID, DashboardFilters, DashboardPage, DonutChart, GlanceStrip, HorizontalBars,
  KPI_GRID, KpiCard, MiniCalendar, Panel, ProgressList, SegmentedControl, TrustBar, type CalendarEvent, type FilterField, type PanelProps,
} from '@/components/shared/dashboard'
import { VIEW_OPTIONS, emptyViewCopy, shownView, showViewToggle, teamSentence } from '@/lib/competency/team-scope'
import {
  DUE_SERIES, LEVELS_SERIES, RATINGS_SERIES, centerRows, doNext, dueChart, gapRows, gapsNote, glance, headline, kpiFigures, levelsChart, progressRows,
  ratingsChart, requirementNotes, requirementSlices, trustSegments, wholePercent, type AnalyticsSlot, type KpiKey,
} from '@/lib/competency/dashboard-figures'
import type {
  CapabilityHealth, CommandCenterCalendarEvent, CommandCenterData, CompetencyFilterOptions, CompetencyFilters, DashboardView,
} from '@/services/competency'
import {
  ASSESSMENTS, ASSIGNMENTS, AUDIT, CALENDAR_KINDS, CENTERS, DO_NEXT_DESTINATION, GAP_INBOX, GLANCE_DESTINATION,
  PROGRESS_DESTINATION, ROLE_REQUIREMENTS, quickActionsFor, type Destination,
} from './cm-dashboard-targets'

const nf = (n: number) => n.toLocaleString()

/** The anchor the "Needs attention" figure scrolls to. */
const DO_NEXT_ID = 'dashboard-do-next'

/** The calendar and the month being looked at. The container owns this state (it also owns the request); the view only draws it. */
export interface DashboardCalendarProps {
  status: 'loading' | 'ready' | 'error' | 'unavailable'
  events: CommandCenterCalendarEvent[]
  month: Date
  onMonthChange: (month: Date) => void
  selected: Date | undefined
  onSelect: (day: Date | undefined) => void
  onRetry: () => void
}

/** The figures behind the charts, and what the request for them is doing. The container owns the request; the view only draws it. */
export interface DashboardAnalyticsProps extends AnalyticsSlot {
  onRetry: () => void
}

export interface CommandCenterViewProps {
  filters: CompetencyFilters
  onFilterChange: (key: keyof CompetencyFilters, value: string) => void
  onReset: () => void
  loading: boolean
  error: string | null
  onRetry: () => void
  data: CommandCenterData | null
  filterOptions: CompetencyFilterOptions | null
  /** A message about the last click (e.g. no access to the target screen). */
  notice: string | null
  onDismissNotice: () => void
  /** Opens a real screen by access link; the container resolves it against the signed-in profile's menu. */
  onOpen: (link: string, query?: string, name?: string) => void
  /** False for anyone who may not rate other people (only HR / admin may): the "Rate someone's capability" shortcut is then left out. */
  canRateOthers?: boolean
  /** Whose figures were asked for. Optional, and the whole organisation by default. */
  view?: DashboardView
  /** Called when the person picks the other view. When it is absent no switch is drawn at all. */
  onViewChange?: (view: DashboardView) => void
  /** The calendar feed. Absent (an older caller) means the calendar card says it is unavailable. */
  calendar?: DashboardCalendarProps
  /** The figures behind the charts. Absent (an older caller) means the charts say they are unavailable. */
  analytics?: DashboardAnalyticsProps
  /** Today, for the calendar. The real date unless a test fixes it. */
  today?: Date
}

const KPI_ICONS: Record<KpiKey, LucideIcon> = {
  met: Target,
  ready: Users,
  checked: Award,
  gaps: ClipboardList,
  attention: ListChecks,
  ratings: Star,
}

/**
 * Everything the Dashboard shows, with no data fetching or routing of its own - so it can be rendered and clicked in a test.
 *
 * The page is read top to bottom:
 *
 *   1  Six key figures                      how ready we are, who is fully ready, how far to trust it, the gaps, what needs a person, how much was rated this month
 *   2  Where things stand (charts)          the role requirements as a ring; ratings month by month; each Center; the biggest gaps
 *   3  What to do and what is due           the numbered to-do list, progress, the calendar, rating levels, what falls due in the next six months, recent activity
 *
 * The definitions (how many competencies, frameworks, roles ...) are one quiet line at the foot of the page. Each card fails on its own: a chart that cannot load does not blank the
 * figures, and the figures failing does not blank the charts.
 */
export function CommandCenterView({
  filters, onFilterChange, onReset, loading, error, onRetry, data, filterOptions, notice, onDismissNotice, onOpen,
  canRateOthers = true, view = 'organisation', onViewChange, calendar, analytics, today,
}: CommandCenterViewProps) {
  const go = (to: Destination) => onOpen(to.link, to.query, to.name)
  const quickActions = quickActionsFor(canRateOthers)
  const now = React.useMemo(() => today ?? new Date(), [today])
  const slot: DashboardAnalyticsProps = analytics ?? { status: 'unavailable', data: null, onRetry: () => undefined }

  const centers = filterOptions?.centers ?? []
  const centersAvailable = filterOptions?.centers_available ?? centers.length > 0
  const fields: FilterField[] = [
    {
      key: 'location_id',
      label: 'Center',
      value: filters.location_id ?? ALL_VALUE,
      options: centers,
      onChange: (v) => onFilterChange('location_id', v),
      disabled: !centersAvailable,
      allLabel: centersAvailable ? 'All' : 'None set up',
      title: !centersAvailable ? (filterOptions?.centers_reason ?? 'No centers are set up for this organisation yet.') : undefined,
    },
    { key: 'department_id', label: 'Department', value: filters.department_id ?? ALL_VALUE, options: filterOptions?.departments ?? [], onChange: (v) => onFilterChange('department_id', v) },
    { key: 'jobrole', label: 'Job role', value: filters.jobrole ?? ALL_VALUE, options: filterOptions?.jobroles ?? [], onChange: (v) => onFilterChange('jobrole', v) },
  ]

  const capability = data?.capability ?? null
  const next = data ? doNext(data) : null
  const summary = data && next ? headline(capability, next.attention) : null

  // The figures that are not about people (definitions, the course-request queue) ignore BOTH narrowings: a Center is chosen, or the team is shown.
  const narrowed = Boolean(data?.scope?.filter_applied) || shownView(data?.scope) === 'my_reports'
  const note = [
    teamSentence(data?.scope),
    narrowed ? 'The counts at the foot of the page and the gap inbox always cover the whole institute.' : null,
  ].filter(Boolean).join(' ') || undefined

  const scrollToNext = () => {
    const el = document.getElementById(DO_NEXT_ID)
    if (!el || typeof el.scrollIntoView !== 'function') return
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }

  const actions = (
    <>
      {onViewChange && showViewToggle(data?.scope) && (
        <div data-testid="dash-view" className="flex flex-col gap-1">
          <SegmentedControl ariaLabel="Show figures for" options={VIEW_OPTIONS} value={view} onChange={onViewChange} />
        </div>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className="gap-1.5">
            Create <ChevronDown aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Opens the screen that does it</DropdownMenuLabel>
          {quickActions.map((qa) => (
            <DropdownMenuItem key={qa.label} onSelect={() => go(qa.to)} className="gap-3">
              <qa.icon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="flex flex-col">
                <span className="text-sm">{qa.label}</span>
                <span className="text-xs text-muted-foreground">{qa.hint}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )

  return (
    <DashboardPage
      title="Dashboard"
      summary={summary}
      actions={actions}
      toolbar={<DashboardFilters fields={fields} onReset={onReset} canReset={Object.keys(filters).length > 0} />}
      note={data && note ? <span data-testid="dash-note">{note}</span> : undefined}
      notice={notice ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted px-4 py-2 text-sm text-foreground">
          <span>{notice}</span>
          <button type="button" onClick={onDismissNotice} className="shrink-0 rounded-sm px-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Dismiss
          </button>
        </div>
      ) : undefined}
    >
      {error ? (
        <ErrorState title="Couldn’t load the dashboard" description={error} retry={onRetry} className="my-8" />
      ) : loading && !data ? (
        <DashboardSkeleton />
      ) : data && next ? (
        <div className="flex flex-col gap-6">
          {/* 1 · Six key figures. When the capability block could not be measured, or nobody is in view, one card says why instead. */}
          {capability === null ? (
            <Panel
              title="Where we stand"
              state="error"
              errorText="Capability health could not be measured right now. The rest of the page is unaffected."
              onRetry={onRetry}
              testId="dash-ready"
            />
          ) : capability.people.in_scope === 0 ? (
            <Panel
              title="Where we stand"
              state="empty"
              emptyText={`${emptyViewCopy(data.scope).title}. ${emptyViewCopy(data.scope).description}`}
              testId="dash-ready"
            />
          ) : (
            <section aria-label="Key figures" data-testid="dash-kpis" className={KPI_GRID}>
              {kpiFigures(capability, next.attention, slot).map((figure) => {
                const Icon = KPI_ICONS[figure.key]
                const open = figure.target === 'gapInbox' ? () => go(GAP_INBOX)
                  : figure.target === 'requirements' ? () => go(ROLE_REQUIREMENTS)
                    : figure.target === 'doNext' ? scrollToNext
                      : undefined
                const trust = trustSegments(capability)
                return (
                  <KpiCard
                    key={figure.key}
                    testId={`kpi-${figure.key}`}
                    label={figure.label}
                    value={figure.value}
                    caption={figure.caption}
                    delta={figure.delta}
                    state={figure.state}
                    icon={Icon}
                    onSelect={open}
                    ariaLabel={figure.ariaLabel}
                  >
                    {figure.showTrust && trust.total > 0 && (
                      <TrustBar
                        compact
                        segments={trust.segments}
                        total={trust.total}
                        ariaLabel={`${nf(capability.evidence.assessor_rated)} of ${nf(trust.total)} ratings were given by an assessor or a test, ${nf(capability.evidence.self_reported)} are self-ratings`}
                        className="mt-1"
                      />
                    )}
                  </KpiCard>
                )
              })}
            </section>
          )}

          <div className={DASHBOARD_GRID}>
            {/* 2 · Where things stand */}
            <RequirementsPanel health={capability} scopeCenter={data.scope?.filter_applied ? data.scope.center : null} onSetRequirements={() => go(ROLE_REQUIREMENTS)} />
            <RatingsPanel analytics={slot} />

            <CentersPanel
              health={capability}
              scope={data.scope}
              selectedCenter={filters.location_id ?? ''}
              onSelectCenter={(id) => onFilterChange('location_id', id === '' ? ALL_VALUE : id)}
              onCreateCenter={() => go(CENTERS)}
            />
            <GapsPanel health={capability} onFix={(hasCourse) => go(hasCourse ? ASSIGNMENTS : GAP_INBOX)} />

            {/* 3 · What to do, and what is due. Two columns of stacked cards, so neither leaves an empty block beside the other: to-do list and progress on the left, calendar and what is coming due on the right. */}
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
              <Panel
                id={DO_NEXT_ID}
                title="Do these next"
                description="The things that are waiting on a person."
                testId="dash-next"
                className="scroll-mt-4"
              >
                <ActionList
                  emptyText="Nothing needs your attention."
                  items={next.now.map((item) => ({ key: item.key, title: item.title, detail: item.detail, onSelect: () => go(DO_NEXT_DESTINATION[item.target]) }))}
                  more={next.later.map((item) => ({ key: item.key, title: item.title, onSelect: () => go(DO_NEXT_DESTINATION[item.target]) }))}
                />
              </Panel>
              <Panel title="Progress" description="How far each programme has got." testId="dash-progress">
                <ProgressList
                  ariaLabel="Progress"
                  rows={progressRows(data.progress).map((row) => ({
                    key: row.key,
                    label: row.label,
                    percent: row.percent,
                    detail: row.detail,
                    onSelect: () => go(PROGRESS_DESTINATION[row.key] ?? ASSESSMENTS),
                    ariaLabel: row.percent === null ? `${row.label}: no data yet. Open` : `${row.label}: ${row.percent}%, ${row.detail}. Open`,
                  }))}
                />
              </Panel>
            </div>
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
              <CalendarPanel calendar={calendar} today={now} onOpenEvent={(event) => go((CALENDAR_KINDS[event.kind] ?? { destination: ASSESSMENTS }).destination)} onLaunch={() => go(ASSESSMENTS)} />
              <DuePanel analytics={slot} />
            </div>

            <LevelsPanel analytics={slot} />
            <Panel
              title="Recent activity"
              testId="dash-activity"
              className="lg:col-span-7"
              action={{ label: 'See all activity', onSelect: () => go(AUDIT), ariaLabel: 'See all activity in the audit log' }}
            >
              <ActivityList
                ariaLabel="Recent activity"
                emptyText="No recent activity."
                rows={data.recent_activity.slice(0, 5).map((a) => ({ id: a.id, actor: a.user, action: a.action, time: a.time }))}
              />
            </Panel>
          </div>

          <GlanceStrip
            ariaLabel="Library at a glance"
            items={glance(data.summary).map((g) => ({
              key: g.key,
              value: g.value,
              label: g.label,
              onSelect: () => go(GLANCE_DESTINATION[g.key] ?? ASSESSMENTS),
            }))}
          />
        </div>
      ) : null}
    </DashboardPage>
  )
}

/* ------------------------------------------------------------------ *
 * The cards that need more than one line of composition
 * ------------------------------------------------------------------ */

/** What a chart card is doing, from what the chart feed is doing. A section the server could not measure fails on its own (the other charts are unaffected). */
function chartState(
  analytics: DashboardAnalyticsProps,
  section: unknown,
  total: number,
  emptyText: string,
): Pick<PanelProps, 'state' | 'emptyText' | 'errorText' | 'onRetry'> {
  if (analytics.status === 'loading' && !analytics.data) return { state: 'loading' }
  if (analytics.status === 'unavailable') return { state: 'empty', emptyText: 'The charts are not available on this server yet.' }
  if (analytics.status === 'error' || section === null || section === undefined) {
    return { state: 'error', errorText: 'This chart could not be loaded right now. The rest of the page is unaffected.', onRetry: analytics.onRetry }
  }
  return total > 0 ? { state: 'ready' } : { state: 'empty', emptyText }
}

function RequirementsPanel({ health, scopeCenter, onSetRequirements }: { health: CapabilityHealth | null; scopeCenter: string | null; onSetRequirements: () => void }) {
  const common = { title: 'Role requirements', testId: 'dash-requirements', className: 'lg:col-span-5' }
  if (health === null) return <Panel {...common} state="empty" emptyText="Requirements could not be measured right now." />

  const r = health.requirements
  if (r.total === 0 || health.people.in_scope === 0) {
    return (
      <Panel
        {...common}
        state="empty"
        emptyText="No role requirements are set yet, so nobody can be measured."
        emptyAction={{ label: 'Set role requirements', onSelect: onSetRequirements }}
      />
    )
  }

  return (
    <Panel
      {...common}
      description={`Where each of the ${nf(r.total)} requirements stands, for ${nf(health.people.in_scope)} ${health.people.in_scope === 1 ? 'person' : 'people'} in view${scopeCenter ? ` in ${scopeCenter}` : ''}.`}
    >
      <DonutChart
        slices={requirementSlices(health)}
        centerValue={`${wholePercent(r.met, r.total)}%`}
        centerLabel="met"
        ariaLabel={`Role requirements by status: ${nf(r.met)} met, ${nf(r.gap)} below the level needed, ${nf(r.unmeasured)} not rated yet${r.no_target > 0 ? `, ${nf(r.no_target)} with no level set` : ''}`}
        categoryHeader="Status"
        notes={requirementNotes(health)}
      />
    </Panel>
  )
}

function RatingsPanel({ analytics }: { analytics: DashboardAnalyticsProps }) {
  const rows = analytics.data?.ratings_by_month ?? null
  const chart = rows ? ratingsChart(rows) : null
  const state = chartState(analytics, rows, chart?.total ?? 0, 'No ratings were given in the last six months.')

  return (
    <Panel title="Ratings over time" description="Ratings given each month, by who gave them." testId="dash-ratings" className="lg:col-span-7" {...state}>
      {chart && (
        <ColumnChart
          data={chart.data}
          series={RATINGS_SERIES}
          ariaLabel="Ratings given each month over the last six months, split into checked by someone else and self-rated"
          categoryHeader="Month"
        />
      )}
    </Panel>
  )
}

function LevelsPanel({ analytics }: { analytics: DashboardAnalyticsProps }) {
  const rows = analytics.data?.levels ?? null
  const chart = rows ? levelsChart(rows) : null
  const state = chartState(analytics, rows, chart?.total ?? 0, 'Nothing has been rated yet.')

  return (
    <Panel title="How people are rated" description="Every rating on record, by level." testId="dash-levels" className="lg:col-span-5" {...state}>
      {chart && (
        <ColumnChart
          data={chart.data}
          series={LEVELS_SERIES}
          stacked={false}
          ariaLabel="Number of ratings at each level, 1 to 5"
          categoryHeader="Level"
        />
      )}
    </Panel>
  )
}

function DuePanel({ analytics }: { analytics: DashboardAnalyticsProps }) {
  const rows = analytics.data?.due_by_month ?? null
  const chart = rows ? dueChart(rows) : null
  const state = chartState(analytics, rows, chart?.total ?? 0, 'Nothing falls due in the next six months.')

  return (
    <Panel title="Coming due" description="What falls due in each of the next six months." testId="dash-due" {...state}>
      {chart && (
        <ColumnChart
          data={chart.data}
          series={DUE_SERIES}
          ariaLabel="Assessments, credentials, development plans and learning due in each of the next six months"
          categoryHeader="Month"
        />
      )}
    </Panel>
  )
}

function GapsPanel({ health, onFix }: { health: CommandCenterData['capability']; onFix: (hasCourse: boolean) => void }) {
  if (health === null) {
    return <Panel title="Where the gaps are" state="empty" emptyText="Gaps could not be measured right now." testId="dash-gaps" className="lg:col-span-6" />
  }

  const rows = gapRows(health.top_gaps)
  const empty = rows.length === 0

  return (
    <Panel
      title="Where the gaps are"
      description={gapsNote(health) ?? 'The competencies the most people are below the level their role needs.'}
      state={empty ? 'empty' : 'ready'}
      emptyText={health.people.measured === 0 ? 'Nobody has been measured yet, so there are no gaps to show.' : 'Nobody who has been measured is below their required level.'}
      testId="dash-gaps"
      className="lg:col-span-6"
    >
      <HorizontalBars
        ariaLabel="Where the gaps are"
        rows={rows.map((r) => ({
          key: r.key, label: r.label, value: r.value, valueLabel: r.valueLabel, detail: r.detail, ariaLabel: r.ariaLabel, onSelect: () => onFix(r.hasCourse),
        }))}
      />
    </Panel>
  )
}

function CentersPanel({
  health, scope, selectedCenter, onSelectCenter, onCreateCenter,
}: {
  health: CommandCenterData['capability']
  scope: CommandCenterData['scope']
  selectedCenter: string
  onSelectCenter: (id: string) => void
  onCreateCenter: () => void
}) {
  const rows = health ? centerRows(health.by_center) : []

  if (!health || rows.length === 0) {
    // The feature may not be installed on this database yet (centers_ready false): then there is nothing to create, and the card says so instead of offering a dead button.
    const installed = scope?.centers_ready !== false
    return (
      <Panel
        title="By center"
        state="empty"
        emptyText={installed
          ? 'No Centers are set up for this organisation yet, so people cannot be split by place.'
          : 'Centers are not available on this system yet, so people cannot be split by place.'}
        emptyAction={installed ? { label: 'Create a Center', onSelect: onCreateCenter } : undefined}
        testId="dash-by-center"
        className="lg:col-span-6"
      />
    )
  }

  const without = health.diagnostics.people_without_center
  return (
    <Panel title="By center" description="Assessed people who meet every requirement. Pick one to filter the page." testId="dash-by-center" className="lg:col-span-6">
      <HorizontalBars
        ariaLabel="By center"
        max={100}
        ticks={[0, 50, 100]}
        formatTick={(p) => `${p}%`}
        rows={rows.map((r) => ({
          key: r.key,
          label: r.label,
          value: r.value,
          valueLabel: r.valueLabel,
          detail: r.detail,
          selected: r.centerId === null ? undefined : r.centerId === selectedCenter,
          onSelect: r.centerId === null ? undefined : () => onSelectCenter(r.centerId === selectedCenter ? '' : (r.centerId as string)),
          ariaLabel: r.centerId === null ? undefined : `${r.label}: ${r.valueLabel}. ${r.centerId === selectedCenter ? 'Show all centers' : `Show only ${r.label}`}`,
        }))}
      />
      {without !== null && without > 0 && (
        <p className="text-xs text-muted-foreground">{nf(without)} {without === 1 ? 'person has' : 'people have'} no center.</p>
      )}
    </Panel>
  )
}

function CalendarPanel({
  calendar, today, onOpenEvent, onLaunch,
}: {
  calendar: DashboardCalendarProps | undefined
  today: Date
  onOpenEvent: (event: CalendarEvent) => void
  onLaunch: () => void
}) {
  const common = { title: 'Calendar', description: 'Assessments, credentials, plans and learning that fall due.', testId: 'dash-calendar' }

  if (!calendar || calendar.status === 'unavailable') {
    return <Panel {...common} state="empty" emptyText="The calendar is not available on this server yet." />
  }
  if (calendar.status === 'loading' && calendar.events.length === 0) return <Panel {...common} state="loading" />
  if (calendar.status === 'error') return <Panel {...common} state="error" errorText="The calendar could not be loaded." onRetry={calendar.onRetry} />

  return (
    <Panel {...common}>
      <MiniCalendar
        events={calendar.events}
        month={calendar.month}
        onMonthChange={calendar.onMonthChange}
        selected={calendar.selected}
        onSelect={calendar.onSelect}
        today={today}
        kinds={CALENDAR_KINDS}
        onOpenEvent={onOpenEvent}
        emptyAction={{ label: 'Launch an assessment', onSelect: onLaunch }}
      />
    </Panel>
  )
}

/* ---- loading skeleton ---- */

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading the dashboard">
      <div className={KPI_GRID}>
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <div className={DASHBOARD_GRID}>
        <Skeleton className="h-64 rounded-xl lg:col-span-5" />
        <Skeleton className="h-64 rounded-xl lg:col-span-7" />
      </div>
    </div>
  )
}
