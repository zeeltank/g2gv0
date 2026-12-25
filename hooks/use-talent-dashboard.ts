'use client'

import { useCallback, useMemo, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { talentDashboardService } from '@/services/talent'
import type {
  TalentDashboardData,
  TalentDashboardFilterData,
  TalentDashboardQuery,
} from '@/types/talent-dashboard'

/** Laravel's `date` rule expects Y-m-d, not an ISO timestamp. */
export function toDateParam(date: Date) {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function endOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

/** "1 May - 31 May 2025" - what the date-range button shows. */
export function formatRangeLabel(from: string, to: string) {
  const fromDate = new Date(from)
  const toDate = new Date(to)

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    return `${from} - ${to}`
  }

  const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' })
  const full = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

  return `${day.format(fromDate)} - ${full.format(toDate)}`
}

export interface TalentDashboardFilters {
  departmentId: string
  /** The id of one of the organisation's centers, or 'all'. Sent as `location_id`. */
  centerId: string
  businessUnit: string
  from: string
  to: string
}

const DEFAULT_FILTERS: TalentDashboardFilters = {
  departmentId: 'all',
  centerId: 'all',
  businessUnit: 'all',
  from: toDateParam(startOfMonth()),
  to: toDateParam(endOfMonth()),
}

/** The period the page opens on, this month: an empty date in the "More filters" popover means this one. */
const DEFAULT_RANGE = { from: DEFAULT_FILTERS.from, to: DEFAULT_FILTERS.to }

function toQuery(filters: TalentDashboardFilters): TalentDashboardQuery {
  return {
    // 'all' is the UI's no-filter sentinel; the service strips it before sending.
    department_id: filters.departmentId,
    location_id: filters.centerId,
    from: filters.from,
    to: filters.to,
  }
}

/**
 * The Talent Management dashboard.
 *
 * One request for all six sections (GET /api/talent/dashboard), plus a second
 * for the real filter options. Both are gated on a complete Laravel session:
 * firing before login would 401 and surface as an error state on a page the
 * user has not finished authenticating into.
 */
export function useTalentDashboard() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [filters, setFilters] = useState<TalentDashboardFilters>(DEFAULT_FILTERS)

  const ready = useMemo(() => isLaravelContextReady(getLaravelContext(user)), [user])

  const query = useQuery({
    queryKey: ['talent-dashboard', filters.departmentId, filters.centerId, filters.from, filters.to],
    queryFn: () => talentDashboardService.getDashboard(toQuery(filters)),
    enabled: ready,
    // Changing a filter (a Center, a Department) keeps the page and the dropdown being used on screen while the new answer comes, instead of swapping the whole page for a skeleton
    // (which also took the keyboard focus away from the dropdown). `stale` says the figures shown are still the previous filter's.
    placeholderData: keepPreviousData,
  })

  const filterOptions = useQuery({
    queryKey: ['talent-dashboard-filters'],
    queryFn: () => talentDashboardService.getFilters(),
    enabled: ready,
    // Departments change far less often than the metrics.
    staleTime: 5 * 60 * 1000,
  })

  const setFilter = useCallback(
    <K extends keyof TalentDashboardFilters>(key: K, value: TalentDashboardFilters[K]) => {
      setFilters((current) => ({ ...current, [key]: value }))
    },
    [],
  )

  const setRange = useCallback((from: string, to: string) => {
    setFilters((current) => ({ ...current, from, to }))
  }, [])

  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), [])

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['talent-dashboard'] }),
    [queryClient],
  )

  const data: TalentDashboardData | null = query.data?.data ?? null
  const options: TalentDashboardFilterData | null = filterOptions.data ?? null

  return {
    data,
    meta: query.data?.meta ?? { from: filters.from, to: filters.to, center: null },
    options,
    filters,
    setFilter,
    setRange,
    resetFilters,
    rangeLabel: formatRangeLabel(filters.from, filters.to),
    /** True while the page differs from the way it opens (a department, a center, or another period than this month): the filter row draws "Clear filters" only then. */
    filtered:
      filters.departmentId !== DEFAULT_FILTERS.departmentId
      || filters.centerId !== DEFAULT_FILTERS.centerId
      || filters.from !== DEFAULT_RANGE.from
      || filters.to !== DEFAULT_RANGE.to,
    defaultRange: DEFAULT_RANGE,
    /** True only while there is nothing to show - a refetch keeps the old data. */
    loading: query.isPending && ready,
    fetching: query.isFetching,
    /** The figures on screen belong to the previous filter: the new answer has not come yet. */
    stale: query.isPlaceholderData,
    optionsLoading: filterOptions.isPending && ready,
    error: query.error instanceof Error ? query.error.message : null,
    /** Session not yet established: render the signed-out prompt, not an error. */
    unauthenticated: !ready,
    refresh,
  }
}
