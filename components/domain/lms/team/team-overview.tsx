'use client'

import React from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ReminderLedger } from '@/hooks/use-team-learning'
import type { TeamPersonRow, TeamSummary } from '@/services/lms'
import {
  dayLabel,
  overviewSentence,
  parseDay,
  scopeNoun,
  type TeamFilterId,
} from '@/lib/lms/team-learning'
import { AttentionRow, type AttentionData } from './team-attention'
import { RowsSkeleton, toneText } from './team-parts'

/**
 * OVERVIEW: the state of the team in one sentence, the counts behind it, and the first few people who need a nudge.
 *
 * The sentence is the headline (it answers the question the manager came with) and the figures are a quiet ledger under it: one bordered strip, hairline between the
 * cells, no icons and no charts. A cell that has a People filter is a button that opens it. Only the overdue figure takes a colour, because it is the one number that
 * asks for action. For a role that sees totals only (an executive) the figures stay and the list is replaced by one calm line.
 */

const PREVIEW_ROWS = 5

interface Cell {
  id: string
  label: string
  value: number
  unit: string
  /** The People filter this figure opens; absent when no filter means the same thing. */
  filter?: TeamFilterId
  tone?: 'overdue'
}

export function TeamOverview({
  summary,
  refreshing,
  attention,
  today,
  reminders,
  canSeePeople,
  onOpenPerson,
  onShowPeople,
  onShowAttention,
}: {
  summary: TeamSummary
  refreshing: boolean
  attention: AttentionData
  today: Date
  reminders: ReminderLedger
  canSeePeople: boolean
  onOpenPerson: (row: TeamPersonRow) => void
  onShowPeople: (filter: TeamFilterId) => void
  onShowAttention: () => void
}) {
  const asOf = parseDay(summary.as_of) ?? today
  const who = (count: number) => (count === 1 ? 'person' : 'people')

  const people: Cell[] = [
    { id: 'people', label: 'People', value: summary.people, unit: `in ${scopeNoun(summary.scope)}`, filter: 'all' },
    { id: 'with', label: 'With learning', value: summary.with_assignments, unit: 'assigned' },
    { id: 'not_started', label: 'Not started', value: summary.not_started, unit: who(summary.not_started), filter: 'not_started' },
    { id: 'in_progress', label: 'In progress', value: summary.in_progress, unit: who(summary.in_progress), filter: 'in_progress' },
    { id: 'completed', label: 'Completed', value: summary.completed, unit: who(summary.completed), filter: 'completed' },
    { id: 'overdue', label: 'Overdue', value: summary.overdue, unit: who(summary.overdue), filter: 'overdue', tone: 'overdue' },
  ]

  const comingUp: Cell[] = [
    {
      id: 'due',
      label: 'Due in the next 7 days',
      value: summary.due_in_7_days,
      unit: summary.due_in_7_days === 1 ? 'assignment' : 'assignments',
      filter: 'due_soon',
    },
    {
      id: 'certificates',
      label: 'Certificates expiring in 30 days',
      value: summary.certificates_expiring_30_days,
      unit: summary.certificates_expiring_30_days === 1 ? 'certificate' : 'certificates',
    },
  ]

  const list = [...attention.groups.overdue, ...attention.groups.soon].slice(0, PREVIEW_ROWS)

  return (
    <div className="space-y-6">
      <section aria-labelledby="team-verdict" className="space-y-1">
        <h2 id="team-verdict" className="max-w-2xl text-balance text-xl font-medium leading-snug text-foreground sm:text-2xl">
          {overviewSentence(summary)}
        </h2>
        <p className="text-sm text-muted-foreground">As of {dayLabel(asOf)}.</p>
      </section>

      <div className={cn('space-y-6 transition-opacity', refreshing && 'opacity-60')} aria-busy={refreshing}>
        <div className="space-y-2">
          <Ledger cells={people} canOpen={canSeePeople} onOpen={onShowPeople} className="lg:grid-cols-6" label="Learning by person" />
          <p className="text-xs text-muted-foreground">
            A person is counted in every state they have a course in, so the states can add up to more than the people with learning assigned.
          </p>
        </div>
        <Ledger cells={comingUp} canOpen={canSeePeople} onOpen={onShowPeople} className="sm:max-w-xl sm:grid-cols-2" label="Coming up" />
      </div>

      {!canSeePeople ? (
        <p className="rounded-xl border border-border/80 bg-card px-4 py-3 text-sm text-muted-foreground">
          Your role sees totals only. Names and courses are not shown to it.
        </p>
      ) : (
        <section aria-labelledby="team-needs-attention" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="team-needs-attention" className="text-base font-semibold text-foreground">
              Needs attention
            </h2>
            {list.length > 0 && (
              <Button type="button" variant="link" className="h-auto p-0" onClick={onShowAttention}>
                See all
              </Button>
            )}
          </div>

          {attention.loading ? (
            <RowsSkeleton rows={3} className="rounded-xl border border-border/80 bg-card px-4" />
          ) : attention.error ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
              <span className="text-foreground">{attention.error.message}</span>
              <Button type="button" variant="outline" size="sm" onClick={attention.retry}>
                Retry
              </Button>
            </div>
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-border/80 bg-card px-4 py-3 text-sm text-muted-foreground">
              No one is overdue and nothing falls due in the next 7 days.
            </p>
          ) : (
            <ul className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card px-4">
              {list.map((row) => (
                <AttentionRow key={row.user_id} row={row} today={today} reminders={reminders} onOpen={onOpenPerson} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

/**
 * One bordered strip of figures. The strip is a container filled with the border colour and a one-pixel gap, so the hairlines between cells are the gap
 * showing through, and a row that wraps on a phone keeps them without any per-cell border logic.
 */
function Ledger({
  cells,
  canOpen,
  onOpen,
  label,
  className,
}: {
  cells: Cell[]
  canOpen: boolean
  onOpen: (filter: TeamFilterId) => void
  label: string
  className?: string
}) {
  return (
    <ul aria-label={label} className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3', className)}>
      {cells.map((cell) => {
        const body = (
          <>
            <span className="block text-sm text-muted-foreground">{cell.label}</span>
            <span className={cn('mt-1 block text-2xl font-medium tabular-nums', cell.tone === 'overdue' && cell.value > 0 ? toneText('overdue') : 'text-foreground')}>
              {cell.value}
            </span>
            <span className="block text-xs text-muted-foreground">{cell.unit}</span>
          </>
        )

        return (
          <li key={cell.id} className="bg-card">
            {cell.filter && canOpen ? (
              <button
                type="button"
                onClick={() => onOpen(cell.filter as TeamFilterId)}
                aria-label={`${cell.label}: ${cell.value} ${cell.unit}. Show in People`}
                className="block h-full w-full px-4 py-3 text-left outline-none transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
              >
                {body}
              </button>
            ) : (
              <div className="px-4 py-3">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
