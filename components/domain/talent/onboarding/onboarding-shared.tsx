'use client'

/**
 * Shared presentation pieces for the Onboarding & Employee Lifecycle Center.
 *
 * Every label rendered here comes from the API (status_label, stage_label,
 * category_label, date_label, ...) rather than being re-derived on the client,
 * so the screen and the audit trail always read the same words.
 *
 * PaginationBar and ResultBanner are re-exported from the Performance module's
 * shared file rather than copied: both are domain-agnostic and already work, and
 * a second implementation would drift.
 */

import * as React from 'react'
import { Loader2 } from 'lucide-react'

import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { TableCell, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { PaginationBar, ResultBanner } from '@/components/domain/talent/performance/performance-shared'
import type {
  ConfirmationStatus,
  DocumentStatus,
  JourneyStage,
  JourneyStatus,
  OnbOverview,
  OnbTask,
  OnbTimeline,
  OnbTimelineEntry,
  OnbWorkstream,
  ProbationSummary,
  StageStatus,
  TaskStatus,
} from '@/services/talent/onboarding'

export { PaginationBar, ResultBanner, StatusBadge }

/**
 * The design system's actual StatusBadge variants. NB: there is no
 * 'destructive' ('error' is the red one) and no 'info' - passing a name that is
 * not in this list makes the badge render grey with no warning.
 */
export type BadgeVariant =
  | 'default'
  | 'active'
  | 'success'
  | 'inactive'
  | 'pending'
  | 'warning'
  | 'error'
  | 'processing'
  | 'primary'

export function taskStatusVariant(status: TaskStatus): BadgeVariant {
  switch (status) {
    case 'completed':
      return 'success'
    case 'sent':
      return 'processing'
    case 'in_progress':
      return 'primary'
    case 'blocked':
      return 'error'
    default:
      return 'warning'
  }
}

export function journeyStatusVariant(status: JourneyStatus): BadgeVariant {
  switch (status) {
    case 'completed':
      return 'success'
    case 'in-progress':
      return 'processing'
    case 'on-hold':
      return 'warning'
    case 'cancelled':
      return 'error'
    default:
      return 'pending'
  }
}

export function journeyStageVariant(stage: JourneyStage): BadgeVariant {
  switch (stage) {
    case 'confirmed':
      return 'success'
    case 'probation':
      return 'warning'
    case 'exited':
      return 'error'
    // Both stages before day one read as "not started yet".
    case 'offer_accepted':
    case 'preboarding':
      return 'pending'
    default:
      return 'primary'
  }
}

export function documentStatusVariant(status: DocumentStatus): BadgeVariant {
  switch (status) {
    case 'verified':
      return 'success'
    case 'received':
      return 'active'
    case 'sent':
      return 'processing'
    case 'rejected':
      return 'error'
    default:
      return 'warning'
  }
}

export function confirmationVariant(status: ConfirmationStatus): BadgeVariant {
  switch (status) {
    case 'confirmed':
      return 'success'
    case 'extended':
      return 'warning'
    case 'terminated':
      return 'error'
    default:
      return 'pending'
  }
}

export function stageStatusVariant(status: StageStatus): BadgeVariant {
  switch (status) {
    case 'completed':
      return 'success'
    case 'in_progress':
      return 'processing'
    case 'skipped':
      return 'inactive'
    default:
      return 'pending'
  }
}

/** Circular initials avatar used by the task owner column and the hire strip. */
export function Initials({ value, className }: { value: string; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground',
        className,
      )}
    >
      {value}
    </div>
  )
}

/** What a task without an owner says (D1): nobody has been found for it yet. Plain words, not "Unassigned" and not the team label the template carries. */
export const NO_OWNER_YET = 'No owner yet'

/** The one quiet line of a task that also exists in Task Management (D1). No link: the address of a single task is not known to this screen. */
export const TASK_MANAGEMENT_LINE = 'Also a task in Task Management'

/**
 * Who owns a task, as a person reads it.
 *
 * An owner is a PERSON (`owner_id`). Until D1 every task had none and the screen printed `owner_name`, which then held the team label the template names ("IT", "HR", "Manager"); that
 * label is not a person, so a task with no `owner_id` reads "No owner yet" and keeps the team label as a second, quieter word. An owner the directory cannot name (`owner_name` empty) falls
 * back to the team label, and then to a sentence: never "undefined" and never a raw id.
 */
export function taskOwnerOf(task: Pick<OnbTask, 'owner_id' | 'owner_name' | 'owner_label'>): { hasOwner: boolean; name: string; team: string | null } {
  const team = (task.owner_label ?? '').trim() || null

  if (task.owner_id) {
    const name = (task.owner_name ?? '').trim() || team || 'Owner not listed'
    return { hasOwner: true, name, team: null }
  }

  return { hasOwner: false, name: NO_OWNER_YET, team }
}

/** The Owner cell of the task table: the person's initials and name, or "No owner yet" (with the team the template names, when it names one). */
export function TaskOwnerCell({ task }: { task: Pick<OnbTask, 'owner_id' | 'owner_name' | 'owner_label' | 'owner_initials'> }) {
  const owner = taskOwnerOf(task)

  if (!owner.hasOwner) {
    return (
      <div className="flex flex-col">
        <span className="text-sm text-muted-foreground">{owner.name}</span>
        {owner.team && <span className="text-xs text-muted-foreground">{owner.team}</span>}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <Initials value={task.owner_initials} />
      <span className="text-sm text-foreground">{owner.name}</span>
    </div>
  )
}

/** Placeholder rows while a table loads, so the layout does not jump. */
export function TableSkeleton({ rows = 5, columns }: { rows?: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <TableRow key={rowIndex}>
          {Array.from({ length: columns }).map((__, cellIndex) => (
            <TableCell key={cellIndex} className="py-3">
              <Skeleton className="h-4 w-full max-w-[140px]" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  )
}

/** Single-row message inside a table body (empty state / load failure). */
export function TableMessageRow({
  colSpan,
  title,
  description,
  action,
  tone = 'muted',
}: {
  colSpan: number
  title: string
  description?: string
  action?: React.ReactNode
  tone?: 'muted' | 'error'
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="py-12 text-center">
        <div className="flex flex-col items-center gap-2">
          <span className={cn('text-sm font-medium', tone === 'error' ? 'text-destructive' : 'text-foreground')}>
            {title}
          </span>
          {description && <span className="text-xs text-muted-foreground">{description}</span>}
          {action}
        </div>
      </TableCell>
    </TableRow>
  )
}

export function InlineSpinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-4 animate-spin', className)} />
}

/** 'all' is the screen's "no filter" token; the API treats it as absent. */
export const ALL = 'all'

/** Strips the 'all' sentinel so it never reaches the query string. */
export function activeFilter(value: string | undefined) {
  return !value || value === ALL ? undefined : value
}

/* ------------------------------------------------------------------ *
 * The words of the page, as pure functions
 *
 * A sentence at the top of a page is only worth having when it is always true, so these are built from the numbers the server sent and held to them by a test (a model never
 * writes them). Singular and plural agree; a number always says what it counts.
 * ------------------------------------------------------------------ */

const agree = (count: number, one: string, many: string) => (count === 1 ? one : many)

/** "a", "a and b", "a, b and c". */
export function joinClauses(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** The whole page in one sentence, from the overview's totals: who is being onboarded and what needs a hand. Null until the totals have arrived. */
export function onboardingSummary(totals: OnbOverview['totals'] | null | undefined): string | null {
  if (!totals) return null
  if (totals.total_journeys === 0) return 'Nobody is being onboarded yet. Start a journey, or begin one from an accepted offer.'

  const open = totals.open_journeys
  const clauses: string[] = []

  if (open > 0) {
    if (totals.first_day_thisweek > 0) clauses.push(`${totals.first_day_thisweek} ${agree(totals.first_day_thisweek, 'starts', 'start')} this week`)
    if (totals.overdue_tasks > 0) clauses.push(`${totals.overdue_tasks} ${agree(totals.overdue_tasks, 'task is', 'tasks are')} overdue`)
    else if (totals.total_tasks > 0) clauses.push('no task is overdue')
  }
  if (totals.probation_due > 0) clauses.push(`${totals.probation_due} probation ${agree(totals.probation_due, 'decision is', 'decisions are')} due`)

  const lead = open === 0 ? 'Nobody is being onboarded right now' : `${open} ${agree(open, 'person is', 'people are')} being onboarded`
  return `${lead}${clauses.length > 0 ? `: ${joinClauses(clauses)}` : ''}.`
}

/** The probation list in one sentence, from its own counts. Null until they have arrived. */
export function probationSentence(summary: ProbationSummary | null | undefined): string | null {
  if (!summary) return null
  if (summary.total === 0) return 'Nobody has a probation window yet. A journey appears here once it has one.'

  const clauses: string[] = []
  if (summary.pending > 0) clauses.push(`${summary.pending} ${agree(summary.pending, 'is', 'are')} waiting for a decision`)
  if (summary.confirmed > 0) clauses.push(`${summary.confirmed} confirmed`)
  if (summary.extended > 0) clauses.push(`${summary.extended} extended`)
  if (summary.terminated > 0) clauses.push(`${summary.terminated} terminated`)

  return `${summary.total} ${agree(summary.total, 'hire has', 'hires have')} a probation window${clauses.length > 0 ? `: ${joinClauses(clauses)}` : ''}.`
}

/** A card of the key-figure row says where it leads, and keeps its figure in its name. */
export function kpiAriaLabel(kpi: { id: string; title: string; value: string; subtitle: string }): string {
  return `${kpi.title}: ${kpi.value}. ${kpi.subtitle}. ${kpi.id === 'onboarding-completion' ? 'Show the pending tasks' : 'Open the list'}`
}

export function workstreamStatusVariant(status: OnbWorkstream['status']): BadgeVariant {
  switch (status) {
    case 'Completed':
      return 'success'
    case 'In Progress':
      return 'processing'
    default:
      return 'inactive'
  }
}

/** What a stage says in words, so a marker never carries the meaning alone. */
export function stageStatusWord(status: StageStatus): string {
  switch (status) {
    case 'completed':
      return 'Done'
    case 'in_progress':
      return 'In progress'
    case 'skipped':
      return 'Skipped'
    default:
      return 'Not started'
  }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export interface TimelineMonth {
  /** 'YYYY-MM', or 'undated'. */
  key: string
  /** 'December 2026', or 'No date'. */
  label: string
  entries: OnbTimelineEntry[]
}

export type TimelineSource = 'all' | 'milestone' | 'activity'

/**
 * The lifecycle timeline as a person reads a calendar: one list, newest first, under a heading for each month. Milestones and the activity trail are merged (a milestone first on a day that
 * has both), so the story of a hire is one list, and `source` narrows it to one kind. The month comes from the written date (`YYYY-MM-DD`), never through a Date: a day is not shifted by a time zone.
 */
export function timelineMonths(timeline: OnbTimeline | null | undefined, source: TimelineSource = 'all'): TimelineMonth[] {
  if (!timeline) return []

  const entries = [
    ...(source === 'activity' ? [] : timeline.milestones),
    ...(source === 'milestone' ? [] : timeline.activity),
  ]
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (b.entry.date ?? '').localeCompare(a.entry.date ?? '') || a.index - b.index)
    .map(({ entry }) => entry)

  const months: TimelineMonth[] = []
  for (const entry of entries) {
    const match = /^(\d{4})-(\d{2})/.exec(entry.date ?? '')
    const key = match ? `${match[1]}-${match[2]}` : 'undated'
    let month = months.find((candidate) => candidate.key === key)
    if (!month) {
      const name = match ? MONTHS[Number(match[2]) - 1] : undefined
      month = { key, label: match && name ? `${name} ${match[1]}` : 'No date', entries: [] }
      months.push(month)
    }
    month.entries.push(entry)
  }

  // An entry with no date sinks to the end, whatever order it came in.
  return months.sort((a, b) => (a.key === 'undated' ? 1 : b.key === 'undated' ? -1 : 0))
}

/* ------------------------------------------------------------------ *
 * `?action=new-journey`: a link from the Talent dashboard that opens the New journey sheet
 *
 * Read ONCE on mount, then taken out of the address bar (the pattern of onboarding-offer-param.ts). An unknown key is ignored: nothing opens and the address is left alone.
 * ------------------------------------------------------------------ */

export const ACTION_PARAM = 'action'
export const NEW_JOURNEY_ACTION = 'new-journey'

/** The address to replace the current one with: same path and query, minus `action`. */
export function withoutActionParam(pathname: string, search: URLSearchParams | string): string {
  const query = new URLSearchParams(typeof search === 'string' ? search : search.toString())
  query.delete(ACTION_PARAM)
  const rest = query.toString()
  return rest ? `${pathname}?${rest}` : pathname
}
