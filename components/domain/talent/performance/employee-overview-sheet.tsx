'use client'

/**
 * The Employee Overview, as a sheet on the right (UI rework of 25 Dec 2026, track T3a; it was a side column that opened on its own).
 *
 * It opens only when somebody clicks a row name or a board card, and closes with its X, Escape or a click outside. Every field is real: the employee bundle, the 5-step stepper, the ratings,
 * the details grid and the Team Comparison all come from GET /performance/reviews/{id} and GET /performance/team-comparison. The tabs (Overview / Goals / Reviews / Compensation / Documents /
 * Why) use explicit id constants - deriving ids from the visible labels is what silently broke two sibling screens' tabs. Advance, remind and note sit in a footer that stays in view.
 */

import * as React from 'react'
import { Calendar, Check, Clock, Edit2, Lock, UserCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useCycleRatingScale } from '@/hooks/use-performance'
import { cn } from '@/lib/utils'
import type {
  PerfAttachment,
  PerfCompensation,
  PerfGoal,
  PerfNote,
  PerfReviewDetail,
  ReviewUpdatePayload,
  TeamComparison,
} from '@/services/talent/performance'

import {
  RatingCell,
  StatusBadge,
  decisionStatusVariant,
  formatMoney,
  formatPct,
  goalStatusVariant,
  reviewStatusVariant,
  stageVariant,
} from './performance-shared'
import { PerformanceReviewExplain } from './performance-review-explain'

/** Explicit ids - never derived from the labels. */
export const OVERVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'goals', label: 'Goals' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'compensation', label: 'Compensation' },
  { id: 'docs', label: 'Documents' },
  { id: 'explain', label: 'Why' },
] as const

export type OverviewTabId = (typeof OVERVIEW_TABS)[number]['id']

/** One sentence that answers "where does this review stand": the stage, the rating and the due date, in the review's own words. */
export function overviewStatusLine(detail: Pick<PerfReviewDetail, 'employee' | 'stage_label' | 'overall_rating' | 'overall_rating_label' | 'due_label' | 'is_overdue' | 'manager'>): string {
  const rating = detail.overall_rating === null
    ? 'not rated yet'
    : `rated ${detail.overall_rating}${detail.overall_rating_label ? ` (${detail.overall_rating_label})` : ''}`
  const due = detail.due_label ? `due ${detail.due_label}${detail.is_overdue ? ' and overdue' : ''}` : 'with no due date'
  const manager = detail.manager ? ` Manager: ${detail.manager}.` : ' No manager is assigned.'
  return `${detail.employee.name} is at ${detail.stage_label ?? 'an unknown stage'}, ${rating}, ${due}.${manager}`
}

interface EmployeeOverviewSheetProps {
  open: boolean
  detail: PerfReviewDetail | null
  team: TeamComparison | null
  loading: boolean
  error: string | null
  activeTab: OverviewTabId
  onTabChange: (tab: OverviewTabId) => void
  onClose: () => void
  /** Gives focus back to the row or card that opened the sheet. */
  onCloseAutoFocus: (event: Event) => void
  /** Panel-scoped data, fetched by the parent when the matching tab opens. */
  goals: PerfGoal[]
  goalsLoading: boolean
  compensation: PerfCompensation[]
  compensationLoading: boolean
  attachments: PerfAttachment[]
  attachmentsLoading: boolean
  notes: PerfNote[]
  onSendReminder: () => void
  onAddNote: (body: string) => void
  onAdvanceStage: () => void
  onOpenTeamDetails: () => void
  onSelectReview: (reviewId: number) => void
  /**
   * Record the ratings and comments for this review. PUT /performance/reviews/{id} has had a full validator, a service method and a hook since the module was built, and no component
   * called it until this panel did - so the only way a rating ever reached the database was the calibration grid.
   */
  onSaveRatings: (payload: ReviewUpdatePayload) => Promise<unknown>
  saving: boolean
  /** The review's cycle is closed: nothing in it can be changed, so every button that would change it is switched off and says why. */
  locked?: boolean
}

export function EmployeeOverviewSheet({
  open,
  detail,
  team,
  loading,
  error,
  activeTab,
  onTabChange,
  onClose,
  onCloseAutoFocus,
  goals,
  goalsLoading,
  compensation,
  compensationLoading,
  attachments,
  attachmentsLoading,
  notes,
  onSendReminder,
  onAddNote,
  onAdvanceStage,
  onOpenTeamDetails,
  onSelectReview,
  onSaveRatings,
  saving,
  locked = false,
}: EmployeeOverviewSheetProps) {
  const [noteDraft, setNoteDraft] = React.useState('')
  const [noteOpen, setNoteOpen] = React.useState(false)
  const lockedWhy = 'This review cycle is closed. Reopen it to make changes.'
  const canAdvance = Boolean(detail) && detail?.stage !== 'completed'
  // From the click until the review has arrived the sheet is already open, saying it is loading (the review is read one tick after the click).
  const busy = loading || (open && !detail && !error)

  return (
    <Sheet open={open} onOpenChange={(value) => { if (!value) onClose() }}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-xl" data-testid="employee-overview">
        {busy && (
          <div className="flex flex-col gap-4 p-6" role="status" aria-label="Loading the employee overview">
            <SheetTitle className="sr-only">Employee overview</SheetTitle>
            <SheetDescription className="sr-only">Loading the review</SheetDescription>
            <div className="flex items-start gap-3">
              <Skeleton className="size-12 rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
            </div>
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {!busy && error && (
          <div className="flex flex-col items-start gap-3 p-6">
            <SheetTitle className="text-lg font-medium">Employee overview</SheetTitle>
            <SheetDescription className="sr-only">The review could not be loaded</SheetDescription>
            <p className="text-sm text-foreground" role="alert">{error}</p>
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        )}

        {!busy && !error && detail && (
          <>
            <SheetHeader className="mb-0 gap-3 px-6 pb-3 pt-6">
              <div className="flex items-start gap-3 pr-8">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-base text-muted-foreground">
                  {detail.employee.initials}
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <SheetTitle className="truncate text-lg font-medium">{detail.employee.name}</SheetTitle>
                  <SheetDescription>
                    {detail.employee.employee_no ?? 'No employee number'}
                    {' · '}
                    {[detail.jobrole ?? 'Role not mapped', detail.department ?? 'No department', detail.employee.location].filter(Boolean).join(' - ')}
                  </SheetDescription>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <StatusBadge variant={stageVariant(detail.stage)} size="sm">{detail.stage_label}</StatusBadge>
                    {detail.overall_rating !== null && <RatingCell rating={detail.overall_rating} label={detail.overall_rating_label} />}
                  </div>
                </div>
              </div>
              <p className="text-sm text-foreground" data-testid="overview-status-line">{overviewStatusLine(detail)}</p>
              {locked && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="size-3.5" aria-hidden="true" /> {lockedWhy}
                </p>
              )}

              <div role="tablist" aria-label="Employee overview sections" className="flex items-center gap-4 overflow-x-auto border-b border-border custom-scrollbar">
                {OVERVIEW_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => onTabChange(tab.id)}
                    className={cn(
                      'flex min-h-8 shrink-0 items-center gap-1 pb-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      activeTab === tab.id ? 'border-b-2 border-primary font-medium text-primary' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {tab.label}
                    {tab.id === 'goals' && detail.counts.goals > 0 && ` (${detail.counts.goals})`}
                    {tab.id === 'docs' && detail.counts.documents > 0 && ` (${detail.counts.documents})`}
                    {tab.id === 'reviews' && detail.counts.reviews > 0 && ` (${detail.counts.reviews})`}
                  </button>
                ))}
              </div>
            </SheetHeader>

            <div role="tabpanel" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-4 custom-scrollbar">
              {activeTab === 'overview' && (
                <OverviewTab
                  detail={detail}
                  team={team}
                  saving={saving}
                  locked={locked}
                  lockedWhy={lockedWhy}
                  onSaveRatings={onSaveRatings}
                  onOpenTeamDetails={onOpenTeamDetails}
                  notes={notes}
                />
              )}

              {activeTab === 'goals' && <GoalsPanel goals={goals} loading={goalsLoading} />}

              {activeTab === 'reviews' && (
                <div className="flex flex-col gap-2">
                  {detail.review_history.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">No review history yet.</p>
                  ) : (
                    detail.review_history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectReview(item.id)}
                        className={cn(
                          'flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          item.is_current && 'border-primary/40 bg-card',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm text-foreground">{item.cycle ?? 'Cycle'}</span>
                          <StatusBadge variant={stageVariant(item.stage)} size="sm">{item.stage_label}</StatusBadge>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <RatingCell rating={item.overall_rating} label={item.overall_rating_label} />
                          <span className="text-xs text-muted-foreground">{item.due_label ?? '—'}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'compensation' && <CompensationPanel revisions={compensation} loading={compensationLoading} />}

              {activeTab === 'docs' && <DocsPanel attachments={attachments} loading={attachmentsLoading} />}

              {activeTab === 'explain' && <PerformanceReviewExplain reviewId={detail.id} />}
            </div>

            <SheetFooter className="mt-0 flex-col gap-2 border-t border-border bg-card px-6 py-3 sm:flex-col sm:justify-start">
              {noteOpen && (
                <div className="flex flex-col gap-2">
                  <Textarea
                    value={noteDraft}
                    onChange={(event) => setNoteDraft(event.target.value)}
                    placeholder="Add an HR note on this review…"
                    aria-label="HR note on this review"
                    rows={3}
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setNoteOpen(false)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      disabled={saving || locked || !noteDraft.trim()}
                      onClick={() => {
                        const body = noteDraft.trim()
                        if (!body) return
                        onAddNote(body)
                        setNoteDraft('')
                        setNoteOpen(false)
                      }}
                    >
                      Save note
                    </Button>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={!canAdvance || saving || locked} title={locked ? lockedWhy : undefined} onClick={onAdvanceStage}>
                  Advance stage
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving || locked}
                  title={locked ? lockedWhy : 'Record a reminder activity on this review'}
                  onClick={onSendReminder}
                >
                  Record reminder
                </Button>
                <Button variant="outline" size="sm" disabled={locked} title={locked ? lockedWhy : undefined} aria-expanded={noteOpen} onClick={() => setNoteOpen((value) => !value)}>
                  Add note
                </Button>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */

function OverviewTab({
  detail,
  team,
  saving,
  locked,
  lockedWhy,
  onSaveRatings,
  onOpenTeamDetails,
  notes,
}: {
  detail: PerfReviewDetail
  team: TeamComparison | null
  saving: boolean
  locked: boolean
  lockedWhy: string
  onSaveRatings: (payload: ReviewUpdatePayload) => Promise<unknown>
  onOpenTeamDetails: () => void
  notes: PerfNote[]
}) {
  // The points this review's cycle is rated on: the boxes, the dot beside a rating and the team bar stop at it. The words of a rating come from the server, next to the rating.
  const scaleMax = useCycleRatingScale(detail.cycle_id)

  // Progress along the stepper track: the share of stages already cleared.
  const completedSteps = detail.steps.filter((step) => step.status === 'completed').length
  const trackPct = detail.steps.length > 1 ? (completedSteps / (detail.steps.length - 1)) * 100 : 0

  return (
    <div className="flex flex-col gap-4">
      <h4 className="text-sm font-medium text-foreground">Review cycle progress</h4>

      {/* Stepper */}
      <div className="relative mb-2 flex items-start justify-between px-2">
        <div className="absolute left-6 right-6 top-3 z-0 h-[2px] bg-border">
          <div className="h-full bg-primary transition-all" style={{ width: `${trackPct}%` }} />
        </div>

        {detail.steps.map((step) => (
          <div key={step.key} className="z-10 flex w-16 flex-col items-center gap-2" title={step.due_label ?? ''}>
            <div
              className={cn(
                'flex size-6 items-center justify-center rounded-full border-2 bg-background text-xs',
                step.status === 'completed'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : step.status === 'current'
                    ? 'border-primary text-primary'
                    : 'border-muted bg-muted text-muted-foreground',
              )}
            >
              {step.status === 'completed' ? <Check className="size-3" aria-hidden="true" /> : step.step}
            </div>
            <span className={cn('text-center text-xs leading-tight', step.status === 'current' ? 'font-medium text-primary' : 'text-muted-foreground')}>
              {step.label}
              {step.status === 'current' && <span className="sr-only"> (current stage)</span>}
            </span>
          </div>
        ))}
      </div>

      {/* Ratings */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 rounded-lg border bg-card p-3">
          <span className="text-xs text-muted-foreground">Overall rating {detail.is_draft && '(draft)'}</span>
          <div className="mt-1 border-t border-dashed pt-2">
            {detail.overall_rating === null ? (
              <span className="text-sm text-foreground">Not yet rated</span>
            ) : (
              <RatingCell rating={detail.overall_rating} label={detail.overall_rating_label} scaleMax={scaleMax} />
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border bg-card p-3">
          <span className="text-xs text-muted-foreground">Potential rating {detail.is_draft && '(draft)'}</span>
          <div className="mt-1 border-t border-dashed pt-2">
            {detail.potential_rating === null ? (
              <span className="text-sm text-foreground">Not yet rated</span>
            ) : (
              <RatingCell rating={detail.potential_rating} label={detail.potential_rating_label} scaleMax={scaleMax} />
            )}
          </div>
        </div>
      </div>

      <RatingEditor detail={detail} scaleMax={scaleMax} onSave={onSaveRatings} saving={saving} locked={locked} lockedWhy={lockedWhy} />

      {/* Details */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 text-sm">
        <Detail icon={<Calendar className="size-3.5" aria-hidden="true" />} label="Due date">
          <span className={cn(detail.is_overdue ? 'text-destructive' : 'text-foreground')}>
            {detail.due_label ?? '—'}
            {detail.is_overdue && ' (overdue)'}
          </span>
        </Detail>

        <Detail icon={<UserCheck className="size-3.5" aria-hidden="true" />} label="Manager">
          {detail.manager ? (
            <span className="flex items-center gap-1.5">
              <span className="flex size-5 items-center justify-center rounded-full bg-muted text-xs">{detail.manager_initials}</span>
              <span className="text-foreground">{detail.manager}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Not assigned</span>
          )}
        </Detail>

        <Detail icon={<Clock className="size-3.5" aria-hidden="true" />} label="Status">
          <StatusBadge variant={reviewStatusVariant(detail.status)} size="sm">
            {detail.status_label}
          </StatusBadge>
        </Detail>

        <Detail icon={<Edit2 className="size-3.5" aria-hidden="true" />} label="Last updated">
          <span className="text-foreground">
            {detail.updated_label ?? '—'}
            {detail.updated_by ? ` by ${detail.updated_by}` : ''}
          </span>
        </Detail>
      </dl>

      {notes.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <h4 className="text-sm font-medium text-foreground">Recent notes</h4>
          {notes.slice(0, 3).map((note) => (
            <div key={note.id} className="rounded-lg border bg-background p-2.5">
              <p className="text-sm text-foreground">{note.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {note.author_name} · {note.created_label}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Team comparison */}
      <div className="flex flex-col gap-3 border-t pt-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium text-foreground">Team comparison{team?.department ? ` (${team.department})` : ''}</h4>
          <button
            type="button"
            onClick={onOpenTeamDetails}
            className="inline-flex min-h-6 shrink-0 items-center rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View rating distribution
          </button>
        </div>

        {!team ? (
          <p className="text-sm text-muted-foreground">No department comparison available for this employee&apos;s cycle.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Average rating</span>
              <span className="flex items-baseline gap-1 text-base text-foreground">
                {team.average_rating ?? '—'}
                {team.average_label && <span className="text-xs text-muted-foreground">({team.average_label})</span>}
              </span>
              <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${Math.min(100, ((team.average_rating ?? 0) / scaleMax) * 100)}%` }} />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Top performers</span>
              <span className="text-base text-foreground">{team.top_performer_pct}%</span>
              <span className="text-xs text-muted-foreground">{team.top_performers} of {team.rated_count} rated</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Low performers</span>
              <span className="text-base text-foreground">{team.low_performer_pct}%</span>
              <span className="text-xs text-muted-foreground">
                Calibration: {team.calibration ? team.calibration.status_label : 'not scheduled'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon} {label}
      </dt>
      <dd className="pl-5">{children}</dd>
    </div>
  )
}

function GoalsPanel({ goals, loading }: { goals: PerfGoal[]; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  if (goals.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No goals set for this cycle yet.</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {goals.map((goal) => (
        <div key={goal.id} className="flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm text-foreground">{goal.title}</span>
            <StatusBadge variant={goalStatusVariant(goal.status)} size="sm">
              {goal.status_label}
            </StatusBadge>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {goal.category_label} · {formatPct(goal.weightage)} weight
            </span>
            <span>{goal.due_label ?? '—'}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${goal.progress}%` }} />
            </div>
            <span className="text-xs text-foreground">{goal.progress}%</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function CompensationPanel({ revisions, loading }: { revisions: PerfCompensation[]; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }

  if (revisions.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No compensation revisions on record.</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {revisions.map((revision) => (
        <div key={revision.id} className="flex flex-col gap-1.5 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-foreground">{revision.revision_type_label}</span>
            <StatusBadge variant={decisionStatusVariant(revision.status)} size="sm">
              {revision.status_label}
            </StatusBadge>
          </div>
          <div className="flex items-baseline gap-2 text-sm">
            <span className="text-muted-foreground">{formatMoney(revision.current_ctc, revision.currency)}</span>
            <span className="text-muted-foreground">→</span>
            <span className="font-medium text-foreground">{formatMoney(revision.proposed_ctc, revision.currency)}</span>
            {revision.increment_pct !== null && <span className="text-xs text-success">+{formatPct(revision.increment_pct)}</span>}
          </div>
          <span className="text-xs text-muted-foreground">
            {revision.cycle ?? 'No cycle'} · effective {revision.effective_label ?? '—'}
          </span>
        </div>
      ))}
    </div>
  )
}

function DocsPanel({ attachments, loading }: { attachments: PerfAttachment[]; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }

  if (attachments.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">No documents attached to this review.</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {attachments.map((attachment) => (
        <div key={attachment.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm text-foreground">{attachment.title ?? attachment.file_name}</span>
            <span className="text-xs text-muted-foreground">
              {attachment.document_type_label}
              {attachment.file_size_label ? ` · ${attachment.file_size_label}` : ''}
            </span>
          </div>
          {attachment.url ? (
            <a
              href={attachment.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-6 shrink-0 items-center rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open
            </a>
          ) : (
            <span className="shrink-0 text-xs text-muted-foreground">No file</span>
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * Record the ratings and comments for a review.
 *
 * WHY THE INPUTS STOP AT THE CYCLE'S SCALE: every review cycle is rated on its own scale of 3 to 10 points (5 until the cycle says otherwise), and the server words a rating by that
 * scale. This form offers 1 up to the cycle's own number, so the screen will not be the thing that creates a rating outside it (audit finding F-62); the server refuses one in plain
 * words as well, and that sentence is shown here. The five words under the boxes are written out only for a 5-point cycle, where they are the words the server uses. For any other scale
 * the words come from the server, next to each rating once it is saved: nothing here maps a rating to a word.
 *
 * Collapsed by default: the panel looked a certain way before this existed and should keep looking that way until somebody chooses to rate.
 */
function RatingEditor({
  detail,
  scaleMax,
  onSave,
  saving,
  locked,
  lockedWhy,
}: {
  detail: PerfReviewDetail
  /** The points this review's cycle is rated on. */
  scaleMax: number
  onSave: (payload: ReviewUpdatePayload) => Promise<unknown>
  saving: boolean
  locked: boolean
  lockedWhy: string
}) {
  const [open, setOpen] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState({
    self_rating: detail.self_rating?.toString() ?? '',
    manager_rating: detail.manager_rating?.toString() ?? '',
    overall_rating: detail.overall_rating?.toString() ?? '',
    potential_rating: detail.potential_rating?.toString() ?? '',
    self_comments: detail.self_comments ?? '',
    manager_comments: detail.manager_comments ?? '',
  })

  const set = (key: keyof typeof draft, value: string) => setDraft((prev) => ({ ...prev, [key]: value }))

  /** Blank means "leave it alone", not zero. */
  function ratingOrNull(raw: string): number | null | undefined {
    const trimmed = raw.trim()
    if (trimmed === '') return undefined
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : undefined
  }

  function invalid(): string | null {
    for (const key of ['self_rating', 'manager_rating', 'overall_rating', 'potential_rating'] as const) {
      const trimmed = draft[key].trim()
      if (trimmed === '') continue
      const n = Number(trimmed)
      if (!Number.isFinite(n)) return 'Ratings must be numbers.'
      if (n < 1 || n > scaleMax) return `Ratings run from 1 to ${scaleMax}.`
    }
    return null
  }

  async function submit() {
    const problem = invalid()
    if (problem) {
      setError(problem)
      return
    }
    setError(null)

    // Only what changed. Sending the whole shape would overwrite a field another
    // person edited between this panel opening and Save being pressed.
    const payload: ReviewUpdatePayload = {}
    const self = ratingOrNull(draft.self_rating)
    const manager = ratingOrNull(draft.manager_rating)
    const overall = ratingOrNull(draft.overall_rating)
    const potential = ratingOrNull(draft.potential_rating)

    if (self !== undefined && self !== detail.self_rating) payload.self_rating = self
    if (manager !== undefined && manager !== detail.manager_rating) payload.manager_rating = manager
    if (overall !== undefined && overall !== detail.overall_rating) payload.overall_rating = overall
    if (potential !== undefined && potential !== detail.potential_rating) payload.potential_rating = potential
    if (draft.self_comments !== (detail.self_comments ?? '')) payload.self_comments = draft.self_comments
    if (draft.manager_comments !== (detail.manager_comments ?? '')) payload.manager_comments = draft.manager_comments

    if (Object.keys(payload).length === 0) {
      setError('Nothing has changed yet.')
      return
    }

    try {
      await onSave(payload)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The ratings could not be saved.')
    }
  }

  if (!open) {
    return (
      <Button variant="outline" size="sm" className="w-full" disabled={locked} title={locked ? lockedWhy : undefined} onClick={() => setOpen(true)}>
        <Edit2 className="mr-1.5 size-3.5" aria-hidden="true" />
        Record ratings
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <span className="text-sm font-medium text-foreground">Record ratings</span>

      {/* Inside the panel, above the fields. Never a toast. */}
      {error && (
        <div className="rounded-md border border-destructive/40 bg-card px-2.5 py-1.5 text-sm text-foreground" role="alert">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <RatingField label="Self" max={scaleMax} value={draft.self_rating} onChange={(v) => set('self_rating', v)} />
        <RatingField label="Manager" max={scaleMax} value={draft.manager_rating} onChange={(v) => set('manager_rating', v)} />
        <RatingField label="Overall" max={scaleMax} value={draft.overall_rating} onChange={(v) => set('overall_rating', v)} />
        <RatingField label="Potential" max={scaleMax} value={draft.potential_rating} onChange={(v) => set('potential_rating', v)} />
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        {scaleMax === 5
          ? '1 Below Expectations · 2 Needs Improvement · 3 Meets · 4 Exceeds · 5 Outstanding. '
          : `Ratings run from 1 to ${scaleMax} on this cycle. `}
        Leave a box empty to leave that rating unchanged.
      </p>

      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Employee comments</span>
        <Textarea
          rows={2}
          value={draft.self_comments}
          onChange={(e) => set('self_comments', e.target.value)}
          aria-label="Employee comments"
          placeholder="What the employee said about their own performance."
        />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Manager comments</span>
        <Textarea
          rows={2}
          value={draft.manager_comments}
          onChange={(e) => set('manager_comments', e.target.value)}
          aria-label="Manager comments"
          placeholder="What the manager observed."
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => { setOpen(false); setError(null) }} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => void submit()} disabled={saving}>
          {saving ? 'Saving…' : 'Save ratings'}
        </Button>
      </div>
    </div>
  )
}

function RatingField({ label, max, value, onChange }: { label: string; max: number; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <input
        type="number"
        min={1}
        max={max}
        step={0.1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="—"
        className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  )
}
