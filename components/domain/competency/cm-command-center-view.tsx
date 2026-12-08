'use client'

import React from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ALL_VALUE, ActionList, ActivityList, DASHBOARD_GRID, DashboardFilters, DashboardPage, GlanceStrip, HeroMetric, MiniCalendar, Panel,
  ProgressList, RankedBars, SegmentedControl, TrustBar, type CalendarEvent, type FilterField,
} from '@/components/shared/dashboard'
import { VIEW_OPTIONS, emptyViewCopy, shownView, showViewToggle, teamSentence } from '@/lib/competency/team-scope'
import {
  centerRows, doNext, gapRows, gapsNote, glance, headline, progressRows, readyFigure, trustSegments,
} from '@/lib/competency/dashboard-figures'
import type {
  CommandCenterCalendarEvent, CommandCenterData, CompetencyFilterOptions, CompetencyFilters, DashboardView,
} from '@/services/competency'
import {
  ASSESSMENTS, ASSIGNMENTS, AUDIT, CALENDAR_KINDS, CENTERS, DO_NEXT_DESTINATION, GAP_INBOX, GLANCE_DESTINATION,
  PROGRESS_DESTINATION, quickActionsFor, type Destination,
} from './cm-dashboard-targets'

const nf = (n: number) => n.toLocaleString()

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
  /** Today, for the calendar. The real date unless a test fixes it. */
  today?: Date
}

/**
 * Everything the Dashboard shows, with no data fetching or routing of its own - so it can be rendered and clicked in a test.
 *
 * The page answers three questions in the order a person asks them, and nothing is hidden behind a closed section:
 *
 *   1  Are we ready, and can I trust it?   the readiness figure and its trust bar
 *   2  What do I do now?                    up to three numbered actions, the rest listed quietly beneath
 *   3  Where are the gaps, and what is due?  the biggest gaps, the calendar, the centres, progress and recent activity
 *
 * The definitions (how many competencies, frameworks, roles ...) are one quiet line at the foot of the page. Each card fails on its own: a calendar that cannot load does not
 * blank the figures, and the figures failing does not blank the calendar.
 */
export function CommandCenterView({
  filters, onFilterChange, onReset, loading, error, onRetry, data, filterOptions, notice, onDismissNotice, onOpen,
  canRateOthers = true, view = 'organisation', onViewChange, calendar, today,
}: CommandCenterViewProps) {
  const go = (to: Destination) => onOpen(to.link, to.query, to.name)
  const quickActions = quickActionsFor(canRateOthers)
  const now = React.useMemo(() => today ?? new Date(), [today])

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
          <div className={DASHBOARD_GRID}>
            {/* 1 · Are we ready, and can I trust it? */}
            {capability === null ? (
              <Panel
                title="Are we ready?"
                state="error"
                errorText="Capability health could not be measured right now. The rest of the page is unaffected."
                onRetry={onRetry}
                testId="dash-ready"
                className="lg:col-span-7"
              />
            ) : capability.people.in_scope === 0 ? (
              <Panel
                title="Are we ready?"
                state="empty"
                emptyText={`${emptyViewCopy(data.scope).title}. ${emptyViewCopy(data.scope).description}`}
                testId="dash-ready"
                className="lg:col-span-7"
              />
            ) : (
              <ReadyPanel health={capability} scopeCenter={data.scope?.filter_applied ? data.scope.center : null} />
            )}

            {/* 2 · What do I do now? */}
            <Panel title="Do these next" description="The things that are waiting on a person." testId="dash-next" className="lg:col-span-5">
              <ActionList
                emptyText="Nothing needs your attention."
                items={next.now.map((item) => ({ key: item.key, title: item.title, detail: item.detail, onSelect: () => go(DO_NEXT_DESTINATION[item.target]) }))}
                more={next.later.map((item) => ({ key: item.key, title: item.title, onSelect: () => go(DO_NEXT_DESTINATION[item.target]) }))}
              />
            </Panel>

            {/* 3 · Where are the gaps, and what is due? The calendar is tall, so it spans the gaps and the centres beside it. */}
            <GapsPanel health={capability} onFix={(hasCourse) => go(hasCourse ? ASSIGNMENTS : GAP_INBOX)} />
            <CalendarPanel calendar={calendar} today={now} onOpenEvent={(event) => go((CALENDAR_KINDS[event.kind] ?? { destination: ASSESSMENTS }).destination)} onLaunch={() => go(ASSESSMENTS)} />

            <CentersPanel
              health={capability}
              scope={data.scope}
              selectedCenter={filters.location_id ?? ''}
              onSelectCenter={(id) => onFilterChange('location_id', id === '' ? ALL_VALUE : id)}
              onCreateCenter={() => go(CENTERS)}
            />
            <Panel title="Progress" description="How far each programme has got." testId="dash-progress" className="lg:col-span-5">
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

function ReadyPanel({ health, scopeCenter }: { health: NonNullable<CommandCenterData['capability']>; scopeCenter: string | null }) {
  const ready = readyFigure(health)
  const trust = trustSegments(health)

  return (
    <Panel
      title="Are we ready?"
      description={`${nf(health.people.in_scope)} ${health.people.in_scope === 1 ? 'person' : 'people'} in view${scopeCenter ? ` · ${scopeCenter}` : ''}`}
      testId="dash-ready"
      className="lg:col-span-7"
    >
      <HeroMetric value={ready.value} label={ready.label} notes={ready.lines}>
        {trust.total > 0 ? (
          <TrustBar
            segments={trust.segments}
            total={trust.total}
            ariaLabel={`${nf(health.evidence.assessor_rated)} of ${nf(trust.total)} ratings were given by an assessor or a test, ${nf(health.evidence.self_reported)} are self-ratings`}
          />
        ) : null}
      </HeroMetric>
    </Panel>
  )
}

function GapsPanel({ health, onFix }: { health: CommandCenterData['capability']; onFix: (hasCourse: boolean) => void }) {
  if (health === null) {
    return <Panel title="Where the gaps are" state="empty" emptyText="Gaps could not be measured right now." testId="dash-gaps" className="lg:col-span-7" />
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
      className="lg:col-span-7"
    >
      <RankedBars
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
        className="lg:col-span-7"
      />
    )
  }

  const without = health.diagnostics.people_without_center
  return (
    <Panel title="By center" description="Assessed people who meet every requirement. Pick one to filter the page." testId="dash-by-center" className="lg:col-span-7">
      <RankedBars
        ariaLabel="By center"
        max={100}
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
  const common = { title: 'Calendar', description: 'Assessments, credentials, plans and learning that fall due.', testId: 'dash-calendar', className: 'lg:col-span-5 lg:row-span-2' }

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
      <div className={DASHBOARD_GRID}>
        <Skeleton className="h-64 rounded-xl lg:col-span-7" />
        <Skeleton className="h-64 rounded-xl lg:col-span-5" />
      </div>
      <div className={DASHBOARD_GRID}>
        <Skeleton className="h-72 rounded-xl lg:col-span-7" />
        <Skeleton className="h-72 rounded-xl lg:col-span-5" />
      </div>
    </div>
  )
}
