'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import {
  UserPlus,
  MoreHorizontal,
  ChevronRight,
  Clock,
  Calendar,
  Filter,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { DatePicker } from '@/components/ui/date-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/hooks/use-auth'
import { useCenterOptions } from '@/hooks/use-center-options'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { isTalentEmployeeMode } from '@/lib/talent/employee-mode'
import { centerSelectOptions } from '@/lib/talent/center-options'
import { centerNote, type DashboardTarget } from '@/lib/talent/dashboard-cards'
import { isHrAdmin } from '@/types/role'
import {
  TALENT_MOBILITY_ACCESS_LINK,
  TALENT_OFFBOARDING_ACCESS_LINK,
  TALENT_ONBOARDING_ACCESS_LINK,
  TALENT_PERFORMANCE_ACCESS_LINK,
  TALENT_RECRUITMENT_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import { useTalentDashboard, toDateParam } from '@/hooks/use-talent-dashboard'
import { isAccessDeniedMessage } from '@/services/talent/recruitment'
import type { TalentPipelineStage } from '@/types/talent-dashboard'
import { cn } from '@/lib/utils'
import { MyTalent } from './my-talent'
import { TalentDashboardCards } from './talent-dashboard-cards'

/* ── formatting ───────────────────────────────────────────────────────────── */

const numberFormat = new Intl.NumberFormat('en-IN')

/** Counts are always real; a null only ever reaches the "no data" branches. */
function formatCount(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : numberFormat.format(value)
}

function formatPeriod(start: string | null, end: string | null) {
  if (!start && !end) return null

  const format = (value: string | null) => {
    if (!value) return '—'
    const date = new Date(value)
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
  }

  return `${format(start)} - ${format(end)}`
}

/* ── donut ────────────────────────────────────────────────────────────────── */

const DonutChart = ({
  percentage,
  colorClass,
  label,
}: {
  percentage: number
  colorClass: string
  label: string
}) => {
  const radius = 45
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (Math.max(0, Math.min(100, percentage)) / 100) * circumference

  return (
    <div className="relative flex items-center justify-center size-32 shrink-0">
      <svg className="size-full transform -rotate-90" role="img" aria-label={`${percentage}% ${label}`}>
        <circle cx="64" cy="64" r={radius} stroke="currentColor" strokeWidth="16" fill="transparent" className="text-muted" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          stroke="currentColor"
          strokeWidth="16"
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className={cn('transition-all duration-1000 ease-in-out', colorClass)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-bold text-foreground">{percentage}%</span>
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
    </div>
  )
}

/** One legend row under a donut, with its share of the total. */
function LegendRow({ swatch, label, value, total }: { swatch: string; label: string; value: number; total: number }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <div className={cn('size-2.5 rounded-sm', swatch)} />
        <span className="text-xs font-bold text-muted-foreground">{label}</span>
      </div>
      <span className="text-xs font-bold text-foreground">{pct}% ({numberFormat.format(value)})</span>
    </div>
  )
}

/* ── KPI card ─────────────────────────────────────────────────────────────── */

interface KpiCardProps {
  title: string
  value: number
  footer: string
  footerTone: string
  onClick: () => void
}

function KpiCard({ title, value, footer, footerTone, onClick }: KpiCardProps) {
  return (
    <Card className="shadow-sm">
      <CardContent className="p-0">
        <button
          type="button"
          onClick={onClick}
          className="flex w-full flex-col p-5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl cursor-pointer"
        >
          <span className="mb-3 text-sm font-medium text-muted-foreground">{title}</span>
          <div className="text-3xl font-bold text-foreground mb-3">{formatCount(value)}</div>
          <div className={cn('flex items-center justify-between text-xs font-bold', footerTone)}>
            <span>{footer}</span>
            <ChevronRight className="size-3 text-muted-foreground" />
          </div>
        </button>
      </CardContent>
    </Card>
  )
}

/* ── skeleton ─────────────────────────────────────────────────────────────── */

function DashboardSkeleton() {
  return (
    <div className="flex flex-col w-full pb-12" aria-busy="true" aria-label="Loading talent dashboard">
      <Skeleton className="h-9 w-64 mb-2" />
      <Skeleton className="h-4 w-96 mb-6" />
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[132px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[280px]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[340px]" />
        ))}
      </div>
    </div>
  )
}

/* ── page ─────────────────────────────────────────────────────────────────── */

/**
 * The screen each dashboard target opens.
 *
 * ── WHY THIS REPLACED moduleHref() ──────────────────────────────────────────
 *
 * It used to build the path by hand:
 *
 *     `/module/talent-management/${menuId}/${menuId}`
 *
 * which doubles the last segment. No access_link in tblmenumaster_g2g looks like
 * that, so parseRoutePath returned null, the shell fell back to the screen it
 * already had, and EVERY control on this page did nothing - 8 quick actions, 6
 * KPI cards, 4 "view all" links and every My Action Items row. The URL changed
 * and the screen did not, which is the hardest kind of broken to report.
 *
 * Two of the keys were wrong on top of that: `performance` and
 * `mobility-succession` are not the slugs the database serves.
 *
 * The keys below are the vocabulary this file and types/talent-dashboard.ts
 * already speak, so all nineteen call sites are unchanged; only the resolution
 * moved. Resolving through resolveAccessLink() also means a user whose profile
 * cannot see the target degrades gracefully instead of landing on a blank shell.
 */
const TARGET: Record<string, string> = {
  recruitment: TALENT_RECRUITMENT_ACCESS_LINK,
  onboarding: TALENT_ONBOARDING_ACCESS_LINK,
  performance: TALENT_PERFORMANCE_ACCESS_LINK,
  'mobility-succession': TALENT_MOBILITY_ACCESS_LINK,
  offboarding: TALENT_OFFBOARDING_ACCESS_LINK,
}

/*
 * Which tab an action row opens, the sentence of each row, the quick links and who sees which: lib/talent/dashboard-cards.ts. The three cards at the foot of the page:
 * ./talent-dashboard-cards.tsx.
 */

/**
 * The Talent Dashboard screen. An ordinary employee gets "My Talent" (their own onboarding, exit, reviews and goals); everybody who runs hiring, onboarding and
 * exits keeps the management dashboard below, unchanged. The gate calls only useAuth(), so no hook of either screen is ever called conditionally.
 */
export function TalentDashboard() {
  const { user } = useAuth()
  return isTalentEmployeeMode(user?.role) ? <MyTalent /> : <TalentManagementDashboard />
}

export function TalentManagementDashboard() {
  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink } = useSidebarNavigation()
  // The organisation's centers, for the Center filter. Only this (management) screen asks: an employee's own screen, My Talent, never does.
  const centerChoices = useCenterOptions()
  const {
    data,
    meta,
    options,
    filters,
    setFilter,
    setRange,
    resetFilters,
    rangeLabel,
    loading,
    fetching,
    stale,
    optionsLoading,
    error,
    unauthenticated,
    refresh,
  } = useTalentDashboard()

  /**
   * `query` carries the deep link the target screen is already built to read -
   * recruitment-center.tsx consumes ?tab= and ?action= on mount. It never
   * arrived before, because the path it was appended to resolved to nothing.
   */
  const go = React.useCallback(
    (key: string, query?: string) => {
      const link = TARGET[key]
      if (!link) return
      const path = resolveAccessLink(link)
      router.push(query ? `${path}?${query}` : path)
    },
    [router, resolveAccessLink],
  )

  const departmentOptions = React.useMemo(
    () => [
      { label: 'All', value: 'all' },
      ...(options?.departments ?? []).map((department) => ({
        label: department.department,
        value: String(department.id),
      })),
    ],
    [options],
  )

  // The Center filter: the organisation's own centers (value = the center id, sent as `location_id`). The free-text Location of job postings is gone: a posting's typed place is not a center.
  const centerOptions = React.useMemo(
    () => [
      { label: centerChoices.available ? 'All' : 'None set up', value: 'all' },
      ...centerSelectOptions(centerChoices.centers, 'id'),
    ],
    [centerChoices.available, centerChoices.centers],
  )

  /** A screen the person may open: it is in their menu (a link the menu does not hold resolves to the dashboard, which is a dead end). */
  const canOpen = React.useCallback(
    (target: DashboardTarget) => {
      const link = TARGET[target]
      return Boolean(link) && resolveAccessLink(link) !== '/dashboard'
    },
    [resolveAccessLink],
  )

  if (unauthenticated) {
    return (
      <ErrorState
        title="Session unavailable"
        description="Your session has expired. Sign in again to load the talent dashboard."
      />
    )
  }

  if (loading) {
    return <DashboardSkeleton />
  }

  /*
   * A REFUSAL (403) IS NOT SOMETHING TO RETRY. The server said no; pressing Retry only
   * repeats it. Say what is missing and who can grant it, and offer no button. A network
   * error or a 500 keeps Retry. (The hook exposes only the message text, so the refusal
   * is recognised from it.)
   */
  if (isAccessDeniedMessage(error)) {
    return (
      <ErrorState
        title="The Talent Dashboard is not available to you"
        description="You do not have access to the Talent Dashboard. Ask an administrator for the Talent Management permission."
      />
    )
  }

  if (error || !data) {
    return (
      <ErrorState
        title="Could not load the talent dashboard"
        description={error ?? 'The dashboard returned no data.'}
        retry={() => void refresh()}
      />
    )
  }

  const { kpis, pipeline, performance_cycle: cycle, onboarding_progress: onboarding, action_items: actionItems, activity } = data

  const pipelineTotal = pipeline.stages.reduce((sum, stage) => sum + stage.value, 0)
  const cyclePeriod = formatPeriod(cycle.period_start, cycle.period_end)

  // The center the answer was built for (null: the whole organisation, which is also what an id that is not one of the organisation's centers gets).
  const center = meta.center ?? null
  const note = centerNote(center)

  const trendLabel =
    kpis.candidate_trend_pct === null
      ? 'No prior period to compare'
      : `${kpis.candidate_trend_pct >= 0 ? '▲' : '▼'} ${Math.abs(kpis.candidate_trend_pct)}% vs previous period`

  const trendTone =
    kpis.candidate_trend_pct === null
      ? 'text-muted-foreground'
      : kpis.candidate_trend_pct >= 0
        ? 'text-success'
        : 'text-destructive'

  /** Funnel bar widths, proportional to real stage values. */
  const stageWidth = (stage: TalentPipelineStage) =>
    pipelineTotal > 0 ? `${(stage.value / pipelineTotal) * 100}%` : '0%'

  return (
    <div className="flex flex-col w-full bg-background pb-12" aria-busy={stale}>
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            Talent Dashboard
            {fetching && <RefreshCw className="size-4 animate-spin text-muted-foreground" aria-label="Refreshing" />}
          </h1>
          <p className="text-sm text-muted-foreground mt-1 font-medium">
            Hiring, onboarding, performance, mobility and exits in one place.
          </p>
          {note && (
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground" data-testid="talent-center-note">
              {note}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* There used to be a Business Unit select here, permanently disabled on "Not configured": no business unit master exists in this schema, so it could never do anything. It returns when there is one to filter by. */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Department</span>
            <Select
              options={departmentOptions}
              value={filters.departmentId}
              onChange={(value) => setFilter('departmentId', value)}
              disabled={optionsLoading}
              aria-label="Filter by department"
              className="w-32 h-9"
            />
          </div>
          <div className="flex flex-col gap-1.5" title={!centerChoices.available && !centerChoices.loading ? (centerChoices.reason ?? undefined) : undefined}>
            <span className="text-xs font-medium text-muted-foreground">Center</span>
            <Select
              options={centerOptions}
              value={filters.centerId}
              onChange={(value) => setFilter('centerId', value)}
              disabled={!centerChoices.available}
              aria-label="Filter by center"
              className="w-32 h-9"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="invisible text-xs font-medium" aria-hidden="true">Date</span>
            <div className="flex items-center">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className="h-9 font-medium shadow-sm bg-card justify-between w-[200px]">
                    {rangeLabel} <Calendar className="size-4 text-muted-foreground ml-2" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-4" align="end">
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium text-muted-foreground">From</span>
                      <DatePicker
                        value={filters.from}
                        onChange={(date) => {
                          // A range cannot run backwards: moving From past To carries To along with it.
                          if (date instanceof Date) {
                            const from = toDateParam(date)
                            setRange(from, from > filters.to ? from : filters.to)
                          }
                        }}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium text-muted-foreground">To</span>
                      <DatePicker
                        value={filters.to}
                        onChange={(date) => {
                          // ...and moving To before From carries From along with it.
                          if (date instanceof Date) {
                            const to = toDateParam(date)
                            setRange(to < filters.from ? to : filters.from, to)
                          }
                        }}
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="h-9 w-9 ml-2 shrink-0" aria-label="Dashboard actions">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => void refresh()}>
                    <RefreshCw className="size-4" /> Refresh data
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={resetFilters}>
                    <RotateCcw className="size-4" /> Reset filters
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>

      {/* Top KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
        <KpiCard
          title="Open positions"
          value={kpis.open_positions}
          footer={`${formatCount(kpis.critical_positions)} Critical`}
          footerTone="text-destructive"
          onClick={() => go('recruitment', 'tab=job-openings')}
        />
        <KpiCard
          title="Candidate pipeline"
          value={kpis.candidates}
          footer={trendLabel}
          footerTone={trendTone}
          onClick={() => go('recruitment', 'tab=candidates')}
        />
        <KpiCard
          title="Onboarding"
          value={kpis.onboarding}
          footer={`${formatCount(kpis.preboarding)} Preboarding`}
          footerTone="text-primary"
          onClick={() => go('onboarding')}
        />
        <KpiCard
          title="Performance"
          value={kpis.performance}
          footer={`${formatCount(kpis.pending_reviews)} Pending Reviews`}
          footerTone="text-warning"
          onClick={() => go('performance')}
        />
        <KpiCard
          title="Mobility"
          value={kpis.mobility}
          footer={`${formatCount(kpis.mobility_applications)} Applications`}
          footerTone="text-primary"
          onClick={() => go('mobility-succession')}
        />
        <KpiCard
          title="Offboarding"
          value={kpis.offboarding}
          footer={`${formatCount(kpis.clearances_pending)} Clearances Pending`}
          footerTone="text-destructive"
          onClick={() => go('offboarding')}
        />
      </div>

      {/* Middle Dashboard Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Hiring Pipeline */}
        <Card className="shadow-sm col-span-1 flex flex-col">
          <CardHeader className="pb-2 pt-5 px-5 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Filter className="size-4 text-muted-foreground" />
              <CardTitle className="text-sm font-bold text-foreground">Hiring Pipeline Overview</CardTitle>
            </div>
            <button
              type="button"
              onClick={() => go('recruitment', 'tab=requisitions')}
              className="text-xs font-bold text-primary cursor-pointer hover:underline"
            >
              View Details
            </button>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col">
            <div className="flex-1">
              <div className="flex items-end justify-between px-2 mb-3">
                {pipeline.stages.map((stage) => (
                  <div key={stage.key} className="flex flex-col items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">{stage.label}</span>
                    <span className="text-xl font-bold text-foreground">{numberFormat.format(stage.value)}</span>
                  </div>
                ))}
              </div>
              {/* Funnel bar - widths are the real stage shares, not fixed. */}
              <div className="h-2 w-full bg-muted rounded-full overflow-hidden flex mb-8 mt-4">
                {pipeline.stages.map((stage, index) => (
                  <div
                    key={stage.key}
                    className={cn('h-full', ['bg-primary/20', 'bg-primary/40', 'bg-primary/60', 'bg-primary/80', 'bg-primary'][index])}
                    style={{ width: stageWidth(stage) }}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border/40 pt-4 mt-auto">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-muted-foreground">Average time to hire</span>
                <span className="text-sm font-bold text-foreground mt-1">
                  {pipeline.avg_time_to_hire_days === null ? 'No hires yet' : `${pipeline.avg_time_to_hire_days} Days`}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-xs font-medium text-muted-foreground">Offer acceptance rate</span>
                <span className={cn('text-sm font-bold mt-1', pipeline.offer_acceptance_rate === null ? 'text-muted-foreground' : 'text-success')}>
                  {pipeline.offer_acceptance_rate === null ? 'No offers extended' : `${pipeline.offer_acceptance_rate}%`}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Performance Cycle Progress */}
        <Card className="shadow-sm col-span-1 flex flex-col">
          <CardHeader className="pb-2 pt-5 px-5 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-muted-foreground" />
              <CardTitle className="text-sm font-bold text-foreground">Performance Cycle Progress</CardTitle>
            </div>
            <button
              type="button"
              onClick={() => go('performance')}
              className="text-xs font-bold text-primary cursor-pointer hover:underline"
            >
              View Details
            </button>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col justify-between">
            {cycle.total === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                <Clock className="size-6 text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">No reviews in this cycle yet</p>
                <p className="text-xs text-muted-foreground">
                  {cycle.cycle_name ? `${cycle.cycle_name} has no employee reviews.` : 'No review cycle has been created.'}
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-8 flex-1">
                <DonutChart percentage={cycle.completed_pct} colorClass="text-slate-700" label="Completed" />
                <div className="flex flex-col gap-3">
                  <LegendRow swatch="bg-slate-700" label="Completed" value={cycle.completed} total={cycle.total} />
                  <LegendRow swatch="bg-muted-foreground/40" label="In Progress" value={cycle.in_progress} total={cycle.total} />
                  <LegendRow swatch="bg-muted/60" label="Not Started" value={cycle.not_started} total={cycle.total} />
                </div>
              </div>
            )}
            <div className="flex flex-col items-center justify-center border-t border-border/40 pt-4 mt-6">
              <span className="text-xs font-bold text-foreground">
                {cycle.cycle_name ? `Cycle: ${cycle.cycle_name}` : 'No active cycle'}
              </span>
              {cyclePeriod && <span className="text-xs text-muted-foreground mt-0.5">{cyclePeriod}</span>}
            </div>
          </CardContent>
        </Card>

        {/* Onboarding Progress */}
        <Card className="shadow-sm col-span-1 flex flex-col">
          <CardHeader className="pb-2 pt-5 px-5 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <UserPlus className="size-4 text-muted-foreground" />
              <CardTitle className="text-sm font-bold text-foreground">Onboarding Progress</CardTitle>
            </div>
            <button
              type="button"
              onClick={() => go('onboarding')}
              className="text-xs font-bold text-primary cursor-pointer hover:underline"
            >
              View Details
            </button>
          </CardHeader>
          <CardContent className="p-5 pt-4 flex-1 flex flex-col justify-between">
            {onboarding.total === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                <UserPlus className="size-6 text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">No onboarding journeys yet</p>
                <p className="text-xs text-muted-foreground">New hires will appear here once a journey is created.</p>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-8 flex-1">
                <DonutChart percentage={onboarding.completed_pct} colorClass="text-slate-600" label="Completed" />
                <div className="flex flex-col gap-3">
                  <LegendRow swatch="bg-slate-600" label="Completed" value={onboarding.completed} total={onboarding.total} />
                  <LegendRow swatch="bg-muted-foreground/40" label="In Progress" value={onboarding.in_progress} total={onboarding.total} />
                  <LegendRow swatch="bg-muted/60" label="Not Started" value={onboarding.not_started} total={onboarding.total} />
                </div>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border/40 pt-4 mt-6">
              <span className="text-xs font-medium text-muted-foreground">
                Average onboarding completion time
              </span>
              <span className={cn('text-sm font-bold mt-1', onboarding.avg_completion_days === null ? 'text-muted-foreground' : 'text-success')}>
                {onboarding.avg_completion_days === null ? 'No data' : `${onboarding.avg_completion_days} Days`}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Dashboard Row: My action items, Recent activity, Quick links (talent-dashboard-cards.tsx) */}
      <div className={cn(stale && 'opacity-60 transition-opacity')}>
        <TalentDashboardCards
          actionItems={actionItems}
          activity={activity}
          errors={data.section_errors}
          centerName={center?.name ?? null}
          canOpen={canOpen}
          isHrAdmin={isHrAdmin(user?.role)}
          onOpen={(target, query) => go(target, query)}
          onRefresh={() => void refresh()}
        />
      </div>
    </div>
  )
}
