'use client'

/**
 * The tabs behind the Onboarding & Employee Lifecycle Center that are not the Preboarding task table: Onboarding journey, Probation and confirmation, Lifecycle timeline, and the
 * workstream panels (what each of the five parts of a hire's setup recorded), which the readiness list opens in a sheet.
 *
 * Built from the dashboard kit (Panel, Meter, GlanceStrip, SegmentedControl): a card that fails on its own, one progress bar, a quiet counts line, words in sentence case, sizes 12, 14 and 16,
 * weights 400 and 500, and a status always in words as well as colour. The Preboarding tab stays in onboarding-center.tsx because it shares the task state of the screen.
 */

import * as React from 'react'
import { BookOpen, CheckCircle2, Circle, Pencil, RotateCcw, ShieldCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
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
import { EmployeeHireTerms } from '@/components/domain/organization/employee-hire-terms'
import { GlanceStrip } from '@/components/shared/dashboard/glance-strip'
import { DashboardFilters } from '@/components/shared/dashboard/dashboard-filters'
import { Meter } from '@/components/shared/dashboard/meter'
import { Panel } from '@/components/shared/dashboard/panel'
import { SegmentedControl } from '@/components/shared/dashboard/segmented-control'
import { cn } from '@/lib/utils'
import { countActive, moreSelect, selectField } from '@/lib/talent/filter-state'
import {
  ALL,
  Initials,
  PaginationBar,
  TableMessageRow,
  TableSkeleton,
  confirmationVariant,
  probationSentence,
  stageStatusVariant,
  stageStatusWord,
  timelineMonths,
  type TimelineSource,
} from './onboarding-shared'
import { toIsoDate } from './date-value'
import type {
  OnbAssetPayload,
  OnbBenefitPayload,
  OnbFilterOptions,
  OnbJourney,
  OnbPagination,
  OnbPolicyOption,
  OnbProbation,
  OnbSalaryStructure,
  OnbStage,
  OnbTimeline,
  OnbWorkstreamData,
  ProbationFilters,
  ProbationSummary,
} from '@/services/talent/onboarding'

/** "1 day", "3 days". */
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/** The probation due-date choices ("Any due date" is the row's own first choice). */
const DUE_IN_CHOICES = [
  { value: '7', label: 'Due in 7 days' },
  { value: '30', label: 'Due in 30 days' },
  { value: '90', label: 'Due in 90 days' },
]

/* ------------------------------------------------------------------ *
 * Onboarding journey
 * ------------------------------------------------------------------ */

/** A stage's marker. Never the only carrier of meaning: the word beside it says the same. */
export function StageMarker({ status }: { status: OnbStage['status'] }) {
  if (status === 'completed') return <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-primary" />
  if (status === 'in_progress') return <span aria-hidden="true" className="size-4 shrink-0 rounded-full border-2 border-primary" />
  return <Circle aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
}

/** The stages in order, as a row of steps that each open the stage. */
function JourneyStepper({ stages, onSelect }: { stages: OnbStage[]; onSelect: (stage: OnbStage) => void }) {
  return (
    <ol aria-label="Journey stages in order" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {stages.map((stage, index) => (
        <li key={stage.id}>
          <button
            type="button"
            onClick={() => onSelect(stage)}
            aria-label={`Step ${index + 1}, ${stage.title}: ${stageStatusWord(stage.status)}. Edit this stage`}
            className="flex min-h-14 w-full flex-col gap-1 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <StageMarker status={stage.status} />
              <span>
                Step {index + 1} · {stageStatusWord(stage.status)}
              </span>
            </span>
            <span className="text-sm text-foreground">{stage.title}</span>
            {stage.date_label && <span className="text-xs text-muted-foreground">{stage.date_label}</span>}
          </button>
        </li>
      ))}
    </ol>
  )
}

export function JourneyTab({
  journey,
  stages,
  progress,
  loading,
  error,
  saving,
  onEditStage,
  onToggleStage,
  onRetry,
  emptyState,
}: {
  journey: OnbJourney | null
  stages: OnbStage[]
  progress: number
  loading: boolean
  error: string | null
  saving: boolean
  onEditStage: (stage: OnbStage) => void
  onToggleStage: (stage: OnbStage) => void
  onRetry: () => void
  /** The one "choose a hire" state of the screen, shown instead of this tab while there is no hire. */
  emptyState: React.ReactNode
}) {
  if (!journey && !loading) return <>{emptyState}</>

  const done = stages.filter((stage) => stage.status === 'completed').length
  const state = loading ? 'loading' : error ? 'error' : stages.length === 0 ? 'empty' : 'ready'

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      <Panel
        title="Journey stages"
        description={stages.length > 0 ? `${done} of ${stages.length} stages complete` : undefined}
        state={state}
        errorText={error ?? undefined}
        onRetry={onRetry}
        emptyText="This journey has no stages yet."
        testId="onboarding-journey-stages"
        className="lg:col-span-8"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-muted-foreground">Stages complete</span>
              <span className="tabular-nums text-foreground">{progress}%</span>
            </div>
            <Meter percent={progress} />
          </div>

          <JourneyStepper stages={stages} onSelect={onEditStage} />

          <div className="-mx-5 overflow-x-auto border-t border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10 pl-5">
                    <span className="sr-only">Done</span>
                  </TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-16 pr-5 text-right">
                    <span className="sr-only">Edit</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stages.map((stage) => (
                  <TableRow key={stage.id}>
                    <TableCell className="py-3 pl-5">
                      <Checkbox
                        checked={stage.status === 'completed'}
                        disabled={saving}
                        onCheckedChange={() => onToggleStage(stage)}
                        aria-label={`Mark ${stage.title} complete`}
                      />
                    </TableCell>
                    <TableCell className="py-3 text-sm text-foreground">{stage.title}</TableCell>
                    <TableCell className="py-3 text-sm text-muted-foreground">{stage.date_label ?? '—'}</TableCell>
                    <TableCell className="py-3">
                      <StatusBadge variant={stageStatusVariant(stage.status)} size="sm">
                        {stage.status_label ?? stageStatusWord(stage.status)}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="py-3 text-xs text-muted-foreground">{stage.notes ?? '—'}</TableCell>
                    <TableCell className="py-3 pr-5 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => onEditStage(stage)}
                        aria-label={`Edit ${stage.title}`}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </Panel>

      <Panel title="Journey details" state={loading ? 'loading' : 'ready'} testId="onboarding-journey-details" className="lg:col-span-4">
        <dl className="flex flex-col gap-2 text-sm">
          <Fact label="Hire" value={journey?.name} />
          <Fact label="Journey" value={journey?.journey_code} />
          <Fact label="Position" value={journey?.position} />
          <Fact label="Department" value={journey?.department} />
          <Fact label="Joining" value={journey?.joining_date_label} />
          <Fact label="Manager" value={journey?.manager_name} />
          <Fact label="Buddy" value={journey?.buddy_name} />
          <Fact label="Probation" value={journey?.probation_label} />
          <Fact label="Tasks done" value={journey ? `${journey.task_completed} of ${journey.task_total}` : null} />
        </dl>
      </Panel>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-foreground">{value && String(value).trim() !== '' ? value : '—'}</dd>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Probation and confirmation
 * ------------------------------------------------------------------ */

export function ProbationTab({
  rows,
  pagination,
  summary,
  loading,
  error,
  saving,
  filters,
  options,
  onFilterChange,
  onDecide,
  onEditWindow,
  onRetry,
}: {
  rows: OnbProbation[]
  pagination: OnbPagination
  summary: ProbationSummary | null
  loading: boolean
  error: string | null
  saving: boolean
  filters: ProbationFilters
  options: OnbFilterOptions | null
  onFilterChange: (patch: Partial<ProbationFilters>) => void
  onDecide: (row: OnbProbation, decision: 'confirm' | 'extend' | 'terminate') => void
  onEditWindow: (row: OnbProbation) => void
  onRetry: () => void
}) {
  const sentence = probationSentence(summary)

  /** The counts as a quiet line of links: each one narrows the table to that decision. */
  const glance = summary
    ? [
        { key: 'all', value: String(summary.total), label: 'in total', decision: ALL },
        { key: 'pending', value: String(summary.pending), label: 'waiting for a decision', decision: 'pending' },
        { key: 'confirmed', value: String(summary.confirmed), label: 'confirmed', decision: 'confirmed' },
        { key: 'extended', value: String(summary.extended), label: 'extended', decision: 'extended' },
        { key: 'terminated', value: String(summary.terminated), label: 'terminated', decision: 'terminated' },
      ].map((item) => ({
        key: item.key,
        value: item.value,
        label: item.label,
        onSelect: () => onFilterChange({ confirmation_status: item.decision, page: 1 }),
      }))
    : []

  return (
    <div className="flex flex-col gap-4">
      {sentence ? (
        <p className="max-w-3xl text-base text-foreground" data-testid="probation-sentence">
          {sentence}
        </p>
      ) : (
        !error && <Skeleton className="h-5 w-2/3" />
      )}

      <Panel title="Probation and confirmation" description="Every hire with a probation window, across all journeys." testId="onboarding-probation">
        <DashboardFilters
          ariaLabel="Probation filters"
          search={{ value: filters.search ?? '', onSearch: (search) => onFilterChange({ search, page: 1 }), placeholder: 'Search hires', label: 'Search hires' }}
          fields={[
            selectField({
              key: 'decision',
              label: 'Decision',
              value: filters.confirmation_status,
              options: options?.confirmation_statuses ?? [],
              onChange: (confirmation_status) => onFilterChange({ confirmation_status, page: 1 }),
              empty: ALL,
            }),
          ]}
          more={[
            moreSelect({
              key: 'due',
              label: 'Due date',
              value: filters.due_in_days,
              options: DUE_IN_CHOICES,
              onChange: (due_in_days) => onFilterChange({ due_in_days, page: 1 }),
              empty: ALL,
              allLabel: 'Any due date',
            }),
          ]}
          canReset={countActive([filters.search, filters.confirmation_status, filters.due_in_days]) > 0}
          onReset={() => onFilterChange({ search: '', confirmation_status: ALL, due_in_days: ALL, page: 1 })}
        />

        <GlanceStrip items={glance} ariaLabel="Show hires by decision" />

        <div className="-mx-5 -mb-5 overflow-x-auto border-t border-border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5">Employee</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Joining</TableHead>
                <TableHead>Probation</TableHead>
                <TableHead>Days left</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead className="pr-5 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && <TableSkeleton columns={7} />}

              {!loading && error && (
                <TableMessageRow
                  colSpan={7}
                  tone="error"
                  title="Could not load probation records"
                  description={error}
                  action={
                    <Button variant="outline" size="sm" onClick={onRetry}>
                      Try again
                    </Button>
                  }
                />
              )}

              {!loading && !error && rows.length === 0 && (
                <TableMessageRow
                  colSpan={7}
                  title="No probation records"
                  description="A journey appears here once it has a probation window."
                />
              )}

              {!loading &&
                !error &&
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="py-3 pl-5">
                      <div className="flex items-center gap-2">
                        <Initials value={row.initials} />
                        <div className="flex flex-col">
                          <span className="text-sm text-foreground">{row.name}</span>
                          <span className="text-xs text-muted-foreground">{row.employee_no ?? row.journey_code}</span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="py-3 text-sm text-muted-foreground">{row.position ?? '—'}</TableCell>
                    <TableCell className="py-3 text-sm text-muted-foreground">{row.joining_date_label ?? '—'}</TableCell>
                    <TableCell className="py-3 text-sm text-muted-foreground">{row.probation_label ?? '—'}</TableCell>
                    <TableCell className="py-3 text-sm tabular-nums">
                      {row.days_remaining === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : row.days_remaining < 0 ? (
                        <StatusBadge variant="error" size="sm">
                          {days(Math.abs(row.days_remaining))} overdue
                        </StatusBadge>
                      ) : (
                        <span className="text-foreground">{row.days_remaining}</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3">
                      <StatusBadge variant={confirmationVariant(row.confirmation_status)} size="sm">
                        {row.confirmation_label}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="py-3 pr-5 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" disabled={saving} onClick={() => onEditWindow(row)}>
                          Window
                        </Button>
                        {row.confirmation_status !== 'confirmed' && row.confirmation_status !== 'terminated' && (
                          <>
                            <Button variant="outline" size="sm" disabled={saving} onClick={() => onDecide(row, 'confirm')}>
                              Confirm
                            </Button>
                            <Button variant="ghost" size="sm" disabled={saving} onClick={() => onDecide(row, 'extend')}>
                              Extend
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive"
                              disabled={saving}
                              onClick={() => onDecide(row, 'terminate')}
                            >
                              Terminate
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>

          <PaginationBar
            page={pagination.page}
            perPage={pagination.per_page}
            total={pagination.total}
            lastPage={pagination.last_page}
            onPageChange={(page) => onFilterChange({ page })}
            onPerPageChange={(per_page) => onFilterChange({ per_page, page: 1 })}
          />
        </div>
      </Panel>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Lifecycle timeline
 * ------------------------------------------------------------------ */

const TIMELINE_SOURCES: Array<{ value: TimelineSource; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'milestone', label: 'Milestones' },
  { value: 'activity', label: 'Activity' },
]

export function TimelineTab({
  journey,
  timeline,
  loading,
  error,
  onRetry,
  emptyState,
}: {
  journey: OnbJourney | null
  timeline: OnbTimeline | null
  loading: boolean
  error: string | null
  onRetry: () => void
  /** The one "choose a hire" state of the screen, shown instead of this tab while there is no hire. */
  emptyState: React.ReactNode
}) {
  const [source, setSource] = React.useState<TimelineSource>('all')

  if (!journey && !loading) return <>{emptyState}</>

  const months = timelineMonths(timeline, source)
  const state = loading ? 'loading' : error ? 'error' : months.length === 0 ? 'empty' : 'ready'

  return (
    <Panel
      title="Lifecycle timeline"
      description="Milestones and what was done on this journey, newest first, by month."
      state={state}
      errorText={error ?? undefined}
      onRetry={onRetry}
      emptyText={source === 'all' ? 'Nothing has happened on this journey yet.' : 'Nothing of this kind has happened on this journey yet.'}
      testId="onboarding-timeline"
    >
      <div className="flex flex-col gap-4">
        <DashboardFilters
          ariaLabel="Timeline view"
          fields={[]}
          canReset={false}
          onReset={() => undefined}
          trailing={<SegmentedControl options={TIMELINE_SOURCES} value={source} onChange={setSource} ariaLabel="Show on the timeline" />}
        />

        {months.map((month) => (
          <section key={month.key} aria-label={month.label} className="flex flex-col">
            <h3 className="pb-1 text-sm font-medium text-foreground">{month.label}</h3>
            <ol className="flex flex-col">
              {month.entries.map((entry) => (
                <li key={entry.id} className="grid grid-cols-1 gap-1 border-t border-border py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
                  <div className="flex flex-col">
                    <span className="text-xs text-foreground">{entry.date_label ?? entry.date}</span>
                    <span className="text-xs text-muted-foreground">{entry.source === 'milestone' ? 'Milestone' : 'Activity'}</span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{entry.title}</span>
                    {entry.detail && <span className="text-sm text-muted-foreground">{entry.detail}</span>}
                    {entry.actor && <span className="text-xs text-muted-foreground">by {entry.actor}</span>}
                    {entry.changes?.map((change) => (
                      <span key={change.field} className="text-xs text-muted-foreground">
                        {change.label}: {String(change.old ?? '—')} → {String(change.new ?? '—')}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Panel>
  )
}

/* ------------------------------------------------------------------ *
 * The five onboarding workstreams
 *
 * The cards on the Preboarding tab report task COUNTS - "3 of 4 done".
 * This is the evidence behind them: which laptop and its serial, which
 * policy version was signed, whether payroll can actually run.
 *
 * HR completes everything; `owner_label` on the seeded tasks names the
 * accountable team as information, so nothing here is gated on a role.
 * ------------------------------------------------------------------ */

/** The policies a new hire signs, and the version they are signing. These six are what the screen offers while the organisation's Document Library holds no policy (D8). */
const ONBOARDING_POLICIES: Array<{ key: string; title: string; version: string }> = [
  { key: 'handbook', title: 'Employee handbook', version: '1.0' },
  { key: 'code_of_conduct', title: 'Code of conduct', version: '1.0' },
  { key: 'it_acceptable_use', title: 'IT acceptable use policy', version: '1.0' },
  { key: 'data_protection', title: 'Data protection and confidentiality', version: '1.0' },
  { key: 'posh', title: 'Prevention of sexual harassment (POSH)', version: '1.0' },
  { key: 'leave_attendance', title: 'Leave and attendance policy', version: '1.0' },
]

/** A policy the Compliance step offers for acknowledgement. */
export interface OfferedPolicy {
  key: string
  title: string
  /** The version a person is told, or null when the policy has none (a library document with no version): nothing is said about a version then. */
  shownVersion: string | null
  /** The version the acknowledgement is recorded under. A policy with none is recorded under the server's own default, 1.0, so the signed mark finds it again. */
  version: string
}

/**
 * Which policies the Compliance step offers (D8): the organisation's own from the Document Library when it has at least one, otherwise the six fixed ones. Never both lists. A library
 * policy is acknowledged under the key `library_<document id>` and its current version, so a new version of the same document is a new thing to acknowledge, as "v1 signed is not v3 signed"
 * requires.
 */
export function offeredPolicies(library: OnbPolicyOption[] | null | undefined): OfferedPolicy[] {
  const own = (library ?? []).filter((policy) => policy && policy.id !== null && policy.id !== undefined)

  if (own.length === 0) {
    return ONBOARDING_POLICIES.map((policy) => ({ key: policy.key, title: policy.title, shownVersion: policy.version, version: policy.version }))
  }

  return own.map((policy) => {
    const given = policy.version === null || policy.version === undefined ? '' : String(policy.version).trim()
    return {
      key: `library_${policy.id}`,
      title: (policy.title ?? '').trim() || 'Untitled policy',
      shownVersion: given !== '' ? given : null,
      version: given !== '' ? given.slice(0, 20) : '1.0',
    }
  })
}

/** The nine payroll columns, in the order a finance team fills them. */
const PAYROLL_FIELDS: Array<{ name: string; label: string; hint?: string }> = [
  { name: 'bank_name', label: 'Bank name' },
  { name: 'branch_name', label: 'Branch' },
  { name: 'account_no', label: 'Account number' },
  { name: 'ifsc_code', label: 'IFSC code' },
  { name: 'pan_no', label: 'PAN', hint: 'ABCDE1234F' },
  { name: 'aadhar_no', label: 'Aadhaar', hint: '12 digits' },
  { name: 'uan_no', label: 'UAN', hint: '12 digits' },
  { name: 'pf_no', label: 'PF number' },
  { name: 'esic_no', label: 'ESIC number', hint: 'if applicable' },
]

const PAYROLL_FLAGS: Array<{ name: string; label: string }> = [
  { name: 'pf_deduction', label: 'Provident fund (PF)' },
  { name: 'tds_deduction', label: 'Tax deducted at source (TDS)' },
  { name: 'pt_deduction', label: 'Professional tax (PT)' },
]

const WORKSTREAM_COPY: Record<WorkstreamKey, { title: string; owner: string; blurb: string }> = {
  it: {
    title: 'IT Provisioning',
    owner: 'IT',
    blurb: 'Devices, accounts and access, recorded by serial number so they can be reclaimed at exit.',
  },
  payroll: {
    title: 'Payroll Setup',
    owner: 'Finance',
    blurb: 'Bank, PAN, Aadhaar and UAN. These write to the employee record the Directory reads.',
  },
  benefits: {
    title: 'Benefits Enrollment',
    owner: 'HR',
    blurb: 'Cover, policy number and nominee, recorded per benefit.',
  },
  compliance: {
    title: 'Compliance',
    owner: 'HR',
    blurb: 'Policy acknowledgements, stamped with the version signed - v1 signed is not v3 signed.',
  },
  learning: {
    title: 'Learning & Training',
    owner: 'Manager',
    blurb: "Assigned automatically from the hire's job role. Shown here; managed in Learning.",
  },
}

export type WorkstreamKey = 'it' | 'payroll' | 'benefits' | 'compliance' | 'learning'

/** What a workstream is called, who is accountable for it and what it records. */
export function workstreamCopy(key: WorkstreamKey) {
  return WORKSTREAM_COPY[key]
}

/** A labelled field, so the four capture forms stay visually identical. */
function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-foreground">
        {label}
        {hint && <span className="ml-1 text-muted-foreground">({hint})</span>}
      </span>
      {children}
    </label>
  )
}

function dash(value: string | null | undefined) {
  return value && String(value).trim() !== '' ? String(value) : '—'
}

export function WorkstreamPanel({
  panel,
  data,
  libraryPolicies,
  journeyId,
  saving,
  onIssueAsset,
  onReturnAsset,
  onEnrolBenefit,
  onAcknowledgePolicy,
  onSavePayroll,
  onOpenSalaryStructure,
}: {
  panel: WorkstreamKey
  data: OnbWorkstreamData
  /** The organisation's policies from the Document Library (`policies` of the filters); empty or absent: the six fixed policies. */
  libraryPolicies?: OnbPolicyOption[]
  journeyId: number
  saving: boolean
  onIssueAsset: (journeyId: number, payload: OnbAssetPayload) => void
  onReturnAsset: (assetId: number) => void
  onEnrolBenefit: (journeyId: number, payload: OnbBenefitPayload) => void
  onAcknowledgePolicy: (journeyId: number, payload: { policy_key: string; policy_title: string; policy_version: string }) => void
  onSavePayroll: (journeyId: number, payload: Record<string, string | boolean>) => void
  /** Present only when the signed-in person can open Payroll > Salary Structure in HRIT: the payroll step then offers the link. */
  onOpenSalaryStructure?: () => void
}) {
  const copy = WORKSTREAM_COPY[panel]

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {copy.blurb} Owner: {copy.owner}.
      </p>

      {panel === 'it' && (
        <AssetsPanel
          assets={data.assets}
          types={data.options.asset_types}
          journeyId={journeyId}
          saving={saving}
          onIssue={onIssueAsset}
          onReturn={onReturnAsset}
        />
      )}

      {panel === 'benefits' && (
        <BenefitsPanel
          benefits={data.benefits}
          types={data.options.benefit_types}
          journeyId={journeyId}
          saving={saving}
          onEnrol={onEnrolBenefit}
        />
      )}

      {panel === 'compliance' && (
        <CompliancePanel
          policies={data.policies}
          offered={offeredPolicies(libraryPolicies)}
          journeyId={journeyId}
          saving={saving}
          onAcknowledge={onAcknowledgePolicy}
        />
      )}

      {panel === 'payroll' && (
        /* Remounts when the saved values change, so the inputs re-seed from
           the server without an effect that writes state during render. */
        <PayrollPanel
          key={JSON.stringify(data.payroll.fields)}
          payroll={data.payroll}
          journeyId={journeyId}
          saving={saving}
          onSave={onSavePayroll}
          onOpenSalaryStructure={onOpenSalaryStructure}
        />
      )}

      {panel === 'learning' && <LearningPanel learning={data.learning} />}
    </div>
  )
}

/* ---- IT Provisioning ---------------------------------------------- */

function AssetsPanel({
  assets,
  types,
  journeyId,
  saving,
  onIssue,
  onReturn,
}: {
  assets: OnbWorkstreamData['assets']
  types: Record<string, string>
  journeyId: number
  saving: boolean
  onIssue: (journeyId: number, payload: OnbAssetPayload) => void
  onReturn: (assetId: number) => void
}) {
  const [assetType, setAssetType] = React.useState('laptop')
  const [makeModel, setMakeModel] = React.useState('')
  const [serialNo, setSerialNo] = React.useState('')
  const [issuedOn, setIssuedOn] = React.useState('')

  const typeOptions = Object.entries(types).map(([value, label]) => ({ value, label }))

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 rounded-md border border-border/60 bg-muted/20 p-3 md:grid-cols-5">
        <Field label="Asset">
          <Select size="sm" value={assetType} options={typeOptions} onChange={setAssetType} />
        </Field>
        <Field label="Make / model">
          <Input
            className="h-8 text-xs"
            value={makeModel}
            placeholder="ThinkPad T14"
            onChange={(event) => setMakeModel(event.target.value)}
          />
        </Field>
        <Field label="Serial number" hint="what makes this a register">
          <Input
            className="h-8 text-xs"
            value={serialNo}
            placeholder="SN-000000"
            onChange={(event) => setSerialNo(event.target.value)}
          />
        </Field>
        <Field label="Issued on">
          <DatePicker
            value={issuedOn || undefined}
            onChange={(value) => setIssuedOn(toIsoDate(value))}
          />
        </Field>
        <div className="flex items-end">
          <Button
            size="sm"
            className="h-8 w-full"
            disabled={saving || !assetType}
            onClick={() => {
              onIssue(journeyId, {
                asset_type: assetType,
                make_model: makeModel || undefined,
                serial_no: serialNo || undefined,
                issued_on: issuedOn || undefined,
              })
              setMakeModel('')
              setSerialNo('')
            }}
          >
            Issue asset
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs">Asset</TableHead>
            <TableHead className="text-xs">Make / model</TableHead>
            <TableHead className="text-xs">Serial</TableHead>
            <TableHead className="text-xs">Issued</TableHead>
            <TableHead className="text-xs">Status</TableHead>
            <TableHead className="w-20 text-right text-xs">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {assets.length === 0 && <TableMessageRow colSpan={6} title="Nothing issued to this hire yet." />}
          {assets.map((asset) => (
            <TableRow key={asset.id}>
              <TableCell className="text-xs font-medium">{asset.type_label}</TableCell>
              <TableCell className="text-xs">{dash(asset.make_model)}</TableCell>
              <TableCell className="font-mono text-xs">{dash(asset.serial_no)}</TableCell>
              <TableCell className="text-xs">{dash(asset.issued_on)}</TableCell>
              <TableCell>
                <StatusBadge variant={asset.status === 'issued' ? 'active' : 'inactive'}>{asset.status}</StatusBadge>
              </TableCell>
              <TableCell className="text-right">
                {asset.status === 'issued' ? (
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={saving} onClick={() => onReturn(asset.id)}>
                    <RotateCcw className="mr-1 size-3" />
                    Return
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">{dash(asset.returned_on)}</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/* ---- Benefits Enrollment ------------------------------------------ */

function BenefitsPanel({
  benefits,
  types,
  journeyId,
  saving,
  onEnrol,
}: {
  benefits: OnbWorkstreamData['benefits']
  types: Record<string, string>
  journeyId: number
  saving: boolean
  onEnrol: (journeyId: number, payload: OnbBenefitPayload) => void
}) {
  const [benefitType, setBenefitType] = React.useState('health')
  const [provider, setProvider] = React.useState('')
  const [policyNo, setPolicyNo] = React.useState('')
  const [coverage, setCoverage] = React.useState('')
  const [effectiveFrom, setEffectiveFrom] = React.useState('')
  const [nomineeName, setNomineeName] = React.useState('')
  const [nomineeRelation, setNomineeRelation] = React.useState('')

  const typeOptions = Object.entries(types).map(([value, label]) => ({ value, label }))

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 rounded-md border border-border/60 bg-muted/20 p-3 md:grid-cols-4">
        <Field label="Benefit">
          <Select size="sm" value={benefitType} options={typeOptions} onChange={setBenefitType} />
        </Field>
        <Field label="Provider">
          <Input className="h-8 text-xs" value={provider} onChange={(event) => setProvider(event.target.value)} />
        </Field>
        <Field label="Policy number">
          <Input className="h-8 text-xs" value={policyNo} onChange={(event) => setPolicyNo(event.target.value)} />
        </Field>
        <Field label="Coverage">
          <Input
            className="h-8 text-xs"
            inputMode="decimal"
            value={coverage}
            placeholder="500000"
            onChange={(event) => setCoverage(event.target.value)}
          />
        </Field>
        <Field label="Effective from">
          <DatePicker
            value={effectiveFrom || undefined}
            onChange={(value) => setEffectiveFrom(toIsoDate(value))}
          />
        </Field>
        <Field label="Nominee">
          <Input className="h-8 text-xs" value={nomineeName} onChange={(event) => setNomineeName(event.target.value)} />
        </Field>
        <Field label="Relationship">
          <Input
            className="h-8 text-xs"
            value={nomineeRelation}
            placeholder="Spouse"
            onChange={(event) => setNomineeRelation(event.target.value)}
          />
        </Field>
        <div className="flex items-end">
          <Button
            size="sm"
            className="h-8 w-full"
            disabled={saving || !benefitType}
            onClick={() => {
              onEnrol(journeyId, {
                benefit_type: benefitType,
                provider: provider || undefined,
                policy_no: policyNo || undefined,
                coverage_amount: coverage || undefined,
                effective_from: effectiveFrom || undefined,
                nominee_name: nomineeName || undefined,
                nominee_relation: nomineeRelation || undefined,
              })
              setProvider('')
              setPolicyNo('')
              setCoverage('')
              setNomineeName('')
              setNomineeRelation('')
            }}
          >
            Enrol
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs">Benefit</TableHead>
            <TableHead className="text-xs">Provider</TableHead>
            <TableHead className="text-xs">Policy</TableHead>
            <TableHead className="text-xs">Coverage</TableHead>
            <TableHead className="text-xs">Nominee</TableHead>
            <TableHead className="text-xs">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {benefits.length === 0 && <TableMessageRow colSpan={6} title="No benefits enrolled yet." />}
          {benefits.map((benefit) => (
            <TableRow key={benefit.id}>
              <TableCell className="text-xs font-medium">{benefit.type_label}</TableCell>
              <TableCell className="text-xs">{dash(benefit.provider)}</TableCell>
              <TableCell className="font-mono text-xs">{dash(benefit.policy_no)}</TableCell>
              <TableCell className="text-xs">{dash(benefit.coverage_amount)}</TableCell>
              <TableCell className="text-xs">
                {dash(benefit.nominee_name)}
                {benefit.nominee_relation && (
                  <span className="ml-1 text-muted-foreground">({benefit.nominee_relation})</span>
                )}
              </TableCell>
              <TableCell>
                <StatusBadge variant={benefit.status === 'enrolled' ? 'success' : 'pending'}>
                  {benefit.status}
                </StatusBadge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/* ---- Compliance ---------------------------------------------------- */

function CompliancePanel({
  policies,
  offered,
  journeyId,
  saving,
  onAcknowledge,
}: {
  policies: OnbWorkstreamData['policies']
  /** The policies on offer: the organisation's own from the Document Library, or the six fixed ones (see offeredPolicies). */
  offered: OfferedPolicy[]
  journeyId: number
  saving: boolean
  onAcknowledge: (journeyId: number, payload: { policy_key: string; policy_title: string; policy_version: string }) => void
}) {
  /*
   * Signed is signed FOR A VERSION. Looking the acknowledgement up by key
   * alone would show a re-issued handbook as already signed, which is the
   * failure the version column exists to prevent.
   */
  const signed = new Map(policies.map((row) => [`${row.policy_key}@${row.policy_version}`, row]))

  return (
    <div className="flex flex-col gap-2">
      {offered.map((policy) => {
        const ack = signed.get(`${policy.key}@${policy.version}`)
        // A version is told only when the policy has one; the signing date only once it is signed.
        const detail = [policy.shownVersion ? `Version ${policy.shownVersion}` : null, ack?.acknowledged_at ? `signed ${ack.acknowledged_at}` : null].filter(Boolean).join(' · ')
        return (
          <div
            key={policy.key}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              {ack ? (
                <CheckCircle2 className="size-4 shrink-0 text-success" />
              ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground/50" />
              )}
              <div className="flex min-w-0 flex-col">
                <span className="text-xs font-medium text-foreground">{policy.title}</span>
                {detail !== '' && <span className="text-xs text-muted-foreground">{detail}</span>}
              </div>
            </div>
            {ack ? (
              <StatusBadge variant="success">Acknowledged</StatusBadge>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={saving}
                onClick={() =>
                  onAcknowledge(journeyId, {
                    policy_key: policy.key,
                    policy_title: policy.title,
                    policy_version: policy.version,
                  })
                }
              >
                <ShieldCheck className="mr-1 size-3" />
                Record acknowledgement
              </Button>
            )}
          </div>
        )
      })}

      {/* Acknowledgements of versions no longer offered above still happened,
          and hiding them would lose the audit trail. */}
      {policies
        .filter((row) => !offered.some((p) => p.key === row.policy_key && p.version === row.policy_version))
        .map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-2 rounded-md border border-dashed border-border/60 px-3 py-2"
          >
            <span className="text-xs text-muted-foreground">
              {row.policy_title || row.policy_key} · v{row.policy_version}
            </span>
            <span className="text-xs text-muted-foreground">{dash(row.acknowledged_at)}</span>
          </div>
        ))}
    </div>
  )
}

/* ---- Payroll Setup -------------------------------------------------- */

/**
 * What a deduction column says, as HRIT reads it: 'Y', 'N', or null when it says neither. HRIT's own words are Y and N; the screen used to write 1 and 0 and older rows still hold them,
 * and a column may hold 'yes' or 'true' in any case. All of them are read the same way, so a person set up here is never shown as "not eligible" for what a plain 1 meant.
 */
export function flagState(raw: unknown): 'Y' | 'N' | null {
  const text = String(raw ?? '').trim().toLowerCase()
  if (['y', '1', 'true', 'yes'].includes(text)) return 'Y'
  if (['n', '0', 'false', 'no'].includes(text)) return 'N'
  return null
}

/** The sentence about the salary structure: whether HRIT holds one for the person. Said only when the server sent the fact. */
export function salaryStructureSentence(structure: OnbSalaryStructure | null | undefined): string | null {
  if (!structure) return null
  return structure.exists
    ? `Salary structure: set${structure.latest_year ? ` for ${structure.latest_year}` : ''}.`
    : 'Salary structure: not set. The pay heads are set in HRIT, not here.'
}

function SalaryStructureFact({ structure, onOpen }: { structure: OnbSalaryStructure | null | undefined; onOpen?: () => void }) {
  const sentence = salaryStructureSentence(structure)
  if (!sentence && !onOpen) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-sm text-foreground">{sentence ?? 'The pay heads are set in HRIT, not here.'}</p>
      {onOpen && (
        <Button variant="outline" size="sm" onClick={onOpen}>
          Open salary structure
        </Button>
      )}
    </div>
  )
}

function PayrollPanel({
  payroll,
  journeyId,
  saving,
  onSave,
  onOpenSalaryStructure,
}: {
  payroll: OnbWorkstreamData['payroll']
  journeyId: number
  saving: boolean
  onSave: (journeyId: number, payload: Record<string, string | boolean>) => void
  onOpenSalaryStructure?: () => void
}) {
  const seed = payroll.fields ?? {}
  const seeded = (name: string) => String(seed[name] ?? '')
  /* The deduction flags are 'Y' or 'N' (HRIT's words); an older server may still send 1 / 0. */
  const seededFlag = (name: string) => flagState(seed[name]) === 'Y'

  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(PAYROLL_FIELDS.map((field) => [field.name, seeded(field.name)])),
  )
  const [flags, setFlags] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(PAYROLL_FLAGS.map((flag) => [flag.name, seededFlag(flag.name)])),
  )

  const set = (name: string, value: string) => setValues((current) => ({ ...current, [name]: value }))

  /*
   * Only what CHANGED is sent, so an untouched field cannot blank a value
   * captured elsewhere - the Employee Directory writes these same columns.
   */
  const changes: Record<string, string | boolean> = {}
  for (const field of PAYROLL_FIELDS) {
    const next = (values[field.name] ?? '').trim()
    if (next !== seeded(field.name)) changes[field.name] = next
  }
  for (const flag of PAYROLL_FLAGS) {
    const next = flags[flag.name] ?? false
    if (next !== seededFlag(flag.name)) changes[flag.name] = next
  }
  const dirty = Object.keys(changes).length > 0

  /** What a flag says in words: ticked is Eligible; unticked is Not eligible once somebody said so (or is about to), and Not set while the column says nothing. */
  const flagWord = (name: string) => {
    if (flags[name]) return 'Eligible'
    return flagState(seed[name]) === null ? 'Not set' : 'Not eligible'
  }

  const employeeId = payroll.employee_id
  const missing = (payroll.missing ?? []).map((name) => PAYROLL_FIELDS.find((field) => field.name === name)?.label ?? name)

  return (
    <div className="flex flex-col gap-4">
      {payroll.employee_id ? (
        <p className={cn('rounded-lg border bg-card px-4 py-3 text-sm text-foreground', payroll.complete ? 'border-border' : 'border-warning/40')}>
          {payroll.complete
            ? 'Payroll can run for this hire: bank, account, IFSC and PAN are all recorded.'
            : `Payroll cannot run yet - still missing ${missing.join(', ')}.`}
        </p>
      ) : (
        <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          This journey has no employee record yet, so payroll details have nowhere to be written. Convert the offer
          first.
        </p>
      )}

      {employeeId ? (
        <>
          {/* What the person was hired on (HR only; it draws nothing for anybody else, and nothing when the person was not hired through an offer), then whether HRIT holds the pay heads. */}
          <EmployeeHireTerms employeeId={employeeId} framed />
          <SalaryStructureFact structure={payroll.salary_structure} onOpen={onOpenSalaryStructure} />
        </>
      ) : null}

      <div className="grid gap-3 md:grid-cols-3">
        {PAYROLL_FIELDS.map((field) => (
          <Field key={field.name} label={field.label} hint={field.hint}>
            <Input
              value={values[field.name] ?? ''}
              disabled={!payroll.employee_id}
              onChange={(event) => set(field.name, event.target.value)}
            />
          </Field>
        ))}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm text-foreground">Deductions</legend>
        <p className="text-xs text-muted-foreground">Payroll deducts only for a person marked Eligible. These are the flags HRIT reads.</p>
        {PAYROLL_FLAGS.map((flag) => (
          <label key={flag.name} className="flex min-h-6 items-center justify-between gap-3 text-sm text-foreground">
            <span className="flex items-center gap-2">
              <Checkbox
                checked={flags[flag.name] ?? false}
                disabled={!payroll.employee_id}
                onCheckedChange={(checked) => setFlags((current) => ({ ...current, [flag.name]: checked === true }))}
              />
              {flag.label}
            </span>
            <span className="text-xs text-muted-foreground">{flagWord(flag.name)}</span>
          </label>
        ))}
      </fieldset>

      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={saving || !payroll.employee_id || !dirty}
          onClick={() => onSave(journeyId, changes)}
        >
          {dirty ? `Save ${Object.keys(changes).length} change${Object.keys(changes).length === 1 ? '' : 's'}` : 'Saved'}
        </Button>
      </div>
    </div>
  )
}

/* ---- Learning & Training -------------------------------------------- */

function LearningPanel({ learning }: { learning: OnbWorkstreamData['learning'] }) {
  return (
    <div className="flex flex-col gap-3">
      {/* READ-ONLY on purpose. A second list of "what this person must learn"
          would drift from the role mapping that produced the first one. */}
      <div className="flex items-center gap-3 rounded-md bg-muted/30 px-3 py-2">
        <BookOpen className="size-4 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">
          {learning.total === 0
            ? "No courses assigned yet. They are assigned automatically from the hire's job role once it is set."
            : `${learning.completed} of ${learning.total} assigned course${learning.total === 1 ? '' : 's'} completed.`}
        </span>
      </div>

      {learning.courses.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Course</TableHead>
              <TableHead className="w-32 text-xs">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {learning.courses.map((course) => (
              <TableRow key={course.id}>
                <TableCell className="text-xs">{course.course}</TableCell>
                <TableCell>
                  <StatusBadge variant={course.status.toLowerCase() === 'completed' ? 'success' : 'processing'}>
                    {course.status}
                  </StatusBadge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
