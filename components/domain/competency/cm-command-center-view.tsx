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
  ALL_VALUE, ActionList, ActivityList, ColumnChart, DASHBOARD_GRID, DashboardFilters, DashboardPage, HorizontalBars, KpiCard, MiniCalendar, Panel, SegmentedControl,
  type CalendarEvent, type FilterField,
} from '@/components/shared/dashboard'
import { VIEW_OPTIONS, emptyViewCopy, shownView, showViewToggle, teamSentence } from '@/lib/competency/team-scope'
import { plural } from '@/lib/competency/dashboard-actions'
import {
  DUE_SERIES, LEVELS_SERIES, RATINGS_SERIES, centerRows, doNext, dueChart, gapsNote, levelsChart, monthDelta, ratingsChart, wholePercent,
  type AnalyticsSlot, type DoNext,
} from '@/lib/competency/dashboard-figures'
import { DEFAULT_LEVEL_NAMES } from '@/lib/competency/proficiency-scale'
import type {
  CapabilityHealth, CapabilityTopGap, CommandCenterCalendarEvent, CommandCenterData, CompetencyFilterOptions, CompetencyFilters, DashboardView,
} from '@/services/competency'
import {
  APPROVALS, ASSESSMENTS, ASSIGNMENTS, AUDIT, CALENDAR_KINDS, DEVELOPMENT, DO_NEXT_DESTINATION, EMPLOYEE_PROFILES, GAP_INBOX, ROLE_REQUIREMENTS, quickActionsFor, type Destination,
} from './cm-dashboard-targets'

const nf = (n: number) => n.toLocaleString()

/** The anchor the "Do these next" card carries, so a link to the Dashboard can land on it. */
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

/**
 * What is waiting for THIS person on the Approvals tab. The container owns the request (it is made only for the people who decide: administrator, HR manager, HR executive), the view only draws it.
 *   off      this person does not decide competency requests, so none were asked for and none are counted
 *   loading  the request is on its way
 *   ready    `competency` is the number of pending competency and framework requests; `capped` means the server's list was cut, so there may be more
 *   error    the request failed: the figure then counts plan approvals only and says so
 */
export interface DashboardDecisionsProps {
  status: 'off' | 'loading' | 'ready' | 'error'
  competency: number
  capped: boolean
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
  /** Competency requests waiting for this person's decision. Absent (an older caller) means there are none to count: the figure then counts plan approvals only. */
  decisions?: DashboardDecisionsProps
  /** The organisation's five level words (QF18), so a level is always shown with its word. Defaults to Awareness ... Strategic Leadership. */
  levelWords?: Record<number, string>
  /** "Competencies without a course", drawn right under the gaps. It asks the server for its own list, so it arrives ready-made; absent (an older caller, a test) means it is not drawn. */
  courseless?: React.ReactNode
}

/* ------------------------------------------------------------------ *
 * The figures: pure, so each sentence can be tested without mounting the page
 * ------------------------------------------------------------------ */

/** "Level 3 · Applied Expertise": a level is always shown with its word (the one convention this product keeps for levels). */
export function levelText(level: number, words: Record<number, string> = DEFAULT_LEVEL_NAMES): string {
  const word = words[level] || DEFAULT_LEVEL_NAMES[level]
  return word ? `Level ${level} · ${word}` : `Level ${level}`
}

const queueCount = (data: CommandCenterData, key: string) => data.work_queues.find((q) => q.key === key)?.count ?? 0

export type StatKey = 'ready' | 'met' | 'gaps' | 'decisions'

export interface StatFigure {
  key: StatKey
  label: string
  value: string
  /** What the figure is out of, or what it counts. */
  caption: string
  /** One more quiet line, only where the figure cannot be read correctly without it. */
  note?: string
  state: 'ready' | 'loading'
  /** The screen the card opens; null = the card is not a button. */
  target: Destination | null
  /** The accessible name of a card that opens something: a button's name replaces its text, so it names the figure as well as the place. */
  ariaLabel?: string
}

/**
 * The three figures that come from the capability block, answering "where do we stand" and "where are the gaps".
 *
 *   ready  people who meet EVERY requirement of their role, out of the people who can be assessed at all (a person with no job role, or whose role states no levels, cannot be)
 *   met    the share of role requirements that are met, with where the rest are (below the level, not rated yet, no level set) - the ring this replaces said the same in a legend
 *   gaps   COMPETENCIES in which at least one measured person is below the level their job role needs (`top_gaps_total`, CapabilityCoverage: a competency counts when people_below > 0,
 *          whether or not a course exists). It is NOT the Gap Inbox's number: the inbox holds one row for each gap that has NO course, raised when a rating changes, for the whole
 *          institute whatever filter is on, and a dismissed one leaves it. So this figure is the larger one, and says exactly what it counts.
 */
export function capabilityStats(health: CapabilityHealth): StatFigure[] {
  const { requirements: r, people: p } = health
  const gaps = typeof health.top_gaps_total === 'number' ? health.top_gaps_total : health.top_gaps.length

  const rest = [
    r.gap > 0 ? `${nf(r.gap)} below the level needed` : null,
    r.unmeasured > 0 ? `${nf(r.unmeasured)} not rated yet` : null,
    r.no_target > 0 ? `${nf(r.no_target)} with no level set` : null,
  ].filter(Boolean).join(' · ')

  // The ring this replaces also said who cannot be assessed because they have no job role; that sentence stays, under the figure it explains.
  const noRole = health.diagnostics.people_without_role

  const readyCaption = p.assessable > 0
    ? `of ${nf(p.assessable)} ${plural(p.assessable, 'person who can', 'people who can')} be assessed · ${nf(p.in_scope)} in view`
    : 'Nobody can be assessed yet'

  const gapsCaption = gaps === 0
    ? 'Nobody measured is below a level'
    : `${nf(p.with_gap)} ${plural(p.with_gap, 'person is', 'people are')} below the level their job role needs`

  return [
    {
      key: 'ready',
      label: 'People meeting every requirement',
      value: nf(p.assessable > 0 ? p.meeting_all : 0),
      caption: readyCaption,
      note: noRole > 0 ? `${nf(noRole)} ${plural(noRole, 'person has', 'people have')} no job role, so they cannot be assessed.` : undefined,
      state: 'ready',
      target: EMPLOYEE_PROFILES,
      ariaLabel: `People meeting every requirement: ${nf(p.assessable > 0 ? p.meeting_all : 0)}, ${readyCaption}. Open Employee Profiles`,
    },
    {
      key: 'met',
      label: 'Role requirements met',
      value: r.total > 0 ? `${wholePercent(r.met, r.total)}%` : '—',
      caption: r.total > 0 ? `${nf(r.met)} of ${nf(r.total)} role ${plural(r.total, 'requirement', 'requirements')}` : 'No role requirements are set yet',
      note: r.total > 0 && rest !== '' ? rest : undefined,
      state: 'ready',
      target: ROLE_REQUIREMENTS,
      ariaLabel: r.total > 0
        ? `Role requirements met: ${wholePercent(r.met, r.total)}%, ${nf(r.met)} of ${nf(r.total)}. Open Frameworks and Requirements`
        : 'Role requirements met: none are set yet. Set role requirements',
    },
    {
      key: 'gaps',
      label: 'Competencies with a gap',
      value: nf(gaps),
      caption: gapsCaption,
      // The sentence that explains why this number is not the Gap Inbox's (found 15 Dec 2026): see the doc comment above.
      note: gaps > 0 ? 'Counts every such competency, with or without a course. The Gap Inbox lists only the ones with no course yet.' : undefined,
      state: 'ready',
      target: gaps > 0 ? GAP_INBOX : null,
      ariaLabel: gaps > 0
        ? `Competencies with a gap: ${nf(gaps)}, ${gapsCaption}. Open the Gap Inbox`
        : undefined,
    },
  ]
}

/**
 * "Waiting for your decision": what this person can actually decide, added up.
 *   - competency and framework requests on the Approvals tab (`decisions.competency`): only for the people who decide there, and only the rows decided there
 *     (see competencyRequestsToDecide in services/competency/command-center.ts for what is and is not counted, and why);
 *   - development plans where this person is the named approver (`my_approvals`, which the server already counts for the signed-in person alone).
 * The card opens the Approvals tab when there is a request to decide there, and otherwise Development & Career Paths, where a plan is approved.
 */
export function decisionStat(plans: number, decisions: DashboardDecisionsProps | undefined): StatFigure {
  const d = decisions ?? { status: 'off' as const, competency: 0, capped: false }
  const requests = d.status === 'ready' ? d.competency : 0
  const total = requests + plans
  const plus = d.status === 'ready' && d.capped ? '+' : ''

  const parts = [
    requests > 0 ? `${nf(requests)}${plus} competency or framework ${plural(requests, 'request', 'requests')}` : null,
    plans > 0 ? `${nf(plans)} development ${plural(plans, 'plan', 'plans')}` : null,
  ].filter(Boolean)
  const caption = parts.length > 0 ? parts.join(' · ') : 'Nothing is waiting for you'

  const target = requests > 0 ? APPROVALS : plans > 0 ? DEVELOPMENT : null
  const value = `${nf(total)}${plus}`

  return {
    key: 'decisions',
    label: 'Waiting for your decision',
    value,
    caption,
    note: d.status === 'error' ? 'Competency requests could not be checked just now, so they are not counted here.' : undefined,
    state: d.status === 'loading' ? 'loading' : 'ready',
    target,
    ariaLabel: target ? `Waiting for your decision: ${value}, ${caption}. Open ${target.name}` : undefined,
  }
}

/** One sentence: where we stand, how far to trust it, and what needs a person. Null when there is nothing to say (not measured, or nobody in view). */
export function summarySentence(h: CapabilityHealth | null, attention: number): string | null {
  if (!h || h.people.in_scope === 0) return null

  const { requirements: r, evidence: e } = h
  const needs = attention > 0 ? `${nf(attention)} ${plural(attention, 'thing needs', 'things need')} you` : 'nothing needs your attention'

  if (r.total === 0) return `No role requirements are set yet, so nobody can be measured, and ${needs}.`

  const trust = e.ratings > 0
    ? `${wholePercent(e.assessor_rated, e.ratings)}% of the ratings behind this were given by an assessor or a test`
    : 'nobody has been rated yet'
  return `${wholePercent(r.met, r.total)}% of ${nf(r.total)} role ${plural(r.total, 'requirement is', 'requirements are')} met, ${trust}, and ${needs}.`
}

interface NextRow {
  key: string
  title: string
  detail?: string
  to: Destination
}

/**
 * The to-do list, with the competency requests that wait for this person put among the others. It goes after the development-plan approval (the same kind of thing) or, failing that,
 * after the things that are already late; `attention` counts it, so the sentence at the top, the "things need you" and the list agree. An open assessment is information, not a task: it
 * stays at the foot and is not counted (as before).
 */
export function nextRows(next: DoNext, decisions: DashboardDecisionsProps | undefined): { now: NextRow[]; later: NextRow[]; attention: number } {
  const all: NextRow[] = [...next.now, ...next.later].map((item) => ({ key: item.key, title: item.title, detail: item.detail, to: DO_NEXT_DESTINATION[item.target] }))
  const info = all.filter((row) => row.key === 'open_assessments')
  const counted = all.filter((row) => row.key !== 'open_assessments')

  const requests = decisions?.status === 'ready' ? decisions.competency : 0
  if (requests > 0) {
    const plus = decisions?.capped ? '+' : ''
    const after = Math.max(...['overdue_plans', 'pending_reviews', 'my_approvals'].map((key) => counted.findIndex((row) => row.key === key)))
    counted.splice(after + 1, 0, {
      key: 'competency_requests',
      title: `${nf(requests)}${plus} competency or framework ${plural(requests, 'request is', 'requests are')} waiting for your decision`,
      detail: 'Approve them, or send them back with a reason.',
      to: APPROVALS,
    })
  }

  return { now: counted.slice(0, 3), later: [...counted.slice(3), ...info], attention: counted.length }
}

export interface GapRow {
  key: string
  label: string
  value: number
  valueLabel: string
  detail: string
  hasCourse: boolean
  ariaLabel: string
}

/** The ranked list of gaps. The level a competency needs is shown with its word ("Needs Level 3 · Applied Expertise"). */
export function gapRows(gaps: CapabilityTopGap[], words: Record<number, string> = DEFAULT_LEVEL_NAMES): GapRow[] {
  return gaps.map((g) => {
    const needs = g.required !== null ? `Needs ${levelText(g.required, words)}` : 'No level set'
    const bits = [needs + (g.mandatory ? ', mandatory' : '')]
    if (g.people_unmeasured > 0) bits.push(`${nf(g.people_unmeasured)} not rated`)
    bits.push(g.has_course ? 'course linked' : 'no course yet')

    return {
      key: String(g.competency_id),
      label: g.name,
      value: g.people_below,
      valueLabel: `${nf(g.people_below)} below`,
      detail: bits.join(' · '),
      hasCourse: g.has_course,
      ariaLabel: `${g.name}: ${nf(g.people_below)} ${plural(g.people_below, 'person is', 'people are')} below the level. ${g.has_course ? 'Open assignments' : 'Open the Gap Inbox'}`,
    }
  })
}

/* ------------------------------------------------------------------ *
 * The page
 * ------------------------------------------------------------------ */

/** Four across from a tablet up, two on a phone. (The shared KPI_GRID is built for six.) */
const STAT_GRID = 'grid grid-cols-2 gap-4 lg:grid-cols-4'

/**
 * Everything the Dashboard shows, with no data fetching or routing of its own - so it can be rendered and clicked in a test.
 *
 * Eight things, answering the four questions an HR lead opens it with (15 Dec 2026; there were twenty-two):
 *
 *   where do we stand      People meeting every requirement · Role requirements met
 *   where are the gaps     Competencies with a gap · Where the gaps are (ranked)
 *   what needs my decision Waiting for your decision · Do these next
 *   what is moving         Ratings over time (the one big chart; the same card also shows ratings by level and what falls due) · Recent activity
 *
 * One more card, "By center", appears only when the organisation has Centers set up (it is also the Center filter's shortcut). Each card fails on its own: a chart that cannot load does
 * not blank the figures, and the figures failing does not blank the charts.
 */
export function CommandCenterView({
  filters, onFilterChange, onReset, loading, error, onRetry, data, filterOptions, notice, onDismissNotice, onOpen,
  canRateOthers = true, view = 'organisation', onViewChange, calendar, analytics, decisions, levelWords, today, courseless,
}: CommandCenterViewProps) {
  const go = (to: Destination) => onOpen(to.link, to.query, to.name)
  const quickActions = quickActionsFor(canRateOthers)
  const slot: DashboardAnalyticsProps = analytics ?? { status: 'unavailable', data: null, onRetry: () => undefined }
  const words = levelWords ?? DEFAULT_LEVEL_NAMES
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
  const next = data ? nextRows(doNext(data), decisions) : null
  const summary = data && next ? summarySentence(capability, next.attention) : null

  // The figures that are not about people (the Gap Inbox, the approvals waiting for you) ignore BOTH narrowings: a Center is chosen, or the team is shown.
  const narrowed = Boolean(data?.scope?.filter_applied) || shownView(data?.scope) === 'my_reports'
  const note = [
    teamSentence(data?.scope),
    narrowed ? 'The Gap Inbox and the approvals waiting for you always cover the whole institute, so they can show more than the figures here.' : null,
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

  const stats: StatFigure[] = data
    ? [...(capability && capability.people.in_scope > 0 ? capabilityStats(capability) : []), decisionStat(queueCount(data, 'my_approvals'), decisions)]
    : []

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
          {/* Where we stand, where the gaps are, what needs a decision. When the capability block could not be measured, or nobody is in view, one card says why in place of its three figures. */}
          <section aria-label="Key figures" data-testid="dash-kpis" className={STAT_GRID}>
            {capability === null ? (
              <Panel
                title="Where we stand"
                state="error"
                errorText="Capability health could not be measured right now. The rest of the page is unaffected."
                onRetry={onRetry}
                testId="dash-ready"
                className="col-span-2 lg:col-span-3"
              />
            ) : capability.people.in_scope === 0 ? (
              <Panel
                title="Where we stand"
                state="empty"
                emptyText={`${emptyViewCopy(data.scope).title}. ${emptyViewCopy(data.scope).description}`}
                testId="dash-ready"
                className="col-span-2 lg:col-span-3"
              />
            ) : null}
            {stats.map((figure) => (
              <KpiCard
                key={figure.key}
                testId={`kpi-${figure.key}`}
                label={figure.label}
                value={figure.value}
                caption={figure.caption}
                state={figure.state}
                onSelect={figure.target ? (() => go(figure.target as Destination)) : undefined}
                ariaLabel={figure.ariaLabel}
              >
                {figure.note && <span className="text-xs text-muted-foreground">{figure.note}</span>}
              </KpiCard>
            ))}
          </section>

          <div className={DASHBOARD_GRID}>
            <TrendPanel analytics={slot} words={words} />
            <GapsPanel health={capability} words={words} onFix={(hasCourse) => go(hasCourse ? ASSIGNMENTS : GAP_INBOX)} onOpenInbox={() => go(GAP_INBOX)} />
            {courseless}

            <Panel
              id={DO_NEXT_ID}
              title="Do these next"
              description="The things that are waiting on a person."
              testId="dash-next"
              className="scroll-mt-4 lg:col-span-7"
            >
              <ActionList
                emptyText="Nothing needs your attention."
                items={next.now.map((row) => ({ key: row.key, title: row.title, detail: row.detail, onSelect: () => go(row.to) }))}
                more={next.later.map((row) => ({ key: row.key, title: row.title, onSelect: () => go(row.to) }))}
              />
            </Panel>
            <CalendarPanel calendar={calendar} today={now} onOpenEvent={(event) => go((CALENDAR_KINDS[event.kind] ?? { destination: ASSESSMENTS }).destination)} onLaunch={() => go(ASSESSMENTS)} />
            <Panel
              title="Recent activity"
              testId="dash-activity"
              className={capability !== null && centerRows(capability.by_center).length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'}
              action={{ label: 'See all activity', onSelect: () => go(AUDIT), ariaLabel: 'See all activity in Approvals and Audit Trail' }}
            >
              <ActivityList
                ariaLabel="Recent activity"
                emptyText="No recent activity."
                rows={data.recent_activity.slice(0, 5).map((a) => ({ id: a.id, actor: a.user, action: a.action, time: a.time }))}
              />
            </Panel>

            <CentersPanel
              health={capability}
              selectedCenter={filters.location_id ?? ''}
              onSelectCenter={(id) => onFilterChange('location_id', id === '' ? ALL_VALUE : id)}
            />
          </div>
        </div>
      ) : null}
    </DashboardPage>
  )
}

/* ------------------------------------------------------------------ *
 * The cards that need more than one line of composition
 * ------------------------------------------------------------------ */

type TrendView = 'month' | 'level' | 'due'

const TREND_OPTIONS: { value: TrendView; label: string }[] = [
  { value: 'month', label: 'By month' },
  { value: 'level', label: 'By level' },
  { value: 'due', label: 'Coming due' },
]

/** What a chart is doing, from what the chart feed is doing. A section the server could not measure fails on its own (the other views are unaffected). */
function chartState(analytics: DashboardAnalyticsProps, section: unknown, total: number, emptyText: string) {
  if (analytics.status === 'loading' && !analytics.data) return { state: 'loading' as const }
  if (analytics.status === 'unavailable') return { state: 'empty' as const, emptyText: 'The charts are not available on this server yet.' }
  if (analytics.status === 'error' || section === null || section === undefined) {
    return { state: 'error' as const, errorText: 'This chart could not be loaded right now. The rest of the page is unaffected.' }
  }
  return total > 0 ? { state: 'ready' as const } : { state: 'empty' as const, emptyText }
}

/** "9 ratings this month, 3 more than last month." Null when the feed has no month to speak of. */
function thisMonthSentence(rows: NonNullable<DashboardAnalyticsProps['data']>['ratings_by_month']): string | null {
  if (!rows || rows.length === 0) return null
  const current = rows[rows.length - 1]
  const given = current.checked + current.self
  const last = rows.length > 1 ? rows[rows.length - 2] : null
  const delta = last ? monthDelta(given, last.checked + last.self) : undefined
  return `${nf(given)} ${plural(given, 'rating', 'ratings')} this month${delta ? `, ${delta.text.charAt(0).toLowerCase()}${delta.text.slice(1)}` : ''}.`
}

/**
 * The one big chart. It opens on ratings given each month, who gave them (the first answer to "what is moving"); the other two views of the same feed sit one press away in the same
 * card, so the ratings by level and what falls due are still on the Dashboard without being two more charts of the same size.
 */
function TrendPanel({ analytics, words }: { analytics: DashboardAnalyticsProps; words: Record<number, string> }) {
  const [shown, setShown] = React.useState<TrendView>('month')
  const feed = analytics.data

  const ratings = feed?.ratings_by_month ?? null
  const levels = feed?.levels ?? null
  const due = feed?.due_by_month ?? null

  const ratingsData = ratings ? ratingsChart(ratings) : null
  const levelsData = levels
    ? (() => {
        const chart = levelsChart(levels)
        return { ...chart, data: chart.data.map((d, i) => ({ ...d, fullLabel: levelText(i + 1, words) })) }
      })()
    : null
  const dueData = due ? dueChart(due) : null

  const spec = {
    month: {
      id: 'dash-ratings',
      title: 'Ratings over time',
      description: (ratings ? thisMonthSentence(ratings) : null) ?? 'Ratings given each month, by who gave them.',
      state: chartState(analytics, ratings, ratingsData?.total ?? 0, 'No ratings were given in the last six months.'),
    },
    level: {
      id: 'dash-levels',
      title: 'How people are rated',
      description: 'Every rating on record, by level.',
      state: chartState(analytics, levels, levelsData?.total ?? 0, 'Nothing has been rated yet.'),
    },
    due: {
      id: 'dash-due',
      title: 'Coming due',
      description: 'What falls due in each of the next six months.',
      state: chartState(analytics, due, dueData?.total ?? 0, 'Nothing falls due in the next six months.'),
    },
  }[shown]

  return (
    <Panel title={spec.title} description={spec.description} testId={spec.id} className="lg:col-span-7">
      <SegmentedControl ariaLabel="Chart view" options={TREND_OPTIONS} value={shown} onChange={setShown} className="self-start" />

      {spec.state.state === 'loading' && (
        <div role="status" aria-label={`Loading ${spec.title}`} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}
      {spec.state.state === 'empty' && <p className="text-sm text-muted-foreground">{spec.state.emptyText}</p>}
      {spec.state.state === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-foreground">{spec.state.errorText}</p>
          <Button variant="outline" size="sm" onClick={analytics.onRetry}>Try again</Button>
        </div>
      )}
      {spec.state.state === 'ready' && shown === 'month' && ratingsData && (
        <ColumnChart
          data={ratingsData.data}
          series={RATINGS_SERIES}
          height={216}
          ariaLabel="Ratings given each month over the last six months, split into checked by someone else and self-rated"
          categoryHeader="Month"
        />
      )}
      {spec.state.state === 'ready' && shown === 'level' && levelsData && (
        <ColumnChart
          data={levelsData.data}
          series={LEVELS_SERIES}
          stacked={false}
          height={216}
          ariaLabel="Number of ratings at each level, 1 to 5"
          categoryHeader="Level"
        />
      )}
      {spec.state.state === 'ready' && shown === 'due' && dueData && (
        <ColumnChart
          data={dueData.data}
          series={DUE_SERIES}
          height={216}
          ariaLabel="Assessments, credentials, development plans and learning due in each of the next six months"
          categoryHeader="Month"
        />
      )}
    </Panel>
  )
}

function GapsPanel({
  health, words, onFix, onOpenInbox,
}: { health: CommandCenterData['capability']; words: Record<number, string>; onFix: (hasCourse: boolean) => void; onOpenInbox: () => void }) {
  const common = { title: 'Where the gaps are', testId: 'dash-gaps', className: 'lg:col-span-5' }
  if (health === null) return <Panel {...common} state="empty" emptyText="Gaps could not be measured right now." />

  const rows = gapRows(health.top_gaps, words)
  const empty = rows.length === 0

  return (
    <Panel
      {...common}
      description={gapsNote(health) ?? 'The competencies the most people are below the level their role needs.'}
      action={{ label: 'Open Gap Inbox', onSelect: onOpenInbox, ariaLabel: 'Open the Gap Inbox' }}
      state={empty ? 'empty' : 'ready'}
      emptyText={health.people.measured === 0 ? 'Nobody has been measured yet, so there are no gaps to show.' : 'Nobody who has been measured is below their required level.'}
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

/**
 * Where the people who meet every requirement are, Center by Center. Drawn only when the organisation has Centers (without any there is nothing to compare, and the Center filter above
 * already says why it is switched off); a Center chosen here is the same as choosing it in the filter.
 */
function CalendarPanel({
  calendar, today, onOpenEvent, onLaunch,
}: {
  calendar: DashboardCalendarProps | undefined
  today: Date
  onOpenEvent: (event: CalendarEvent) => void
  onLaunch: () => void
}) {
  const common = { title: 'Calendar', description: 'Assessments, credentials, plans and learning that fall due.', testId: 'dash-calendar', className: 'lg:col-span-5' }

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

function CentersPanel({
  health, selectedCenter, onSelectCenter,
}: {
  health: CommandCenterData['capability']
  selectedCenter: string
  onSelectCenter: (id: string) => void
}) {
  const rows = health ? centerRows(health.by_center) : []
  if (!health || rows.length === 0) return null

  const without = health.diagnostics.people_without_center
  return (
    <Panel title="By center" description="Assessed people who meet every requirement. Pick one to filter the page." testId="dash-by-center" className="lg:col-span-7">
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

/* ---- loading skeleton ---- */

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading the dashboard">
      <div className={STAT_GRID}>
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
      </div>
      <div className={DASHBOARD_GRID}>
        <Skeleton className="h-72 rounded-xl lg:col-span-7" />
        <Skeleton className="h-72 rounded-xl lg:col-span-5" />
      </div>
    </div>
  )
}
