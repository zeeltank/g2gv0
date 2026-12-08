'use client'

import React from 'react'
import {
  BookOpen, Layers, Briefcase, ClipboardCheck, Award, User, Target,
  Filter, Plus, Clock, Users, ArrowRight, CalendarDays, RotateCcw, Network, Inbox, UserCheck, ChevronDown, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { EmptyState } from '@/components/ui/empty-state'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { VIEW_OPTIONS, shownView, showViewToggle, teamSentence } from '@/lib/competency/team-scope'
import {
  CAPABILITY_AUDIT_ACCESS_LINK,
  CENTERS_ACCESS_LINK,
  COMPETENCY_FRAMEWORK_ACCESS_LINK,
  COMPETENCY_LIBRARY_ACCESS_LINK,
  LMS_ASSESSMENTS_ACCESS_LINK,
  LMS_ASSIGNMENTS_ACCESS_LINK,
  LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK,
  TALENT_CERTIFICATIONS_ACCESS_LINK,
  TALENT_DEVELOPMENT_ACCESS_LINK,
  TALENT_EMPLOYEE_PROFILES_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import type {
  CommandCenterData, CommandCenterFigureScope, CompetencyFilters, CompetencyFilterOption, CompetencyFilterOptions, DashboardView,
} from '@/services/competency'
import { CmCapabilityFigures, CmCapabilityHealth } from './cm-capability-health'

/* ---- static presentation maps (icons/colours keyed by backend keys) ---- */

const SUMMARY_ICONS: Record<string, LucideIcon> = {
  competencies: BookOpen,
  frameworks: Layers,
  roles_mapped: Briefcase,
  assessments: ClipboardCheck,
  certifications: Award,
  development_plans: User,
}

const PROGRESS_COLORS: Record<string, string> = {
  role_mapping: 'text-primary',
  assessment: 'text-emerald-500',
  certification: 'text-primary',
  development: 'text-orange-500',
}

const QUEUE_ICONS: Record<string, LucideIcon> = {
  my_approvals: User,
  pending_reviews: Users,
  open_assessments: ClipboardCheck,
  expiring_certifications: Award,
  overdue_plans: Target,
  capability_gaps: Inbox,
}

/**
 * WHERE EVERYTHING GOES. Every target is a screen that exists in the menu today, reached through resolveAccessLink() so a profile that cannot see it is
 * told so instead of being dropped on an unrelated page.
 *
 * Every one of these used to push `/module/competency-management/<id>/<id>` - a module that is not in the menu - so tiles, rings, queue rows and the
 * "view all" links went nowhere.
 */
interface Destination {
  link: string
  /** Appended to the resolved path (the Framework screen reads `?tab=`). */
  query?: string
  /** Named in the "you do not have access" message. */
  name: string
}

const COMPETENCIES: Destination = { link: COMPETENCY_LIBRARY_ACCESS_LINK, name: 'Competency Library' }
const FRAMEWORKS: Destination = { link: COMPETENCY_FRAMEWORK_ACCESS_LINK, name: 'Competency Framework' }
const ROLE_REQUIREMENTS: Destination = { link: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: '?tab=requirements', name: 'Competency Framework' }
const ASSESSMENTS: Destination = { link: LMS_ASSESSMENTS_ACCESS_LINK, name: 'Assessments' }
const CERTIFICATIONS: Destination = { link: TALENT_CERTIFICATIONS_ACCESS_LINK, name: 'Certifications' }
const DEVELOPMENT: Destination = { link: TALENT_DEVELOPMENT_ACCESS_LINK, name: 'Development & Career Paths' }
const EMPLOYEE_PROFILES: Destination = { link: TALENT_EMPLOYEE_PROFILES_ACCESS_LINK, name: 'Employee Profiles' }
const GAP_INBOX: Destination = { link: LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK, name: 'Capability Gap Inbox' }
const AUDIT: Destination = { link: CAPABILITY_AUDIT_ACCESS_LINK, name: 'Audit & Activity Center' }
/** DA2: where the people below a gap that already has a course are worked (the Fix button on such a row). */
const ASSIGNMENTS: Destination = { link: LMS_ASSIGNMENTS_ACCESS_LINK, name: 'Assignments' }
/** DA2: the "Create a Center" button of the By Center card. */
const CENTERS: Destination = { link: CENTERS_ACCESS_LINK, name: 'Centers' }

/** Access link -> screen name, so a link opened from the capability-health block can still say which screen a profile has no access to. */
const DESTINATION_NAMES = new Map<string, string>(
  [COMPETENCIES, FRAMEWORKS, ASSESSMENTS, CERTIFICATIONS, DEVELOPMENT, EMPLOYEE_PROFILES, GAP_INBOX, AUDIT, ASSIGNMENTS, CENTERS].map((d) => [d.link, d.name]),
)

const SUMMARY_TARGET: Record<string, Destination> = {
  competencies: COMPETENCIES,
  frameworks: FRAMEWORKS,
  roles_mapped: ROLE_REQUIREMENTS,
  assessments: ASSESSMENTS,
  certifications: CERTIFICATIONS,
  development_plans: DEVELOPMENT,
}

const PROGRESS_TARGET: Record<string, Destination> = {
  role_mapping: ROLE_REQUIREMENTS,
  assessment: ASSESSMENTS,
  certification: CERTIFICATIONS,
  development: DEVELOPMENT,
}

const QUEUE_TARGET: Record<string, Destination> = {
  my_approvals: DEVELOPMENT,
  pending_reviews: ASSESSMENTS,
  open_assessments: ASSESSMENTS,
  expiring_certifications: CERTIFICATIONS,
  overdue_plans: DEVELOPMENT,
  capability_gaps: GAP_INBOX,
}

/**
 * SHORTCUTS, NOT A SECOND CREATION PATH.
 *
 * The old "Create New" dialog posted assessments, development plans and certificates with NO person attached, wrote a flat skill row where it said
 * "competency", and crashed outright on "Map Role Requirements" (no status list, no role or requirement rows to send). Each of those jobs has a real screen
 * that asks for what it needs; these open it.
 */
const QUICK_ACTIONS: { label: string; hint: string; icon: LucideIcon; to: Destination }[] = [
  { label: 'Add a competency', hint: 'Competency Library', icon: BookOpen, to: COMPETENCIES },
  { label: 'Set role requirements', hint: 'Competency Framework', icon: Network, to: ROLE_REQUIREMENTS },
  { label: "Rate someone's capability", hint: 'Employee Profiles', icon: UserCheck, to: EMPLOYEE_PROFILES },
  { label: 'Launch an assessment', hint: 'Assessments', icon: ClipboardCheck, to: ASSESSMENTS },
  { label: 'Create a development plan', hint: 'Development & Career Paths', icon: Target, to: DEVELOPMENT },
  { label: 'Add a certification', hint: 'Certifications', icon: Award, to: CERTIFICATIONS },
]

const nf = (n: number) => n.toLocaleString()

const ALL = 'all'

/** A tag only where it changes how to read the number: once a Center is chosen (or the team is shown), say which figures ignore it. */
function ScopeTag({ scope, centerFiltered }: { scope?: CommandCenterFigureScope; centerFiltered: boolean }) {
  if (!centerFiltered || scope !== 'institute') return null
  return <span className="text-[10px] font-semibold text-muted-foreground bg-muted/60 rounded-full px-2 py-0.5">Whole institute</span>
}

/* ------------------------------------------------------------------ *
 * Command Center
 * ------------------------------------------------------------------ */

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
  /**
   * QF7: false for anyone who may not rate other people (only HR / admin may). The "Rate someone's capability" shortcut is then left out, so an employee is not
   * offered a button that sends them to the screen where they can only rate themselves. Optional and true by default, so an older caller is unchanged.
   */
  canRateOthers?: boolean
  /** DA4: whose figures were asked for (the container's choice). Optional, and the whole organisation by default, so an older caller is unchanged. */
  view?: DashboardView
  /** DA4: called when the person picks the other view. When it is absent no switch is drawn at all. */
  onViewChange?: (view: DashboardView) => void
}

/**
 * Everything the dashboard shows, with no data fetching or routing of its own - so it can be rendered and clicked in a test.
 *
 * DA2 (the owner's chosen mock-up A): the page opens on the three questions and the biggest gaps (CmCapabilityHealth). Everything the Dashboard showed before - the summary tiles, the
 * progress rings, the work queues, recent activity, the shortcuts and the assessment calendar - is still here, in the same order, one click down under a quiet heading. It opens by itself
 * when the capability block could not be measured, because then it is the whole page.
 */
export function CommandCenterView({
  filters, onFilterChange, onReset, loading, error, onRetry, data, filterOptions, notice, onDismissNotice, onOpen, canRateOthers = true, view = 'organisation', onViewChange,
}: CommandCenterViewProps) {
  const quickActions = QUICK_ACTIONS.filter((qa) => canRateOthers || qa.to !== EMPLOYEE_PROFILES)
  const setFilter = (key: keyof CompetencyFilters) => (value: string) => onFilterChange(key, value)

  // null = nobody has clicked the heading: closed, unless the capability block failed (then the rest IS the page)
  const [detailsChoice, setDetailsChoice] = React.useState<boolean | null>(null)
  const detailsOpen = detailsChoice ?? (data !== null && data.capability === null)

  const hasActiveFilters = Object.keys(filters).length > 0
  const resetFilters = onReset
  const retry = onRetry
  const go = (to: Destination) => onOpen(to.link, to.query, to.name)

  const centers = filterOptions?.centers ?? []
  const centersAvailable = filterOptions?.centers_available ?? centers.length > 0
  // The figures that are not about people (definitions, the course-request queue) ignore BOTH narrowings, so both say "Whole institute": a Center is chosen, or the team is shown.
  const narrowed = Boolean(data?.scope?.filter_applied) || shownView(data?.scope) === 'my_reports'
  const sentence = teamSentence(data?.scope)

  const roleFilterConfig: { key: keyof CompetencyFilters; label: string; title?: string; options: CompetencyFilterOption[] }[] = [
    { key: 'business_unit', label: 'Business Unit', options: filterOptions?.business_units ?? [] },
    { key: 'department_id', label: 'Department', options: filterOptions?.departments ?? [] },
    // Free text recorded on job roles. Not a Center - the Center filter sits first and is the one that follows people.
    { key: 'location', label: 'Role location', title: 'The location written on job roles. To see a place people work, use Center.', options: filterOptions?.locations ?? [] },
    { key: 'job_family', label: 'Job Family', options: filterOptions?.job_families ?? [] },
    { key: 'jobrole', label: 'Job Role', options: filterOptions?.jobroles ?? [] },
  ]

  return (
    <div className="flex h-full flex-col gap-6 p-6 overflow-y-auto g2g-scrollbar">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Capability Intelligence</span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Dashboard</h1>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90 font-bold rounded-xl h-10 px-4 shadow-md shadow-primary/20 flex items-center gap-2">
              <Plus className="w-4 h-4 stroke-[3]" /> Create New
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Opens the screen that does it</DropdownMenuLabel>
            {quickActions.map((qa) => (
              <DropdownMenuItem key={qa.label} onSelect={() => go(qa.to)} className="gap-3">
                <qa.icon className="w-4 h-4 text-muted-foreground" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{qa.label}</span>
                  <span className="text-[11px] text-muted-foreground">{qa.hint}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Notice (e.g. no access to a target screen) */}
      {notice && (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning/5 px-4 py-2.5 text-sm font-medium text-foreground flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={onDismissNotice} className="text-xs opacity-70 hover:opacity-100">Dismiss</button>
        </div>
      )}

      {/* DA4: whose figures. Offered only to someone who has direct reports. It narrows what is shown and changes nothing about what they may open; the Center filter below composes with it. */}
      {onViewChange && showViewToggle(data?.scope) && (
        <div className="flex flex-col gap-1.5" data-testid="dash-view">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-xs font-semibold text-muted-foreground">Show figures for</span>
            <div role="group" aria-label="Show figures for" className="flex gap-1 rounded-lg bg-muted p-1">
              {VIEW_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={view === option.value}
                  onClick={() => { if (view !== option.value) onViewChange(option.value) }}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                    view === option.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          {sentence && <p data-testid="dash-view-sentence" className="text-sm text-muted-foreground">{sentence}</p>}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
        <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {/* CENTER first: it is the one that follows people. Disabled, with the reason, when this institute has none (same as the HR dashboard). */}
          <div
            className="flex min-w-0 items-center gap-2"
            title={!centersAvailable ? (filterOptions?.centers_reason ?? 'No centers are set up for this organisation yet.') : undefined}
          >
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Center</span>
            <div className="min-w-0 flex-1">
              <Select
                value={filters.location_id ?? ALL}
                options={[{ label: centersAvailable ? 'All' : 'None set up', value: ALL }, ...centers]}
                onChange={setFilter('location_id')}
                disabled={!centersAvailable}
                className="h-9 bg-background/50 rounded-lg text-xs font-medium"
                aria-label="Center"
              />
            </div>
          </div>
          {roleFilterConfig.map(({ key, label, title, options }) => (
            <div key={key} className="flex min-w-0 items-center gap-2" title={title}>
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">{label}</span>
              <div className="min-w-0 flex-1">
                <Select
                  value={filters[key] ?? ALL}
                  options={[{ label: 'All', value: ALL }, ...options]}
                  onChange={setFilter(key)}
                  className="h-9 bg-background/50 rounded-lg text-xs font-medium"
                  aria-label={label}
                />
              </div>
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="h-9 self-start rounded-lg px-4 gap-2 text-xs font-bold border-border bg-background/50 lg:self-auto"
        >
          {hasActiveFilters ? <RotateCcw className="w-3.5 h-3.5" /> : <Filter className="w-3.5 h-3.5" />}
          {hasActiveFilters ? 'Reset' : 'Filters'}
        </Button>
      </div>

      {/* Body */}
      {error ? (
        <ErrorState
          title="Couldn't load the command center"
          description={error}
          retry={retry}
          className="my-8"
        />
      ) : loading && !data ? (
        <DashboardSkeleton />
      ) : data ? (
        <>
          {/* The three questions, the biggest gaps and the By Center card: the question the module exists to answer */}
          <CmCapabilityHealth
            health={data.capability ?? null}
            scope={data.scope ?? null}
            selectedCenter={filters.location_id ?? ''}
            onSelectCenter={setFilter('location_id')}
            onOpen={(link, query) => onOpen(link, query, DESTINATION_NAMES.get(link))}
            links={{
              requirements: COMPETENCY_FRAMEWORK_ACCESS_LINK,
              assessments: LMS_ASSESSMENTS_ACCESS_LINK,
              gapInbox: LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK,
              assignments: LMS_ASSIGNMENTS_ACCESS_LINK,
              centers: CENTERS_ACCESS_LINK,
            }}
          />

          {/* Everything the Dashboard showed before the three questions, in its old order, behind a quiet heading */}
          <section aria-label="More detail" className="flex flex-col gap-4">
            <h2>
              <button
                type="button"
                aria-expanded={detailsOpen}
                aria-controls="dashboard-more-detail"
                onClick={() => setDetailsChoice(!detailsOpen)}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-dashed border-border px-4 py-3 text-left transition-colors hover:bg-muted/60"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">Figures, work queues and recent activity</span>
                  <span className="text-xs text-muted-foreground">Summary tiles, progress, shortcuts and the assessment calendar</span>
                </span>
                <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', detailsOpen && 'rotate-180')} />
              </button>
            </h2>

            {detailsOpen && (
              <div id="dashboard-more-detail" className="flex flex-col gap-6">
                {data.capability && data.capability.people.in_scope > 0 && <CmCapabilityFigures health={data.capability} />}

                {/* Summary Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  {data.summary.map((metric) => {
                    const Icon = SUMMARY_ICONS[metric.key] ?? BookOpen
                    return (
                      <div key={metric.key} className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl p-4 shadow-sm flex flex-col items-center justify-center text-center gap-2 group hover:shadow-md transition-all">
                        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-1">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="text-2xl font-bold text-foreground leading-none">{nf(metric.value)}</div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{metric.label}</div>
                        <div className="text-xs text-muted-foreground">{metric.desc}</div>
                        <ScopeTag scope={metric.scope} centerFiltered={narrowed} />
                        <button
                          onClick={() => go(SUMMARY_TARGET[metric.key] ?? COMPETENCIES)}
                          className="text-[10px] text-primary font-bold hover:underline mt-1 opacity-70 group-hover:opacity-100 transition-opacity"
                        >
                          View all
                        </button>
                      </div>
                    )
                  })}
                </div>

                {/* Progress Metrics */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {data.progress.map((prog) => {
                    // percent is null when there is nothing to measure. That is "no data yet", not 0%.
                    const hasData = prog.percent !== null && prog.total > 0
                    return (
                      <div key={prog.key} className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl p-5 shadow-sm flex items-center gap-5">
                        <div className="relative w-16 h-16 flex-shrink-0">
                          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                            <path className="text-muted/30" strokeWidth="3" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                            {hasData && (
                              <path className={PROGRESS_COLORS[prog.key] ?? 'text-primary'} strokeWidth="3" strokeDasharray={`${prog.percent}, 100`} strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                            )}
                          </svg>
                          <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-foreground">
                            {hasData ? `${prog.percent}%` : '—'}
                          </div>
                        </div>
                        <div className="flex flex-col flex-1">
                          <div className="text-xs font-bold text-muted-foreground mb-1">{prog.title}</div>
                          {hasData ? (
                            <>
                              <div className="text-lg font-bold text-foreground leading-tight">{nf(prog.current)} / {nf(prog.total)}</div>
                              <div className="text-xs text-muted-foreground">{prog.sub}</div>
                            </>
                          ) : (
                            <div className="text-sm font-medium text-muted-foreground leading-tight">No data yet</div>
                          )}
                          <ScopeTag scope={prog.scope} centerFiltered={narrowed} />
                          <button
                            onClick={() => go(PROGRESS_TARGET[prog.key] ?? ASSESSMENTS)}
                            className="text-[10px] text-primary font-bold hover:underline mt-2 self-start"
                          >
                            View details
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Lower Grids */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Work Queues */}
                  <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-[24px] shadow-sm flex flex-col overflow-hidden">
                    <div className="px-5 py-4 border-b border-primary/5 bg-primary/5">
                      <h3 className="font-bold text-sm text-foreground">Work Queues</h3>
                    </div>
                    <div className="flex flex-col p-2">
                      {data.work_queues.map((wq) => {
                        const Icon = QUEUE_ICONS[wq.key] ?? ClipboardCheck
                        return (
                          <button
                            key={wq.key}
                            onClick={() => go(QUEUE_TARGET[wq.key] ?? ASSESSMENTS)}
                            className="flex items-center justify-between p-3 rounded-xl hover:bg-primary/5 transition-colors group text-left"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground group-hover:text-primary transition-colors">
                                <Icon className="w-4 h-4" />
                              </div>
                              <span className="flex flex-col">
                                <span className="text-sm font-medium text-foreground">{wq.label}</span>
                                <ScopeTag scope={wq.scope} centerFiltered={narrowed} />
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className={cn('font-bold text-sm', wq.count > 0 ? 'text-foreground' : 'text-muted-foreground')}>{nf(wq.count)}</span>
                              <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Recent Activity */}
                  <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-[24px] shadow-sm flex flex-col overflow-hidden">
                    <div className="px-5 py-4 border-b border-primary/5 bg-primary/5">
                      <h3 className="font-bold text-sm text-foreground">Recent Activity</h3>
                    </div>
                    {data.recent_activity.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center p-8">
                        <EmptyState icon={<Clock className="w-6 h-6" />} title="No recent activity" className="border-0 py-8" />
                      </div>
                    ) : (
                      <div className="flex flex-col p-5 gap-5">
                        {data.recent_activity.map((activity) => (
                          <div key={activity.id} className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0 mt-0.5">
                              {(activity.user || '?').charAt(0).toUpperCase()}
                            </div>
                            <div className="flex flex-col flex-1 gap-0.5">
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-foreground">{activity.user}</span>
                                <span className="text-[10px] font-medium text-muted-foreground">{activity.time}</span>
                              </div>
                              <span className="text-xs text-muted-foreground">{activity.action}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="px-5 py-3 border-t border-primary/5 mt-auto">
                      <button onClick={() => go(AUDIT)} className="text-xs text-primary font-bold hover:underline">View all activity</button>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-[24px] shadow-sm flex flex-col overflow-hidden">
                    <div className="px-5 py-4 border-b border-primary/5 bg-primary/5">
                      <h3 className="font-bold text-sm text-foreground">Quick Actions</h3>
                    </div>
                    <div className="grid grid-cols-2 gap-3 p-5">
                      {quickActions.map((qa) => (
                        <button
                          key={qa.label}
                          onClick={() => go(qa.to)}
                          title={`Opens ${qa.hint}`}
                          className="flex flex-col items-center justify-center gap-3 p-4 h-auto rounded-lg border border-primary/10 bg-background/50 hover:bg-primary/5 hover:border-primary/30 transition-all group text-center"
                        >
                          <qa.icon className="w-6 h-6 text-muted-foreground group-hover:text-primary transition-colors" />
                          <span className="text-xs font-bold text-foreground">{qa.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Assessment Calendar Bottom Bar */}
                <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl shadow-sm p-4 flex items-center justify-between mt-2">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-foreground">
                        Assessment Calendar (Next 60 Days)
                        {data.assessment_calendar.upcoming_count > 0 && (
                          <span className="ml-2 text-xs font-medium text-muted-foreground">· {nf(data.assessment_calendar.upcoming_count)} upcoming</span>
                        )}
                      </span>
                      {data.assessment_calendar.cycle ? (
                        <div className="flex items-center gap-2 mt-0.5">
                          <div className="w-2 h-2 rounded-full bg-primary" />
                          <span className="text-xs font-medium text-muted-foreground">{data.assessment_calendar.cycle.name}</span>
                          {data.assessment_calendar.cycle.range_label && (
                            <span className="text-xs text-muted-foreground ml-2">{data.assessment_calendar.cycle.range_label}</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground mt-0.5">No active assessment cycle</span>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => go(ASSESSMENTS)}
                    className="h-9 rounded-lg font-bold text-xs bg-background"
                  >
                    <CalendarDays className="w-3.5 h-3.5 mr-2" /> View Calendar
                  </Button>
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}

/* ---- loading skeleton ---- */

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-xl" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Skeleton className="h-52 rounded-xl xl:col-span-2" />
        <Skeleton className="h-52 rounded-xl" />
      </div>
      <Skeleton className="h-14 rounded-lg" />
    </div>
  )
}
