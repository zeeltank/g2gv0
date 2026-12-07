'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  competencyCommandCenterService,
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
