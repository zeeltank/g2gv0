'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorStatus, errorText } from '@/lib/lms/error-text'
import {
  reminderKey,
  reminderOutcomeFromFailure,
  type ReminderOutcome,
} from '@/lib/lms/team-learning'
import {
  lmsCatalogService,
  lmsTeamService,
  type TeamPeopleMeta,
  type TeamPeopleQuery,
  type TeamPersonDetail,
  type TeamPersonRow,
  type TeamRequestCoursePayload,
  type TeamRequestCourseResult,
  type TeamSummary,
} from '@/services/lms'

/**
 * What a failed read looks like to the screen: the HTTP status (403 and 404 are screens of their own, not "something went wrong") and the server's sentence.
 */
export interface TeamLoadError {
  status: number | null
  message: string
}

function toLoadError(error: unknown, fallback: string): TeamLoadError {
  return { status: errorStatus(error), message: errorText(error, fallback) }
}

/** The caller's tenant coordinates, and whether a request may go out yet. Every cache key carries the tenant and the person, so one sign-in never reads another's answers. */
function useTeamContext() {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  return { context, ready: isLaravelContextReady(context), scope: ['lms-team', context.subInstituteId, context.userId] as const }
}

function startOfToday(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/**
 * Today as a calendar day, kept honest: a tab left open overnight reads "Due today" against the new day as soon as the person comes back to it, instead of
 * against the day it was opened. The same Date object is returned until the day changes, so nothing downstream recomputes for no reason.
 */
export function useToday(): Date {
  const [today, setToday] = useState(startOfToday)

  useEffect(() => {
    const refresh = () => {
      const next = startOfToday()
      setToday((current) => (next.getTime() === current.getTime() ? current : next))
    }

    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return today
}

/* ─── Reads ────────────────────────────────────────────────────────────────── */

export interface TeamSummaryState {
  summary: TeamSummary | null
  /** First load, nothing to show yet. */
  loading: boolean
  /** A newer answer is on its way while the previous one is still shown (a department was just picked). */
  refreshing: boolean
  error: TeamLoadError | null
  retry: () => void
}

/** GET /lms/team/summary. A department filter narrows it; 403 means the role manages nobody. */
export function useTeamSummary(departmentId: number | null): TeamSummaryState {
  const { context, ready, scope } = useTeamContext()

  const query = useQuery({
    queryKey: [...scope, 'summary', departmentId ?? 0],
    queryFn: async () => (await lmsTeamService.summary(context, departmentId)).data,
    enabled: ready,
    placeholderData: keepPreviousData,
  })

  return {
    summary: query.data ?? null,
    loading: ready ? query.isPending : false,
    refreshing: query.isPlaceholderData || (query.isFetching && !query.isPending),
    error: query.isError && !query.data ? toLoadError(query.error, 'Team Learning could not be loaded.') : null,
    retry: () => void query.refetch(),
  }
}

export interface TeamPeopleState {
  rows: TeamPersonRow[]
  meta: TeamPeopleMeta
  loading: boolean
  /** The rows on screen belong to the previous page, filter or search: dim them rather than blank them. */
  refreshing: boolean
  error: TeamLoadError | null
  retry: () => void
}

const NO_ROWS: TeamPersonRow[] = []

/** GET /lms/team/people. Paged on the server; overdue first, then the nearest due date. `enabled` is false for a role that sees totals only. */
export function useTeamPeople(query: TeamPeopleQuery, enabled = true): TeamPeopleState {
  const { context, ready, scope } = useTeamContext()
  const page = query.page ?? 1
  const perPage = query.perPage ?? 25

  const result = useQuery({
    queryKey: [...scope, 'people', query.filter ?? 'all', query.search ?? '', page, perPage, query.departmentId ?? 0],
    queryFn: () => lmsTeamService.people(context, { ...query, page, perPage }),
    enabled: ready && enabled,
    placeholderData: keepPreviousData,
  })

  const rows = result.data?.data ?? NO_ROWS
  const meta = result.data?.meta
  const total = Number(meta?.total ?? rows.length)

  return {
    rows,
    meta: {
      page: Number(meta?.page ?? page),
      per_page: Number(meta?.per_page ?? perPage),
      total,
      last_page: Math.max(1, Number(meta?.last_page ?? Math.ceil(total / perPage))),
      filter: meta?.filter,
      scope: meta?.scope,
    },
    loading: ready && enabled ? result.isPending : false,
    refreshing: result.isPlaceholderData || (result.isFetching && !result.isPending),
    error: result.isError && !result.data ? toLoadError(result.error, 'The people list could not be loaded.') : null,
    retry: () => void result.refetch(),
  }
}

export interface TeamPersonState {
  person: TeamPersonDetail | null
  loading: boolean
  error: TeamLoadError | null
  retry: () => void
}

/** GET /lms/team/people/{userId}. 404 when the person is outside the caller's scope (they left the team, or the link is old). */
export function useTeamPerson(userId: number | null): TeamPersonState {
  const { context, ready, scope } = useTeamContext()

  const query = useQuery({
    queryKey: [...scope, 'person', userId ?? 0],
    queryFn: async () => (await lmsTeamService.person(context, userId as number)).data,
    enabled: ready && userId !== null,
  })

  return {
    person: query.data ?? null,
    loading: userId !== null && ready ? query.isPending : false,
    error: query.isError ? toLoadError(query.error, "This person's courses could not be loaded.") : null,
    retry: () => void query.refetch(),
  }
}

/**
 * The department list of the filter HR and administrators get, from the catalogue's own filter options (the same `hrms_departments` table the Team Learning filter
 * narrows by). Best effort: if it cannot be read the filter is simply not offered, and the screen still shows the whole organization.
 */
export function useTeamDepartments(enabled: boolean) {
  const { context, ready } = useTeamContext()

  const query = useQuery({
    queryKey: ['lms-team-departments', context.subInstituteId],
    queryFn: async () => (await lmsCatalogService.getFilterOptions(context)).data?.departments ?? [],
    enabled: ready && enabled,
    staleTime: 5 * 60_000,
    retry: false,
  })

  return query.data ?? []
}

/* ─── Writes ───────────────────────────────────────────────────────────────── */

export type RequestCourseOutcome =
  | { ok: true; result: TeamRequestCourseResult; message: string }
  /** 409 is a duplicate (already assigned, already waiting, already completed); 404 the person or course is gone; 403 direct assignment was refused. */
  | { ok: false; status: number | null; message: string }

export interface TeamActions {
  /** One in-app reminder. 429 (already reminded today) comes back as `already`, not as a failure. */
  remind: (userId: number, courseId?: number | null) => Promise<ReminderOutcome>
  requestCourse: (payload: TeamRequestCoursePayload) => Promise<RequestCourseOutcome>
}

export function useTeamActions(): TeamActions {
  const { context, scope } = useTeamContext()
  const client = useQueryClient()

  const remind = useCallback(
    async (userId: number, courseId?: number | null): Promise<ReminderOutcome> => {
      try {
        await lmsTeamService.remind(context, userId, courseId ? { course_id: courseId } : {})
        return { kind: 'sent' }
      } catch (error) {
        return reminderOutcomeFromFailure(errorStatus(error), errorText(error, 'The reminder could not be sent.'))
      }
    },
    [context],
  )

  const requestCourse = useCallback(
    async (payload: TeamRequestCoursePayload): Promise<RequestCourseOutcome> => {
      try {
        const response = await lmsTeamService.requestCourse(context, payload)

        // A pending request shows on the person's own list; a direct assignment also moves the counts. Both are cheap to read again.
        await client.invalidateQueries({ queryKey: scope })

        return {
          ok: true,
          result: response.data,
          message: response.message ?? (payload.approve ? 'Course assigned.' : 'Request sent to HR for approval.'),
        }
      } catch (error) {
        return { ok: false, status: errorStatus(error), message: errorText(error, 'The request could not be sent.') }
      }
    },
    [context, client, scope],
  )

  return { remind, requestCourse }
}

/* ─── Reminder ledger ──────────────────────────────────────────────────────── */

export type ReminderEntry =
  | { state: 'sending' }
  | { state: 'sent' }
  | { state: 'already'; message: string }
  | { state: 'gone'; message: string }
  | { state: 'failed'; message: string }

export interface ReminderLedger {
  /** Where each reminder stands, by person and course (reminderKey). A slot with no entry has not been tried in this visit. */
  entries: Record<string, ReminderEntry>
  send: (userId: number, courseId: number | null, name: string) => Promise<void>
  /** A sentence for a polite live region, so a screen-reader user hears what a click did. */
  announcement: string
}

/**
 * One memory of every reminder this visit, shared by the Overview list, the Needs attention tab and the person drawer: a person reminded in one place reads
 * "Reminded" in the others, and a second click cannot go out while the first is in flight. The server throttles per person, per course, per day; this only
 * keeps the screen honest about what it already did (it forgets on reload, and the server's 429 then says so).
 */
export function useReminderLedger(remind: TeamActions['remind'], onSent?: (name: string) => string): ReminderLedger {
  // A ref beside the state: the check "is one already in flight?" must read the latest write, and a state updater runs later than the click.
  const latest = useRef<Record<string, ReminderEntry>>({})
  const [entries, setEntries] = useState<Record<string, ReminderEntry>>({})
  const [announcement, setAnnouncement] = useState('')

  const write = useCallback((key: string, entry: ReminderEntry) => {
    latest.current = { ...latest.current, [key]: entry }
    setEntries(latest.current)
  }, [])

  const send = useCallback(
    async (userId: number, courseId: number | null, name: string) => {
      const key = reminderKey(userId, courseId)
      const existing = latest.current[key]

      // In flight, already sent, or already done today: two quick clicks, or a second tab of the same list, must not send two.
      if (existing && (existing.state === 'sending' || existing.state === 'sent' || existing.state === 'already')) return

      write(key, { state: 'sending' })
      const outcome = await remind(userId, courseId)

      if (outcome.kind === 'sent') {
        write(key, { state: 'sent' })
        setAnnouncement(onSent ? onSent(name) : `Reminder sent to ${name}.`)
        return
      }

      write(key, { state: outcome.kind, message: outcome.message })
      setAnnouncement(`${name}: ${outcome.message}`)
    },
    [remind, onSent, write],
  )

  return { entries, send, announcement }
}
