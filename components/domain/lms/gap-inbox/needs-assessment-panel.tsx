'use client'

/**
 * The Capability Gap Inbox's fourth tab: "Needs an assessment" (Track EV-B, 7 Dec 2026).
 *
 * A course that has lessons and no valid assessment is one row. Learners who finish it are kept waiting (progress saved, nothing issued), so the screen asks HR and
 * administrators for one of three things: create an assessment (the Course Builder opens on its assessment step), link an existing one, or dismiss the row with a
 * reason. A row resolves itself the moment the course has a valid assessment; a dismissed row can be reopened.
 *
 * `NeedsAssessmentTable` is presentational (rows and callbacks in, markup out) so it is tested without a server; `NeedsAssessmentPanel` wires it to the hook and the two dialogs.
 */

import { useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardCheck, Link2, Plus, RotateCcw, Users, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/ui/data-table'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import type { CourseAssessmentAlertsState } from '@/hooks/use-course-assessment-alerts'
import type { CourseAssessmentAlertRow } from '@/services/lms/capability-gap'
import { STATUS_TEXT, daysOpenText, filterAlerts, reasonText, waitingText, type AssessmentAlertStatus } from '@/lib/lms/needs-assessment'
import { DismissReasonDialog } from './dismiss-reason-dialog'
import { LinkAssessmentDialog } from './link-assessment-dialog'

const STATUS_VARIANT: Record<AssessmentAlertStatus, 'pending' | 'active' | 'inactive'> = {
  open: 'pending',
  resolved: 'active',
  dismissed: 'inactive',
}

/** The fourth tab's button, in the same look as the three beside it; a real button (pressed when selected) so the keyboard reaches it and a reader hears which view is open. */
export function NeedsAssessmentTab({ active, count, onSelect }: { active: boolean; count: number; onSelect: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        'flex items-center gap-2 border-b-2 pb-3 text-sm font-bold transition-colors',
        active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
      )}
    >
      Needs an assessment
      <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none', active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>{count}</span>
    </button>
  )
}

export function NeedsAssessmentTable({
  rows,
  loading,
  available,
  filter,
  acting,
  onCreate,
  onLink,
  onDismiss,
  onReopen,
}: {
  rows: CourseAssessmentAlertRow[]
  loading: boolean
  available: boolean
  filter: AssessmentAlertStatus
  acting: boolean
  onCreate: (row: CourseAssessmentAlertRow) => void
  onLink: (row: CourseAssessmentAlertRow) => void
  onDismiss: (row: CourseAssessmentAlertRow) => void
  onReopen: (row: CourseAssessmentAlertRow) => void
}) {
  const columns: Column<CourseAssessmentAlertRow>[] = [
    {
      id: 'course_name',
      header: 'Course',
      render: (_, row) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-bold text-foreground">{row.course_name}</span>
          {row.status === 'dismissed' && row.dismissed_reason ? <span className="text-xs text-muted-foreground">Dismissed: {row.dismissed_reason}</span> : null}
        </div>
      ),
    },
    {
      id: 'reason',
      header: 'What is missing',
      render: (_, row) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
            {reasonText(row)}
          </span>
          {row.status === 'open' && row.next_step ? <span className="text-xs text-muted-foreground">{row.next_step}</span> : null}
        </div>
      ),
    },
    {
      id: 'learners_waiting',
      header: 'Learners waiting',
      render: (_, row) => (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Users className="size-3.5 text-muted-foreground" aria-hidden="true" />
          {waitingText(row.learners_waiting)}
        </span>
      ),
    },
    {
      id: 'days_open',
      header: 'Days open',
      render: (_, row) => (
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', row.days_open >= 30 && row.status === 'open' ? 'text-destructive' : 'text-muted-foreground')}>
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {daysOpenText(row.days_open)}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      render: (_, row) => (
        <StatusBadge variant={STATUS_VARIANT[row.status]} className="text-[10px] font-bold">
          {STATUS_TEXT[row.status]}
        </StatusBadge>
      ),
    },
    {
      id: 'id',
      header: '',
      render: (_, row) => (
        <div className="flex flex-wrap justify-end gap-2" onClick={(event) => event.stopPropagation()}>
          {row.status === 'open' ? (
            <>
              <Button size="sm" className="h-8 gap-1.5 font-bold" disabled={acting} onClick={() => onCreate(row)}>
                <Plus className="size-3.5" /> Create assessment
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 font-bold" disabled={acting} onClick={() => onLink(row)}>
                <Link2 className="size-3.5" /> Link an existing assessment
              </Button>
              <Button size="sm" variant="ghost" className="h-8 gap-1.5 font-bold text-muted-foreground" disabled={acting} onClick={() => onDismiss(row)}>
                <XCircle className="size-3.5" /> Dismiss
              </Button>
            </>
          ) : row.status === 'dismissed' ? (
            <Button size="sm" variant="outline" className="h-8 gap-1.5 font-bold" disabled={acting} onClick={() => onReopen(row)}>
              <RotateCcw className="size-3.5" /> Reopen
            </Button>
          ) : null}
        </div>
      ),
    },
  ]

  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
      <DataTable
        columns={columns}
        data={rows}
        isLoading={loading}
        getRowId={(row) => String(row.id)}
        emptyState={
          <div className="flex flex-col items-center gap-2 py-6">
            {available ? <CheckCircle2 className="size-8 text-success" /> : <AlertTriangle className="size-8 text-muted-foreground" />}
            <p className="font-semibold text-foreground">
              {!available
                ? 'This list is not available on this server yet'
                : filter === 'open'
                  ? 'Every active course with lessons has a valid assessment'
                  : filter === 'dismissed'
                    ? 'Nothing has been dismissed'
                    : 'Nothing resolved yet'}
            </p>
            {available && filter === 'open' ? (
              <p className="max-w-sm text-center text-sm text-muted-foreground">A course appears here when it has lessons and no assessment learners can take.</p>
            ) : null}
          </div>
        }
        className="rounded-none border-0 shadow-none [&_th]:text-[13px] [&_th]:font-bold [&_th]:normal-case [&_th]:text-foreground"
      />
    </div>
  )
}

export function NeedsAssessmentPanel({
  alerts,
  onCreate,
}: {
  alerts: CourseAssessmentAlertsState
  /** Opens the Course Builder on this course's assessment step. */
  onCreate: (row: CourseAssessmentAlertRow) => void
}) {
  const [filter, setFilter] = useState<AssessmentAlertStatus>('open')
  const [dismissTarget, setDismissTarget] = useState<CourseAssessmentAlertRow | null>(null)
  const [linkTarget, setLinkTarget] = useState<CourseAssessmentAlertRow | null>(null)

  const shown = useMemo(() => filterAlerts(alerts.rows, filter), [alerts.rows, filter])
  const filters: { id: AssessmentAlertStatus; label: string; count: number }[] = [
    { id: 'open', label: 'Needs an assessment', count: alerts.summary.open },
    { id: 'resolved', label: 'Resolved', count: alerts.summary.resolved },
    { id: 'dismissed', label: 'Dismissed', count: alerts.summary.dismissed },
  ]

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex items-start gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/10">
          <ClipboardCheck className="size-4 text-warning" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-foreground">
            {alerts.summary.open === 1 ? '1 course needs an assessment' : `${alerts.summary.open} courses need an assessment`}
            {alerts.summary.learners_waiting > 0 ? `, ${waitingText(alerts.summary.learners_waiting)} waiting` : ''}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Learners who finish these courses keep their progress but cannot be certified until an assessment is ready. They are told once when it is.
            Set a pass mark in the course settings too: {alerts.suggestedPassMark} percent is a common choice.
          </p>
        </div>
      </div>

      {alerts.actionError ? (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive">
          {alerts.actionError}
        </div>
      ) : null}
      {alerts.error && !alerts.loading ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive">
          <span>{alerts.error}</span>
          <Button size="sm" variant="outline" onClick={alerts.retry}>
            Try again
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show">
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-bold transition-colors',
              filter === item.id ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-background text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label} {item.count}
          </button>
        ))}
      </div>

      <NeedsAssessmentTable
        rows={shown}
        loading={alerts.loading}
        available={alerts.available}
        filter={filter}
        acting={alerts.acting}
        onCreate={onCreate}
        onLink={setLinkTarget}
        onDismiss={setDismissTarget}
        onReopen={(row) => void alerts.reopen(row.id)}
      />

      <DismissReasonDialog
        open={dismissTarget !== null}
        onOpenChange={(open) => !open && setDismissTarget(null)}
        label={dismissTarget?.course_name ?? ''}
        busy={alerts.acting}
        description="The course stays without an assessment, so learners who finish it still cannot be certified. You can reopen this alert at any time."
        placeholder="E.g. a reading list: it needs no assessment"
        onConfirm={(reason) => {
          if (!dismissTarget) return
          void alerts.dismiss(dismissTarget.id, reason).then((result) => {
            if (result.ok) setDismissTarget(null)
          })
        }}
      />

      <LinkAssessmentDialog
        open={linkTarget !== null}
        onOpenChange={(open) => !open && setLinkTarget(null)}
        courseName={linkTarget?.course_name ?? ''}
        busy={alerts.acting}
        loadPapers={(search) => (linkTarget ? alerts.loadPapers(linkTarget.id, search) : Promise.resolve([]))}
        onLink={async (paperId) => {
          if (!linkTarget) return { ok: false }
          const done = await alerts.link(linkTarget.id, paperId)
          return { ok: done.ok, message: done.message }
        }}
      />
    </div>
  )
}
