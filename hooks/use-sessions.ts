'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, endOfWeek, format, startOfWeek } from 'date-fns'

import { useAuth } from '@/hooks/use-auth'
import { answersNotice } from '@/lib/fields/answers-notice'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorStatus, errorText } from '@/lib/lms/error-text'
import type { MarkStatus } from '@/lib/lms/teaching'
import {
  lmsSessionService,
  type CalendarDeadline,
  type SessionAttendee,
  type SessionPayload,
  type SessionStats,
  type TeachingSession,
  type TrainingSession,
} from '@/services/lms'

/**
 * The server's own sentence for a failed read or write, so a refusal such as the 409 "has recorded attendance" reaches the person who pressed the button (LMS-044).
 * errorText also prefers the first field message of a 422 and replaces the transport's "API Error: 500 ..." placeholder with the screen's own fallback.
 */
function toMessage(error: unknown, fallback: string) {
  return errorText(error, fallback)
}

const DATE = 'yyyy-MM-dd'

export interface SessionsState {
  sessions: TrainingSession[]
  /** Whole-day markers (course deadlines, org events) for the visible week. */
  deadlines: CalendarDeadline[]
  stats: SessionStats | null
  loading: boolean
  error: string | null
  reload: () => void

  /** Monday-anchored week the calendar grid is showing. */
  weekStart: Date
  weekDays: Date[]
  goToWeek: (offsetWeeks: number) => void
  goToToday: () => void

  search: string
  setSearch: (value: string) => void

  saving: boolean
  message: string | null
  actionError: string | null
  dismiss: () => void

  createSession: (payload: SessionPayload) => Promise<{ ok: boolean; message: string }>
  updateSession: (id: number, payload: SessionPayload) => Promise<{ ok: boolean; message: string }>
  removeSession: (id: number) => Promise<{ ok: boolean; message: string }>
  register: (id: number, learnerId?: number) => Promise<{ ok: boolean; message: string }>
  cancelRegistration: (id: number, learnerId?: number) => Promise<{ ok: boolean; message: string }>
  /** Record who turned up. Admin/HR only; the API refuses anyone else. */
  markAttendance: (
    sessionId: number,
    userId: number,
    status: 'attended' | 'no-show' | 'registered',
  ) => Promise<{ ok: boolean; message: string }>

  attendees: SessionAttendee[]
  attendeesLoading: boolean
  loadAttendees: (sessionId: number) => void
}

export function useSessions(): SessionsState {
  const { user } = useAuth()
  const resolveContext = useCallback(() => getLaravelContext(user), [user])
  const profileName = user?.profileName

  const [sessions, setSessions] = useState<TrainingSession[]>([])
  const [deadlines, setDeadlines] = useState<CalendarDeadline[]>([])
  const [stats, setStats] = useState<SessionStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }))
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [attendees, setAttendees] = useState<SessionAttendee[]>([])
  const [attendeesLoading, setAttendeesLoading] = useState(false)

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  )

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(timer)
  }, [search])

  const load = useCallback(async () => {
    const context = resolveContext()

    if (!isLaravelContextReady(context)) {
      setLoading(false)
      setError('Your session has expired. Sign in again to view the schedule.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const from = format(weekStart, DATE)
      const to = format(endOfWeek(weekStart, { weekStartsOn: 1 }), DATE)

      // The list and the deadline overlay are both fetched for the visible week;
      // stats are org-wide, so they do not move as the user pages through weeks.
      // Deadlines are settled separately: an overlay failing should grey out the
      // markers, not blank the schedule the page exists to show.
      const [listResponse, statsResponse, deadlineResult] = await Promise.all([
        lmsSessionService.list(context, from, to, debouncedSearch || undefined),
        lmsSessionService.stats(context),
        lmsSessionService.deadlines(context, from, to).catch(() => null),
      ])

      setSessions(listResponse.data ?? [])
      setStats(statsResponse.data ?? null)
      setDeadlines(deadlineResult?.data ?? [])
    } catch (loadError) {
      setError(toMessage(loadError, 'Failed to load the session schedule.'))
      setSessions([])
      setDeadlines([])
    } finally {
      setLoading(false)
    }
  }, [resolveContext, weekStart, debouncedSearch])

  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  /** Shared wrapper: run a write, refresh, surface the outcome. */
  const run = useCallback(
    async (operation: () => Promise<string>, fallback: string) => {
      setSaving(true)
      setActionError(null)
      setMessage(null)

      try {
        const ok = await operation()
        await load()
        setMessage(ok)
        return { ok: true, message: ok }
      } catch (writeError) {
        const failure = toMessage(writeError, fallback)
        setActionError(failure)
        // The failure itself goes back too: the session sheet reads the server's sentences about a refused custom field from it.
        return { ok: false, message: failure, error: writeError }
      } finally {
        setSaving(false)
      }
    },
    [load],
  )

  const createSession = useCallback(
    (payload: SessionPayload) =>
      run(async () => {
        const response = await lmsSessionService.create(resolveContext(), payload, profileName)
        return `"${payload.room_name}" scheduled.${answersNotice(response)}`
      }, 'Failed to schedule the session.'),
    [run, resolveContext, profileName],
  )

  const updateSession = useCallback(
    (id: number, payload: SessionPayload) =>
      run(async () => {
        const response = await lmsSessionService.update(resolveContext(), id, payload, profileName)
        return `"${payload.room_name}" updated.${answersNotice(response)}`
      }, 'Failed to update the session.'),
    [run, resolveContext, profileName],
  )

  const removeSession = useCallback(
    (id: number) =>
      run(async () => {
        await lmsSessionService.remove(resolveContext(), id, profileName)
        return 'Session cancelled.'
      }, 'Failed to cancel the session.'),
    [run, resolveContext, profileName],
  )

  const register = useCallback(
    (id: number, learnerId?: number) =>
      run(async () => {
        await lmsSessionService.register(resolveContext(), id, learnerId, profileName)
        return learnerId ? 'Learner registered.' : 'You are registered for this session.'
      }, 'Failed to register.'),
    [run, resolveContext, profileName],
  )

  const cancelRegistration = useCallback(
    (id: number, learnerId?: number) =>
      run(async () => {
        await lmsSessionService.cancelRegistration(resolveContext(), id, learnerId, profileName)
        return 'Registration cancelled.'
      }, 'Failed to cancel the registration.'),
    [run, resolveContext, profileName],
  )

  /**
   * Mark one learner attended / no-show / back to registered.
   *
   * Refreshes the attendee list as well as the sessions, because the badge the
   * marker just changed is in that list — `run` alone would leave the row
   * showing the old status until the sheet was reopened.
   */
  const markAttendance = useCallback(
    (sessionId: number, userId: number, status: 'attended' | 'no-show' | 'registered') =>
      run(async () => {
        const response = await lmsSessionService.markAttendance(
          resolveContext(),
          sessionId,
          [userId],
          status,
          profileName,
        )

        const refreshed = await lmsSessionService.attendees(resolveContext(), sessionId)
        setAttendees(refreshed.data ?? [])

        return response.message ?? 'Attendance recorded.'
      }, 'Failed to record attendance.'),
    [run, resolveContext, profileName],
  )

  const loadAttendees = useCallback(
    (sessionId: number) => {
      const context = resolveContext()
      setAttendeesLoading(true)
      lmsSessionService
        .attendees(context, sessionId)
        .then((response) => setAttendees(response.data ?? []))
        .catch(() => setAttendees([]))
        .finally(() => setAttendeesLoading(false))
    },
    [resolveContext],
  )

  return {
    sessions,
    deadlines,
    stats,
    loading,
    error,
    reload: () => void load(),

    weekStart,
    weekDays,
    goToWeek: (offsetWeeks: number) => setWeekStart((current) => addDays(current, offsetWeeks * 7)),
    goToToday: () => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 })),

    search,
    setSearch,

    saving,
    message,
    actionError,
    dismiss: () => {
      setMessage(null)
      setActionError(null)
    },

    createSession,
    updateSession,
    removeSession,
    register,
    cancelRegistration,
    markAttendance,

    attendees,
    attendeesLoading,
    loadAttendees,
  }
}

/* ─── "I'm teaching" ───────────────────────────────────────────────────────── */

export interface TeachingState {
  /** The server says the caller is a trainer. Until it does (and when the route does not exist) there is no "I'm teaching" tab. */
  isTrainer: boolean
  sessions: TeachingSession[]
  /** First read, nothing to show yet. */
  loading: boolean
  /** A read that failed. The tab itself is only shown to a known trainer, so this is for the list inside it. */
  error: string | null
  reload: () => void
}

const NOT_A_TRAINER = { is_trainer: false, sessions: [] as TeachingSession[] }

/**
 * GET /api/lms/sessions/teaching: the sessions the caller runs (past 30 days and everything ahead).
 *
 * A 404 means the server has no such route yet (an older build): the caller is simply not a trainer and nothing is said about it. Any other failure leaves the
 * tab out too until a read succeeds, because showing a tab whose first act is an error to somebody who may not teach at all would be worse than waiting.
 */
export function useTeachingSessions(): TeachingState {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = isLaravelContextReady(context)

  const query = useQuery({
    queryKey: ['lms-teaching', context.subInstituteId, context.userId],
    queryFn: async () => {
      try {
        return (await lmsSessionService.teaching(context)).data ?? NOT_A_TRAINER
      } catch (error) {
        if (errorStatus(error) === 404) return NOT_A_TRAINER
        throw error
      }
    },
    enabled: ready,
    staleTime: 30_000,
  })

  return {
    isTrainer: query.data?.is_trainer === true,
    sessions: query.data?.sessions ?? [],
    loading: ready ? query.isPending : false,
    error: query.isError ? errorText(query.error, 'Your sessions could not be loaded.') : null,
    reload: () => void query.refetch(),
  }
}

export interface MarkResult {
  ok: boolean
  message: string
  /** People the server left alone because they are not registered for the session. */
  skipped: number
}

export interface TeachingAttendanceState {
  attendees: SessionAttendee[]
  loading: boolean
  error: string | null
  reload: () => void
  /** User ids whose attendance is being written right now: their buttons wait, everyone else's stay live. */
  pending: number[]
  mark: (userIds: number[], status: MarkStatus) => Promise<MarkResult>
}

/**
 * The attendee list of one session the caller teaches, and marking it.
 *
 * Reads the existing GET /sessions/{id}/attendees and writes through the existing POST /sessions/{id}/attendance (both are open to the session's own trainer
 * on the server). After every write the list is read again, so the buttons show what the server holds and not what the click hoped for, and the trainer's
 * session list is refreshed so its counts follow.
 */
export function useTeachingAttendance(sessionId: number | null): TeachingAttendanceState {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = isLaravelContextReady(context)
  const client = useQueryClient()
  const profileName = user?.profileName
  const [pending, setPending] = useState<number[]>([])

  const query = useQuery({
    queryKey: ['lms-teaching-attendees', context.subInstituteId, context.userId, sessionId ?? 0],
    queryFn: async () => (await lmsSessionService.attendees(context, sessionId as number)).data ?? [],
    enabled: ready && sessionId !== null,
    staleTime: 0,
  })
  const { refetch } = query

  const mark = useCallback(
    async (userIds: number[], status: MarkStatus): Promise<MarkResult> => {
      if (sessionId === null || userIds.length === 0) return { ok: true, message: '', skipped: 0 }

      setPending((current) => [...current, ...userIds])

      try {
        const response = await lmsSessionService.markAttendance(context, sessionId, userIds, status, profileName)

        await Promise.all([
          refetch(),
          client.invalidateQueries({ queryKey: ['lms-teaching', context.subInstituteId, context.userId] }),
        ])

        return { ok: true, message: response.message ?? 'Attendance recorded.', skipped: response.data?.skipped ?? 0 }
      } catch (error) {
        return { ok: false, message: errorText(error, 'Attendance could not be recorded.'), skipped: 0 }
      } finally {
        setPending((current) => current.filter((id) => !userIds.includes(id)))
      }
    },
    [client, context, profileName, refetch, sessionId],
  )

  return {
    attendees: query.data ?? [],
    loading: sessionId !== null && ready ? query.isPending : false,
    error: query.isError ? errorText(query.error, 'The attendee list could not be loaded.') : null,
    reload: () => void query.refetch(),
    pending,
    mark,
  }
}
