'use client'

import React, { useMemo } from 'react'
import { CheckCircle2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { useTeamPeople, type ReminderLedger } from '@/hooks/use-team-learning'
import type { TeamPersonRow } from '@/services/lms'
import {
  attentionGroups,
  dueInfo,
  peopleCount,
  reminderKey,
  type AttentionGroups,
} from '@/lib/lms/team-learning'
import { DuePhrase, PersonIdentity, ReminderButton, ReminderNote, RowsSkeleton } from './team-parts'

/**
 * NEEDS ATTENTION: who is overdue and who is due within the week, one line per person, one click to remind them.
 *
 * A person appears once, in the worse of the two groups. The list is the server's own (filter=overdue and filter=due_soon, the oldest due date first), so it
 * agrees with the People tab and the summary; this screen only groups it. A reminder with no course says "everything that is due" and the server limits it to one
 * per person per day, which the button turns into "Reminded today" instead of an error.
 */

/** How many people each group reads. The two reads are one request each; a manager with more than this opens People filtered, where it pages. */
export const ATTENTION_LIMIT = 50

export interface AttentionData {
  groups: AttentionGroups<TeamPersonRow>
  overdueTotal: number
  /** More people are late or due soon than the lists above hold. */
  truncated: boolean
  loading: boolean
  error: { status: number | null; message: string } | null
  retry: () => void
}

export function useAttention(departmentId: number | null, today: Date, enabled: boolean): AttentionData {
  const overdue = useTeamPeople({ filter: 'overdue', perPage: ATTENTION_LIMIT, departmentId }, enabled)
  const soon = useTeamPeople({ filter: 'due_soon', perPage: ATTENTION_LIMIT, departmentId }, enabled)

  const groups = useMemo(() => {
    // A person who is both overdue and has something due soon comes back from both reads; the map keeps one row, and attentionGroups files them as overdue.
    const merged = new Map<number, TeamPersonRow>()
    for (const row of [...overdue.rows, ...soon.rows]) merged.set(row.user_id, row)
    return attentionGroups([...merged.values()], today)
  }, [overdue.rows, soon.rows, today])

  return {
    groups,
    overdueTotal: overdue.meta.total,
    truncated: overdue.meta.total > overdue.rows.length || soon.meta.total > soon.rows.length,
    loading: overdue.loading || soon.loading,
    error: overdue.error ?? soon.error,
    retry: () => {
      overdue.retry()
      soon.retry()
    },
  }
}

/* ─── One person ───────────────────────────────────────────────────────────── */

export function AttentionRow({
  row,
  today,
  reminders,
  onOpen,
}: {
  row: TeamPersonRow
  today: Date
  reminders: ReminderLedger
  onOpen: (row: TeamPersonRow) => void
}) {
  const due = dueInfo(row.next_due_date, today)
  const entry = reminders.entries[reminderKey(row.user_id)]

  return (
    <li className="py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <button
          type="button"
          onClick={() => onOpen(row)}
          aria-label={`${row.name}, view courses`}
          className="min-w-0 rounded-md text-left outline-none transition-colors hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PersonIdentity name={row.name} employeeNo={row.employee_no} department={row.department} />
        </button>

        <div className="flex items-center justify-between gap-4 sm:justify-end sm:gap-6">
          <DuePhrase info={due} note={row.overdue > 1 ? `${row.overdue} overdue` : undefined} />
          <ReminderButton
            entry={entry}
            label={`Send reminder to ${row.name}`}
            onSend={() => void reminders.send(row.user_id, null, row.name)}
          />
        </div>
      </div>
      <ReminderNote entry={entry} className="mt-2 sm:text-right" />
    </li>
  )
}

function Group({
  title,
  count,
  rows,
  today,
  reminders,
  onOpen,
}: {
  title: string
  count: number
  rows: TeamPersonRow[]
  today: Date
  reminders: ReminderLedger
  onOpen: (row: TeamPersonRow) => void
}) {
  if (rows.length === 0) return null

  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
        {title}
        <span className="font-normal tabular-nums text-muted-foreground">{peopleCount(count)}</span>
      </h3>
      <ul className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card px-4">
        {rows.map((row) => (
          <AttentionRow key={row.user_id} row={row} today={today} reminders={reminders} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  )
}

/* ─── The tab ──────────────────────────────────────────────────────────────── */

export function TeamAttention({
  data,
  today,
  reminders,
  onOpen,
  onShowPeople,
}: {
  data: AttentionData
  today: Date
  reminders: ReminderLedger
  onOpen: (row: TeamPersonRow) => void
  onShowPeople: (filter: 'overdue' | 'due_soon') => void
}) {
  const { groups } = data

  if (data.loading) {
    return (
      <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading who needs attention">
        <RowsSkeleton rows={5} className="rounded-xl border border-border/80 bg-card px-4" />
      </div>
    )
  }

  if (data.error) {
    return <ErrorState title="Couldn't load who needs attention" description={data.error.message} retry={data.retry} />
  }

  if (groups.overdue.length === 0 && groups.soon.length === 0) {
    return (
      <EmptyState
        icon={<CheckCircle2 className="size-8" aria-hidden="true" />}
        title="Nothing needs attention"
        description="No one is overdue and nothing falls due in the next 7 days. When that changes, the people involved are listed here."
      />
    )
  }

  return (
    <div className="space-y-6">
      <Group title="Overdue" count={groups.overdue.length} rows={groups.overdue} today={today} reminders={reminders} onOpen={onOpen} />
      <Group title="Due in the next 7 days" count={groups.soon.length} rows={groups.soon} today={today} reminders={reminders} onOpen={onOpen} />

      {data.truncated && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          These are the first {ATTENTION_LIMIT} of each list.
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => onShowPeople(groups.overdue.length > 0 ? 'overdue' : 'due_soon')}>
            See everyone in People
          </Button>
        </p>
      )}
    </div>
  )
}
