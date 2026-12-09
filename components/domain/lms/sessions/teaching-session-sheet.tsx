'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Ban, Check, Loader2, Lock } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { useTeachingAttendance } from '@/hooks/use-sessions'
import type { SessionAttendee, TeachingSession } from '@/services/lms'
import { parseDay } from '@/lib/lms/team-learning'
import {
  attendanceCounts,
  markAllSentence,
  seatsHeld,
  sessionDayLabel,
  timeRangeLabel,
  toggledStatus,
  unmarkedAttendees,
} from '@/lib/lms/teaching'
import { format } from 'date-fns'

/**
 * THE SESSION SHEET: who is on the list, and who turned up.
 *
 * Opened from "I'm teaching". Each person has two buttons, Attended and No-show; pressing the one a person is already in takes them back to "registered", so a
 * mis-click is correctable. "Mark all attended" records everyone still unmarked at once, after a confirmation that says how many, and leaves a no-show alone.
 * Marking matters beyond the record: an attended session counts toward the course it is linked to, and the sheet says so when it is linked.
 *
 * What the screen shows is what the server holds: every write is followed by a fresh read of the list. A server that closes attendance after a window answers
 * with `can_mark: false` on the session (or refuses the write), and the sheet then reads as read-only with the server's own reason instead of offering buttons
 * that cannot work. The shared Sheet and AlertDialog carry Esc, the focus trap and the return of focus to the row that opened the sheet.
 */

const SEARCH_FROM = 10

export function TeachingSessionSheet({
  open,
  session,
  today,
  onClose,
}: {
  open: boolean
  session: TeachingSession | null
  today: Date
  onClose: () => void
}) {
  const state = useTeachingAttendance(open && session ? session.id : null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [filter, setFilter] = useState('')

  // A different session starts clean: no notice, no search left over from the last one.
  const sessionId = session?.id ?? null
  useEffect(() => {
    queueMicrotask(() => {
      setNotice(null)
      setFilter('')
      setConfirming(false)
    })
  }, [sessionId])

  const readOnly = session?.can_mark === false
  const counts = attendanceCounts(state.attendees)
  const unmarked = unmarkedAttendees(state.attendees)
  const live = state.attendees.filter((attendee) => attendee.status !== 'cancelled')

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    if (!needle) return live
    return live.filter((attendee) => `${attendee.learner_name} ${attendee.employee_no ?? ''} ${attendee.email ?? ''}`.toLowerCase().includes(needle))
  }, [live, filter])

  const day = parseDay(session?.event_date)
  const where = session?.session_type === 'virtual' ? session.url || 'Online' : session?.venue || null

  const mark = async (attendee: SessionAttendee, pressed: 'attended' | 'no-show') => {
    const result = await state.mark([attendee.user_id], toggledStatus(attendee.status, pressed))
    setNotice(result.ok ? null : { tone: 'error', text: result.message })
  }

  const markAll = async () => {
    const people = unmarked.map((attendee) => attendee.user_id)
    const result = await state.mark(people, 'attended')

    setConfirming(false)

    if (!result.ok) {
      setNotice({ tone: 'error', text: result.message })
      return
    }

    setNotice({
      tone: 'ok',
      text: result.skipped > 0 ? `${result.message} ${result.skipped} not registered and left out.` : result.message,
    })
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <div className="border-b border-border/60 px-4 pb-4 pt-6 sm:px-6">
          <SheetHeader className="mb-4 gap-1 pr-8">
            <SheetTitle className="text-lg font-semibold leading-snug">{session?.title || session?.course_title || 'Session'}</SheetTitle>
            <SheetDescription>
              {session ? `${day ? format(day, 'EEEE, d MMM yyyy') : sessionDayLabel(session.event_date, today)} · ${timeRangeLabel(session.from_time, session.to_time)}` : ''}
            </SheetDescription>
          </SheetHeader>

          {session && (
            <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-y-1.5 text-sm">
              {where && (
                <>
                  <dt className="text-muted-foreground">{session.session_type === 'virtual' ? 'Link' : 'Venue'}</dt>
                  <dd className="truncate text-foreground">{where}</dd>
                </>
              )}
              {session.course_title && (
                <>
                  <dt className="text-muted-foreground">Course</dt>
                  <dd className="truncate text-foreground">{session.course_title}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Seats</dt>
              <dd className="tabular-nums text-foreground">
                {seatsHeld(session)}
                {session.seats_total !== null ? ` of ${session.seats_total}` : ' registered, no limit'}
              </dd>
            </dl>
          )}

          <p className="mt-3 text-xs text-muted-foreground">
            {session?.course_id
              ? 'Marking someone attended counts this session toward their progress in the course.'
              : 'This session is not linked to a course, so attendance affects no course progress.'}
          </p>
        </div>

        <div className="flex-1 px-4 py-4 sm:px-6">
          {readOnly && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {session?.mark_closed_reason || 'Attendance can no longer be changed for this session.'}
            </div>
          )}

          {notice && (
            <div
              role={notice.tone === 'error' ? 'alert' : 'status'}
              className={cn(
                'mb-4 rounded-lg border px-3 py-2 text-sm',
                notice.tone === 'error'
                  ? 'border-destructive/30 bg-destructive/10 text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]'
                  : 'border-success/30 bg-success/10 text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success',
              )}
            >
              {notice.text}
            </div>
          )}

          {state.loading ? (
            <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading attendees">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="flex items-center justify-between gap-4" aria-hidden="true">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-8 w-40" />
                </div>
              ))}
            </div>
          ) : state.error && state.attendees.length === 0 ? (
            <ErrorState className="py-10" title="Couldn't load the attendees" description={state.error} retry={state.reload} />
          ) : live.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nobody has registered for this session yet.</p>
          ) : (
            <>
              <p className="mb-2 text-sm tabular-nums text-muted-foreground" aria-live="polite">
                {counts.seated} registered · {counts.attended} attended · {counts.noShow} no-show
                {unmarked.length > 0 ? ` · ${unmarked.length} not marked` : ''}
              </p>

              {live.length > SEARCH_FROM && (
                <Input
                  type="search"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  placeholder="Search attendees"
                  aria-label="Search attendees"
                  className="mb-2"
                />
              )}

              {visible.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No attendee matches &quot;{filter.trim()}&quot;.</p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {visible.map((attendee) => {
                    const busy = state.pending.includes(attendee.user_id)
                    const attended = attendee.status === 'attended'
                    const absent = attendee.status === 'no-show'

                    return (
                      <li key={attendee.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                        <span className="min-w-0 text-sm">
                          <span className="block truncate font-medium text-foreground">{attendee.learner_name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{attendee.employee_no || attendee.email || '—'}</span>
                        </span>

                        <span role="group" aria-label={`Attendance for ${attendee.learner_name}`} className="flex shrink-0 gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-pressed={attended}
                            disabled={busy || readOnly}
                            onClick={() => void mark(attendee, 'attended')}
                            className={cn(
                              'flex-1 sm:flex-none',
                              attended && 'border-success/40 bg-success/10 text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] hover:bg-success/15 dark:text-success',
                            )}
                          >
                            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
                            Attended
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-pressed={absent}
                            disabled={busy || readOnly}
                            onClick={() => void mark(attendee, 'no-show')}
                            className={cn(
                              'flex-1 sm:flex-none',
                              absent && 'border-destructive/40 bg-destructive/10 text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))] hover:bg-destructive/15',
                            )}
                          >
                            <Ban className="size-4" aria-hidden="true" />
                            No-show
                          </Button>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}

              {counts.cancelled > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {counts.cancelled} {counts.cancelled === 1 ? 'registration was' : 'registrations were'} cancelled and {counts.cancelled === 1 ? 'is' : 'are'} not listed.
                </p>
              )}
            </>
          )}
        </div>

        {live.length > 0 && !readOnly && (
          <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-border/60 bg-card px-4 py-3 sm:px-6">
            <span className="text-sm tabular-nums text-muted-foreground">{unmarked.length === 0 ? 'Everyone is marked' : `${unmarked.length} not marked yet`}</span>
            <Button type="button" size="sm" disabled={unmarked.length === 0 || state.pending.length > 0} onClick={() => setConfirming(true)}>
              <Check className="size-4" aria-hidden="true" />
              Mark all attended
            </Button>
          </div>
        )}
      </SheetContent>

      <AlertDialog open={confirming} onOpenChange={(next) => !state.pending.length && setConfirming(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Mark {unmarked.length} {unmarked.length === 1 ? 'person' : 'people'} as attended?
            </AlertDialogTitle>
            <AlertDialogDescription>{markAllSentence(unmarked.length, counts.noShow, session?.course_title ?? (session?.course_id ? 'the course' : null))}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button type="button" variant="outline" disabled={state.pending.length > 0}>
                Cancel
              </Button>
            </AlertDialogCancel>
            <Button type="button" disabled={state.pending.length > 0} onClick={() => void markAll()}>
              {state.pending.length > 0 && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Mark {unmarked.length} attended
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  )
}
