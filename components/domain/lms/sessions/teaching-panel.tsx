'use client'

import React, { useState } from 'react'
import { CalendarClock, ChevronRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { useToday } from '@/hooks/use-team-learning'
import type { TeachingState } from '@/hooks/use-sessions'
import type { TeachingSession } from '@/services/lms'
import { seatsHeld, sessionDayLabel, sessionEnded, splitTeaching, timeRangeLabel, unmarkedCount } from '@/lib/lms/teaching'
import { TeachingSessionSheet } from './teaching-session-sheet'

/**
 * I'M TEACHING: the sessions the signed-in person runs, with who registered and who has been marked.
 *
 * The tab exists only for a trainer (the server says so; see useTeachingSessions). Today and what is coming come first, soonest first; the past 30 days follow,
 * latest first, with the number of people still to mark on any session that has ended. A row opens the session sheet, where attendance is recorded.
 */
export function TeachingPanel({ state }: { state: TeachingState }) {
  const today = useToday()
  const [openId, setOpenId] = useState<number | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const { upcoming, past } = splitTeaching(state.sessions, today)
  const opened = state.sessions.find((session) => session.id === openId) ?? null

  const open = (session: TeachingSession) => {
    setOpenId(session.id)
    setSheetOpen(true)
  }

  if (state.loading) {
    return (
      <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading your sessions">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-16 rounded-xl" aria-hidden="true" />
        ))}
      </div>
    )
  }

  if (state.error && state.sessions.length === 0) {
    return <ErrorState title="Couldn't load your sessions" description={state.error} retry={state.reload} />
  }

  return (
    <div className="space-y-6">
      {state.error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm">
          <span className="text-foreground">{state.error}</span>
          <Button type="button" variant="outline" size="sm" onClick={state.reload}>
            Retry
          </Button>
        </div>
      )}

      {state.sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-8" aria-hidden="true" />}
          title="No sessions to run"
          description="Sessions where you are the trainer appear here, from 30 days back to everything scheduled ahead."
        />
      ) : (
        <>
          <SessionGroup title="Today and coming up" sessions={upcoming} today={today} onOpen={open} emptyText="Nothing is scheduled for you." />
          <SessionGroup title="Past 30 days" sessions={past} today={today} onOpen={open} emptyText="You ran no sessions in the last 30 days." />
        </>
      )}

      <TeachingSessionSheet open={sheetOpen} session={opened} today={today} onClose={() => setSheetOpen(false)} />
    </div>
  )
}

function SessionGroup({
  title,
  sessions,
  today,
  onOpen,
  emptyText,
}: {
  title: string
  sessions: TeachingSession[]
  today: Date
  onOpen: (session: TeachingSession) => void
  emptyText: string
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
        {title}
        <span className="font-normal tabular-nums text-muted-foreground">{sessions.length}</span>
      </h2>

      {sessions.length === 0 ? (
        <p className="rounded-xl border border-border/80 bg-card px-4 py-3 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/80 bg-card">
          {sessions.map((session) => (
            <TeachingRow key={session.id} session={session} today={today} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </section>
  )
}

function TeachingRow({ session, today, onOpen }: { session: TeachingSession; today: Date; onOpen: (session: TeachingSession) => void }) {
  const ended = sessionEnded(session, new Date())
  const toMark = ended ? unmarkedCount(session) : 0
  const place = session.session_type === 'virtual' ? 'Online' : session.venue || null
  const title = session.title || session.course_title || 'Session'

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(session)}
        aria-label={`${title}, ${sessionDayLabel(session.event_date, today)}, open attendance`}
        className="grid w-full gap-1 px-4 py-3 text-left outline-none transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-6"
      >
        <span className="text-sm text-foreground">
          <span className="block font-medium">{sessionDayLabel(session.event_date, today)}</span>
          <span className="block text-xs tabular-nums text-muted-foreground">{timeRangeLabel(session.from_time, session.to_time)}</span>
        </span>

        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium text-foreground">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[session.title && session.course_title ? session.course_title : null, place].filter(Boolean).join(' · ') || 'Not linked to a course'}
          </span>
        </span>

        <span className="flex items-center justify-between gap-4 sm:justify-end">
          <span className="text-sm tabular-nums text-foreground sm:text-right">
            {seatsHeld(session)}
            {session.seats_total !== null ? ` / ${session.seats_total}` : ''} registered
            <span className="block text-xs text-muted-foreground">
              {session.attended} attended, {session.no_show} no-show
            </span>
          </span>
          <span className="flex items-center gap-2">
            {/* A slot of a fixed width on a wide screen, filled or not, so the counts keep one right edge down the list. */}
            <span className="flex sm:w-24 sm:justify-end">
              {toMark > 0 && (
                <StatusBadge variant="pending" size="sm">
                  {toMark} to mark
                </StatusBadge>
              )}
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
        </span>
      </button>
    </li>
  )
}
