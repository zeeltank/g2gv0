'use client'

import { memo, type ReactNode } from 'react'
import { Check, Clock, CornerUpLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import { serverLocalDay } from '@/lib/task/server-time'
import { sourceChip } from '@/lib/task/task-source'
import { usePriorityText } from '../priority-labels'
import type { ApprovalView, WorkspaceTask } from '@/types/task-management'
import { formatDayShort } from '../task-detail/date-utils'
import { contextLine, rowStatus, signedLine, waitingFor, type RowStatus } from './approval-text'
import type { DecisionState, SettledKind } from './approval-types'

/*
 * ONE LEDGER, THREE WIDTHS. The rows answer the width of their own card (container queries), not the window, because the dashboard sits beside a sidebar:
 *  - under 672px: a stacked row, the Approve / Send back pair full width under the text;
 *  - from 672px: text on the left, the pair on the right;
 *  - from 1152px: real columns (wider names from 1280px), so one person's or one department's rows line up and can be scanned down.
 * The header and every row take their columns from here, so they cannot drift apart.
 */
const COLUMNS_WITH_BOX = 'grid-cols-[1.5rem_minmax(0,1fr)] @2xl:grid-cols-[1.5rem_minmax(0,1fr)_auto] @6xl:grid-cols-[1.5rem_minmax(0,1fr)_10rem_8rem_3.5rem_9.5rem_13rem] @7xl:grid-cols-[1.5rem_minmax(0,1fr)_13rem_11rem_3.5rem_9.5rem_13rem]'
const COLUMNS_PLAIN = 'grid-cols-1 @2xl:grid-cols-[minmax(0,1fr)_auto] @6xl:grid-cols-[minmax(0,1fr)_10rem_8rem_3.5rem_9.5rem_13rem] @7xl:grid-cols-[minmax(0,1fr)_13rem_11rem_3.5rem_9.5rem_13rem]'
export const ledgerColumns = (withBox: boolean) => (withBox ? COLUMNS_WITH_BOX : COLUMNS_PLAIN)

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '–'

const SUCCESS_TEXT = 'text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success'

function StatusPill({ status }: { status: RowStatus }) {
  if (status === 'approved') return <StatusBadge variant="success"><Check className="size-3.5" aria-hidden="true" />Approved</StatusBadge>
  if (status === 'sent_back') return <StatusBadge variant="warning"><CornerUpLeft className="size-3.5" aria-hidden="true" />Sent back</StatusBadge>
  return <StatusBadge variant="default"><Clock className="size-3.5" aria-hidden="true" />Awaiting approval</StatusBadge>
}

export interface ApprovalRowProps {
  task: WorkspaceTask
  /** The sub-tab this row is listed under. */
  view: ApprovalView
  /** The tick-box column exists (Awaiting approval, and the viewer may approve). */
  showBox: boolean
  decision: DecisionState
  selected: boolean
  busy: boolean
  settled: SettledKind | null
  error: { text: string; conflict: boolean } | null
  onToggle: (id: string) => void
  onOpen: (task: WorkspaceTask) => void
  onApprove: (task: WorkspaceTask) => void
  onSendBack: (task: WorkspaceTask) => void
  onRefresh: () => void
}

function ApprovalRowBase({ task, view, showBox, decision, selected, busy, settled, error, onToggle, onOpen, onApprove, onSendBack, onRefresh }: ApprovalRowProps) {
  const status = rowStatus(view, settled)
  const context = contextLine(task, view, settled)
  const updated = formatDayShort(serverLocalDay(task.updated_at) ?? task.due_date)
  const employee = task.assignee || 'Unassigned'
  const department = task.department && task.department !== '—' ? task.department : '—'
  const priorityWord = usePriorityText(task.priority)
  const meta = [`TSK-${task.id}`, task.project, priorityWord, sourceChip(task.source)?.text].filter((part) => part && part !== '—').join(' · ')
  const pill = <StatusPill status={status} />

  let actions: ReactNode = null
  if (view === 'pending' && !settled) {
    if (decision === 'can') {
      // aria-disabled, not disabled: a disabled button drops keyboard focus, and the person is mid-queue.
      actions = (
        <div className="grid grid-cols-2 gap-2 @2xl:flex @2xl:justify-end">
          <Button
            type="button" variant="outline" aria-disabled={busy} aria-label={`Send back ${task.title}`}
            className="h-10 shadow-none touch-manipulation scroll-mb-20 aria-disabled:cursor-default aria-disabled:opacity-60 @2xl:h-8"
            onClick={() => { if (!busy) onSendBack(task) }}
          >Send back</Button>
          <Button
            type="button" data-approve-btn={task.id} aria-disabled={busy} aria-label={`Approve ${task.title}`}
            className="h-10 shadow-none touch-manipulation scroll-mb-20 aria-disabled:cursor-default aria-disabled:opacity-60 @2xl:h-8"
            onClick={() => { if (!busy) onApprove(task) }}
          >{busy ? 'Approving…' : 'Approve'}</Button>
        </div>
      )
    } else if (decision === 'waiting') {
      actions = <p className="text-sm text-muted-foreground">Waiting for {waitingFor(task)}</p>
    }
  } else if (status === 'approved') {
    actions = <p className="text-xs text-muted-foreground text-balance @2xl:max-w-52 @2xl:text-right">{signedLine(task, settled, formatDayShort(serverLocalDay(task.approved_on), ''))}</p>
  }

  return (
    <li
      data-approval-row={task.id}
      aria-busy={busy || undefined}
      className={cn(
        'grid items-start gap-x-3 gap-y-2 px-4 py-3 @6xl:gap-x-4 transition-colors duration-150 @6xl:items-center motion-reduce:transition-none',
        ledgerColumns(showBox),
        settled ? 'bg-muted/40' : 'hover:bg-muted/30',
      )}
    >
      {showBox && (
        <div className="flex size-6 items-center justify-center">
          {settled
            ? (settled === 'approved'
              ? <Check className={cn('size-4', SUCCESS_TEXT)} aria-hidden="true" />
              : settled === 'sent_back' ? <CornerUpLeft className="size-4 text-muted-foreground" aria-hidden="true" /> : <Check className="size-4 text-muted-foreground" aria-hidden="true" />)
            : decision === 'can'
              ? <label className="flex size-6 cursor-pointer items-center justify-center"><Checkbox size="sm" checked={selected} onCheckedChange={() => onToggle(task.id)} disabled={busy} aria-label={`Select ${task.title}`} /></label>
              : null}
        </div>
      )}

      <div className="min-w-0 space-y-1">
        <button
          type="button" data-task-open={task.id} onClick={() => onOpen(task)} title={task.title}
          className="block max-w-full truncate rounded-sm text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >{task.title}</button>
        {meta && <p className="truncate text-xs text-muted-foreground" title={meta}>{meta}</p>}
        <p className="text-xs text-muted-foreground @6xl:hidden">
          <span className="text-foreground">{employee}</span>{' · '}{department}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 @6xl:hidden">
          {pill}
          <span className="text-xs tabular-nums text-muted-foreground">Updated {updated}</span>
        </div>
        {context && (
          <p className="line-clamp-2 text-xs text-muted-foreground" title={context.text}>{context.text}</p>
        )}
        {error && (
          <p role="alert" className="flex flex-wrap items-center gap-x-2 text-sm text-red-700 dark:text-red-300">
            {error.text}
            {error.conflict && (
              <button type="button" onClick={onRefresh} className="rounded-sm underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-ring">Refresh list</button>
            )}
          </p>
        )}
      </div>

      <div className="hidden min-w-0 items-center gap-2 @6xl:flex">
        <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">{initials(employee)}</span>
        <span className="truncate text-sm" title={employee}><span className="sr-only">Employee </span>{employee}</span>
      </div>
      <p className="hidden truncate text-sm text-muted-foreground @6xl:block" title={department}><span className="sr-only">Department </span>{department}</p>
      <p className="hidden text-sm tabular-nums text-muted-foreground @6xl:block"><span className="sr-only">Updated </span>{updated}</p>
      <div className="hidden @6xl:block">{pill}</div>

      <div className={cn('min-w-0 empty:hidden @6xl:empty:block @6xl:text-right', showBox ? 'col-start-2 @2xl:col-start-auto' : null)}>{actions}</div>
    </li>
  )
}

export const ApprovalRow = memo(ApprovalRowBase)
