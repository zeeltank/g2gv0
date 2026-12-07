'use client'

/**
 * The Capability Gap Inbox's fourth tab: courses that have lessons and no valid assessment (Track EV-B, 7 Dec 2026).
 *
 * One list call (every status; the tab filters client-side, like the competency tabs do) and four actions: dismiss with a reason, reopen a dismissal, look up the
 * assessments that could be linked, and link one. Every action reloads the list afterwards, so what the screen shows is what the server holds.
 *
 * Works against an older server: one that ignores `kind=assessment` answers the competency rows (no `kind` echoed), which are NOT drawn here; the hook then reports
 * `available: false` and the tab says so instead of showing the wrong rows.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  capabilityGapInboxService,
  type CourseAssessmentAlertRow,
  type CourseAssessmentAlertSummary,
  type LinkableAssessment,
  type LinkAssessmentResult,
} from '@/services/lms/capability-gap'

const EMPTY_SUMMARY: CourseAssessmentAlertSummary = { open: 0, resolved: 0, dismissed: 0, learners_waiting: 0 }

export interface CourseAssessmentAlertsState {
  loading: boolean
  error: string | null
  rows: CourseAssessmentAlertRow[]
  summary: CourseAssessmentAlertSummary
  /** False when the server cannot serve this tab (older server, or its tables are not created yet). */
  available: boolean
  suggestedPassMark: number
  acting: boolean
  actionError: string | null
  clearActionError: () => void
  retry: () => void
  dismiss: (id: number, reason: string) => Promise<{ ok: boolean }>
  reopen: (id: number) => Promise<{ ok: boolean }>
  loadPapers: (id: number, search?: string) => Promise<LinkableAssessment[]>
  link: (id: number, paperId: number) => Promise<{ ok: boolean; result?: LinkAssessmentResult; message?: string }>
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

export function useCourseAssessmentAlerts(): CourseAssessmentAlertsState {
  const { user } = useAuth()
  // memoised on the user: a bare getLaravelContext() call here would be a new object every render and the load effect below would refetch for ever
  const resolveContext = useCallback(() => getLaravelContext(user), [user])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<CourseAssessmentAlertRow[]>([])
  const [summary, setSummary] = useState<CourseAssessmentAlertSummary>(EMPTY_SUMMARY)
  const [available, setAvailable] = useState(true)
  const [suggestedPassMark, setSuggestedPassMark] = useState(60)
  const [acting, setActing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const context = resolveContext()
    if (!isLaravelContextReady(context)) {
      setLoading(false)
      setError('Your session has expired. Sign in again to load this tab.')
      return
    }

    setLoading(true)
    setError(null)
    try {
      const response = await capabilityGapInboxService.listAssessmentAlerts(context, 'all')
      const served = response?.kind === 'assessment' && response.ready !== false
      setAvailable(served)
      setRows(served ? (response.data ?? []) : [])
      setSummary(served ? (response.summary ?? EMPTY_SUMMARY) : EMPTY_SUMMARY)
      if (typeof response?.suggested_pass_mark === 'number') setSuggestedPassMark(response.suggested_pass_mark)
    } catch (err) {
      setError(messageOf(err, 'Failed to load the courses that need an assessment'))
      console.error('[useCourseAssessmentAlerts] load failed:', err)
    } finally {
      setLoading(false)
    }
  }, [resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  const act = useCallback(
    async <T,>(work: () => Promise<T>, failure: string): Promise<{ ok: true; value: T } | { ok: false; message: string }> => {
      setActing(true)
      setActionError(null)
      try {
        const value = await work()
        await load()
        return { ok: true as const, value }
      } catch (err) {
        const message = messageOf(err, failure)
        setActionError(message)
        return { ok: false as const, message }
      } finally {
        setActing(false)
      }
    },
    [load],
  )

  const dismiss = useCallback(
    async (id: number, reason: string) => {
      const context = resolveContext()
      if (!isLaravelContextReady(context)) return { ok: false }
      const done = await act(() => capabilityGapInboxService.dismissAssessmentAlert(context, id, reason), 'Could not dismiss this alert.')
      return { ok: done.ok }
    },
    [resolveContext, act],
  )

  const reopen = useCallback(
    async (id: number) => {
      const context = resolveContext()
      if (!isLaravelContextReady(context)) return { ok: false }
      const done = await act(() => capabilityGapInboxService.reopenAssessmentAlert(context, id), 'Could not reopen this alert.')
      return { ok: done.ok }
    },
    [resolveContext, act],
  )

  const loadPapers = useCallback(
    async (id: number, search?: string) => {
      const context = resolveContext()
      if (!isLaravelContextReady(context)) return []
      try {
        const response = await capabilityGapInboxService.linkableAssessments(context, id, search)
        return response?.data ?? []
      } catch {
        return []
      }
    },
    [resolveContext],
  )

  const link = useCallback(
    async (id: number, paperId: number) => {
      const context = resolveContext()
      if (!isLaravelContextReady(context)) return { ok: false }
      const done = await act(() => capabilityGapInboxService.linkAssessment(context, id, paperId), 'Could not link this assessment.')
      return done.ok ? { ok: true, result: done.value.data, message: done.value.message } : { ok: false, message: done.message }
    },
    [resolveContext, act],
  )

  return useMemo(
    () => ({
      loading, error, rows, summary, available, suggestedPassMark, acting, actionError,
      clearActionError: () => setActionError(null),
      retry: () => void load(),
      dismiss, reopen, loadPapers, link,
    }),
    [loading, error, rows, summary, available, suggestedPassMark, acting, actionError, load, dismiss, reopen, loadPapers, link],
  )
}
