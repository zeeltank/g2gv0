'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  scheduleService,
  type ScheduleOverviewCounts,
  type ScheduleOverviewMeta,
  type ScheduleOverviewRow,
  type ScheduleOverviewState,
} from '@/services/hrms/schedules'

const NO_COUNTS: ScheduleOverviewCounts = { all: 0, unset: 0, drift: 0, custom: 0, pending: 0 }

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export type ScheduleOverviewInitial = {
  state?: ScheduleOverviewState
  departmentId?: string
  shiftId?: string
}

/**
 * Everyone's week at a glance: GET /attendance/admin/schedule-overview.
 *
 * One request fills the table AND the counts that sit above it ("38 have no schedule, 6 have drifted"),
 * so the chips and the rows can never disagree. Paged on people.
 *
 * Two guards keep it honest:
 *   - the search box types faster than the request returns, so only the newest request may land;
 *   - the filters reset the page, because page 4 of a smaller list does not exist.
 *
 * No role check here. The route carries profile:admin,hr, and a refusal is shown in the server's words.
 */
export function useScheduleOverview(initial: ScheduleOverviewInitial = {}) {
  const { user, isLoading: authLoading } = useAuth()

  const [state, setStateRaw] = useState<ScheduleOverviewState>(initial.state ?? 'all')
  const [departmentId, setDepartmentIdRaw] = useState(initial.departmentId ?? 'all')
  const [shiftId, setShiftIdRaw] = useState(initial.shiftId ?? 'all')
  const [search, setSearchRaw] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPageRaw] = useState(25)

  const [rows, setRows] = useState<ScheduleOverviewRow[]>([])
  const [meta, setMeta] = useState<Omit<ScheduleOverviewMeta, 'counts'>>({ page: 1, per_page: 25, total: 0, total_pages: 1 })
  const [counts, setCounts] = useState<ScheduleOverviewCounts>(NO_COUNTS)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const seq = useRef(0)

  const load = useCallback(
    async (options?: { quiet?: boolean }) => {
      if (authLoading || !user) return
      const mine = seq.current + 1
      seq.current = mine

      if (!options?.quiet) setIsLoading(true)
      setError(null)

      try {
        const response = await scheduleService.overview(getLaravelContext(user), {
          state,
          departmentId,
          shiftId,
          search: search.trim() || undefined,
          page,
          perPage,
        })
        if (mine !== seq.current) return

        const data = response.data
        setRows(data?.employees ?? [])
        setCounts({ ...NO_COUNTS, ...(data?.meta?.counts ?? {}) })
        setMeta({
          page: data?.meta?.page ?? page,
          per_page: data?.meta?.per_page ?? perPage,
          total: data?.meta?.total ?? (data?.employees?.length ?? 0),
          total_pages: data?.meta?.total_pages ?? 1,
        })
      } catch (caught) {
        if (mine !== seq.current) return
        setError(toMessage(caught, 'Could not load the schedules.'))
        setRows([])
      } finally {
        if (mine === seq.current) setIsLoading(false)
      }
    },
    [authLoading, user, state, departmentId, shiftId, search, page, perPage],
  )

  /*
   * Deferred by a tick, and the search waits for a pause in typing - the same two reasons as every
   * loader on this desk (a setState straight from an effect is a cascading render; a request per
   * keystroke is a race).
   */
  useEffect(() => {
    const handle = setTimeout(() => void load(), search ? 300 : 0)
    return () => clearTimeout(handle)
  }, [load, search])

  const setState = useCallback((next: ScheduleOverviewState) => { setPage(1); setStateRaw(next) }, [])
  const setDepartmentId = useCallback((next: string) => { setPage(1); setDepartmentIdRaw(next) }, [])
  const setShiftId = useCallback((next: string) => { setPage(1); setShiftIdRaw(next) }, [])
  const setSearch = useCallback((next: string) => { setPage(1); setSearchRaw(next) }, [])
  const setPerPage = useCallback((next: number) => { setPage(1); setPerPageRaw(next) }, [])

  return {
    rows, meta, counts, isLoading, error,
    state, setState,
    departmentId, setDepartmentId,
    shiftId, setShiftId,
    search, setSearch,
    page, setPage,
    perPage, setPerPage,
    refresh: load,
    setError,
  }
}
