'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { rangeFor } from '@/components/shared/dashboard/calendar-days'
import { ApiError } from '@/services/core'
import {
  competencyCommandCenterService,
  type CommandCenterAnalytics,
  type CommandCenterCalendarEvent,
  type CommandCenterData,
  type CompetencyFilterOptions,
  type CompetencyFilters,
  type DashboardView,
} from '@/services/competency'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/** The Laravel context is rebuilt per call - it reads live storage, not React state. */
function useLaravelContext() {
  const { user } = useAuth()
  return useCallback(() => getLaravelContext(user), [user])
}

export interface CompetencyCommandCenterState {
  loading: boolean
  error: string | null
  data: CommandCenterData | null
  filterOptions: CompetencyFilterOptions | null
  filterOptionsLoading: boolean
  retry: () => void
}

/**
 * `view` is DA4's "whose figures": 'my_reports' asks the server for the signed-in manager's direct reports only; omitted or 'organisation' is exactly the call this hook always made.
 */
export function useCompetencyCommandCenter(filters: CompetencyFilters, view: DashboardView = 'organisation'): CompetencyCommandCenterState {
  const resolveContext = useLaravelContext()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<CommandCenterData | null>(null)

  const [filterOptions, setFilterOptions] = useState<CompetencyFilterOptions | null>(null)
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(true)

  // Serialised so the effect only refires when a filter value actually changes.
  const filterKey = JSON.stringify(filters)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const response = await competencyCommandCenterService.getCommandCenter(
        resolveContext(),
        JSON.parse(filterKey) as CompetencyFilters,
        view,
      )
      setData(response.data)
    } catch (loadError) {
      setError(toMessage(loadError, 'Failed to load the competency command center.'))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [filterKey, view, resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  // Filter options are tenant-wide - loaded once, independent of the filters.
  const loadFilters = useCallback(async () => {
    setFilterOptionsLoading(true)

    try {
      const response = await competencyCommandCenterService.getFilters(resolveContext())
      setFilterOptions(response.data)
    } catch {
      setFilterOptions(null)
    } finally {
      setFilterOptionsLoading(false)
    }
  }, [resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      loadFilters()
    })
  }, [loadFilters])

  return {
    loading,
    error,
    data,
    filterOptions,
    filterOptionsLoading,
    retry: load,
  }
}

/* ------------------------------------------------------------------ *
 * The Dashboard's calendar feed
 * ------------------------------------------------------------------ */

export type CommandCenterCalendarStatus = 'loading' | 'ready' | 'error' | 'unavailable'

export interface CommandCenterCalendarState {
  status: CommandCenterCalendarStatus
  events: CommandCenterCalendarEvent[]
  retry: () => void
}

/**
 * The dated things on the calendar for the month on screen, narrowed by the same filters and team view as the figures.
 *
 * It is its own request on purpose: a calendar that is slow, or missing on an older server, must never blank the rest of the page. A 404 means the server does not have the route yet
 * and is reported as "unavailable" (a statement of fact), not as an error to retry. While the next month loads the previous events stay on screen, so the calendar does not flicker.
 * A response that arrives after a newer request was made is ignored, so quickly paging through months can never show the wrong month's events.
 */
export function useCommandCenterCalendar(
  filters: CompetencyFilters,
  view: DashboardView,
  month: Date,
  today: Date,
): CommandCenterCalendarState {
  const resolveContext = useLaravelContext()
  const [status, setStatus] = useState<CommandCenterCalendarStatus>('loading')
  const [events, setEvents] = useState<CommandCenterCalendarEvent[]>([])
  const latest = useRef(0)

  const filterKey = JSON.stringify(filters)
  const range = rangeFor(month, today)

  const load = useCallback(async () => {
    const mine = ++latest.current
    setStatus((prev) => (prev === 'ready' ? prev : 'loading'))

    try {
      const response = await competencyCommandCenterService.getCalendar(
        resolveContext(),
        { from: range.from, to: range.to },
        JSON.parse(filterKey) as CompetencyFilters,
        view,
      )
      if (mine !== latest.current) return
      setEvents(Array.isArray(response.data?.events) ? response.data.events : [])
      setStatus('ready')
    } catch (loadError) {
      if (mine !== latest.current) return
      setEvents([])
      setStatus(loadError instanceof ApiError && loadError.status === 404 ? 'unavailable' : 'error')
    }
  }, [filterKey, view, range.from, range.to, resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  return { status, events, retry: load }
}

/* ------------------------------------------------------------------ *
 * The Dashboard's charts
 * ------------------------------------------------------------------ */

export type CommandCenterAnalyticsStatus = 'loading' | 'ready' | 'error' | 'unavailable'

export interface CommandCenterAnalyticsState {
  status: CommandCenterAnalyticsStatus
  data: CommandCenterAnalytics | null
  retry: () => void
}

/**
 * The figures behind the charts (ratings by month, rating levels, what falls due by month), narrowed by the same filters and team view as the figures.
 *
 * Its own request, for the same reason as the calendar: a slow or missing chart feed must never blank the figures. A 404 means the server does not have the route yet and is reported
 * as "unavailable", not as an error to retry. While a new filter loads the previous charts stay on screen; a response that arrives after a newer request was made is ignored.
 */
export function useCommandCenterAnalytics(filters: CompetencyFilters, view: DashboardView): CommandCenterAnalyticsState {
  const resolveContext = useLaravelContext()
  const [status, setStatus] = useState<CommandCenterAnalyticsStatus>('loading')
  const [data, setData] = useState<CommandCenterAnalytics | null>(null)
  const latest = useRef(0)

  const filterKey = JSON.stringify(filters)

  const load = useCallback(async () => {
    const mine = ++latest.current
    setStatus((prev) => (prev === 'ready' ? prev : 'loading'))

    try {
      const response = await competencyCommandCenterService.getAnalytics(resolveContext(), JSON.parse(filterKey) as CompetencyFilters, view)
      if (mine !== latest.current) return
      setData(response.data ?? null)
      setStatus('ready')
    } catch (loadError) {
      if (mine !== latest.current) return
      setData(null)
      setStatus(loadError instanceof ApiError && loadError.status === 404 ? 'unavailable' : 'error')
    }
  }, [filterKey, view, resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  return { status, data, retry: load }
}
