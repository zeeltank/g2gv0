'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  assignmentService,
  type LmsAssignment,
  type AssignmentStats,
} from '@/services/lms/assignment'
import { statusRefusalText } from '@/lib/lms/assignment-status-reason'

/**
 * What a hand-set status change answered. `message` is the server's own words
 * when it refused (a 422 about the reason, a 403, a 404) so the dialog that asked
 * can show them where the person is looking, instead of a console line.
 */
export interface StatusChangeResult {
  ok: boolean
  message?: string
}

/* ------------------------------------------------------------------ *
 * Hook
 * ------------------------------------------------------------------ */

export interface AssignmentFilters {
  search: string
  assignmentType: string
  learningType: string
  status: string
  department: string
  dueDate: string
  assignedBy: string
  quickFilter: string
}

const DEFAULT_FILTERS: AssignmentFilters = {
  search: '',
  assignmentType: 'All',
  learningType: 'All',
  status: 'All',
  department: 'All',
  dueDate: '',
  assignedBy: 'All',
  quickFilter: '',
}

export interface UseAssignmentsReturn {
  loading: boolean
  error: string | null
  assignments: LmsAssignment[]
  /**
   * Change one assignment's status, from the row menu. An audited override
   * (LMS-137): `reason` is required (5 to 500 characters) and recorded.
   */
  changeStatus: (id: number, status: string, reason: string) => Promise<StatusChangeResult>
  /**
   * The values the three previously-hardcoded filters can actually offer.
   *
   * Derived from the loaded rows rather than fetched, so the dropdown can
   * never present a value that would return an empty list.
   */
  departmentOptions: string[]
  assignedByOptions: string[]
  learningTypeOptions: string[]
  stats: AssignmentStats | null
  filters: AssignmentFilters
  selectedIds: string[]
  activeTab: string

  setActiveTab: (tab: string) => void
  setSelectedIds: (ids: string[]) => void
  setFilter: <K extends keyof AssignmentFilters>(key: K, value: AssignmentFilters[K]) => void
  applyFilters: () => void
  resetFilters: () => void
  setQuickFilter: (filter: string) => void

  /** Same rule for the selected rows: one reason, one audit row per assignment. */
  handleBulkUpdate: (status: string, reason: string) => Promise<StatusChangeResult>
  handleSearch: (term: string) => void
  retry: () => void
}

/** The Laravel context is rebuilt per call - it reads live storage, not React state. */
function useLaravelContext() {
  const { user } = useAuth()
  return useCallback(() => getLaravelContext(user), [user])
}

export function useAssignments(): UseAssignmentsReturn {
  const resolveContext = useLaravelContext()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [assignments, setAssignments] = useState<LmsAssignment[]>([])
  const [stats, setStats] = useState<AssignmentStats | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState('queue')
  const [filters, setFilters] = useState<AssignmentFilters>({ ...DEFAULT_FILTERS })

  const load = useCallback(async (searchTerm?: string) => {
    const context = resolveContext()

    if (!isLaravelContextReady(context)) {
      setLoading(false)
      setError('Your session has expired. Sign in again to load assignments.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const [assignmentsResponse, statsResponse] = await Promise.all([
        assignmentService.getAssignments(context, {
          ...(searchTerm ? { search: searchTerm } : {}),
        }),
        assignmentService.getStats(context),
      ])

      setAssignments(assignmentsResponse?.data ?? [])
      setStats(statsResponse?.data ?? null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load assignments'
      setError(message)
      console.error('[useAssignments] load failed:', err)
    } finally {
      setLoading(false)
    }
  }, [resolveContext])

  useEffect(() => {
    // Deferred so the first setState lands outside the effect body, matching
    // the pattern the other data hooks use for react-hooks/set-state-in-effect.
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  const handleSearch = useCallback(
    (term: string) => {
      setFilters((prev) => ({ ...prev, search: term }))
      void load(term)
    },
    [load],
  )

  const handleBulkUpdate = useCallback(
    async (status: string, reason: string): Promise<StatusChangeResult> => {
      if (selectedIds.length === 0) return { ok: false, message: 'Select at least one assignment.' }

      const context = resolveContext()
      if (!isLaravelContextReady(context)) {
        return { ok: false, message: 'Your session has expired. Sign in again to change a status.' }
      }

      try {
        /*
         * `selectedIds` ARE ASSIGNMENT IDS. They were row indices.
         *
         * This used to read `assignments[Number(idx)]?.id`, which was wrong on
         * two counts at once: the DataTable renders `pagedAssignments` — a page
         * of a filtered list — while `assignments` here is the unpaged filtered
         * list, so on page 2 the indices resolved to page 1's rows and the
         * status of the wrong assignments was changed. Silently, with a success
         * message.
         *
         * The table now passes getRowId, so the ids arrive real and the
         * translation step is not just unnecessary but harmful.
         */
        const actualIds = selectedIds
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0)

        if (actualIds.length === 0) return { ok: false, message: 'Select at least one assignment.' }

        await assignmentService.bulkUpdateStatus(context, actualIds, status, reason)
        setSelectedIds([])
        await load()
        return { ok: true }
      } catch (err) {
        console.error('[useAssignments] bulk update failed:', err)
        // The server's own words (a 422 about the reason, or its refusal of a non-admin).
        return { ok: false, message: statusRefusalText(err) }
      }
    },
    [selectedIds, resolveContext, load],
  )

  /**
   * Change ONE assignment's status.
   *
   * `assignmentService.updateStatus` wrapped POST /lmsAssignment/updateStatus/{id}
   * and had zero callers, so the only way to change a single assignment was to
   * tick its checkbox and use a bulk action — and the row menu that should
   * have done it had no onClick at all.
   */
  const changeStatus = useCallback(
    async (id: number, status: string, reason: string): Promise<StatusChangeResult> => {
      const context = resolveContext()
      if (!isLaravelContextReady(context)) {
        return { ok: false, message: 'Your session has expired. Sign in again to change a status.' }
      }

      try {
        await assignmentService.updateStatus(context, id, status, reason)
        await load()
        return { ok: true }
      } catch (err) {
        console.error('[useAssignments] status change failed:', err)
        return { ok: false, message: statusRefusalText(err) }
      }
    },
    [resolveContext, load],
  )

  const setFilter = useCallback(
    <K extends keyof AssignmentFilters>(key: K, value: AssignmentFilters[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }))
    },
    [],
  )

  /*
   * Apply Filters refetches on the server-side term and lets the rest narrow
   * the result client-side.
   *
   * The other five filters are applied by `filteredAssignments` below, which
   * recomputes on every keystroke anyway - so the button is a refresh, not the
   * thing that makes filtering happen. That is fine, and it is now TRUE of
   * every control in the sidebar rather than three of six.
   */
  const applyFilters = useCallback(() => {
    void load(filters.search)
  }, [filters.search, load])

  const resetFilters = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS })
    void load()
  }, [load])

  const setQuickFilter = useCallback(
    (filter: string) => {
      setFilters((prev) => ({
        ...prev,
        quickFilter: prev.quickFilter === filter ? '' : filter,
        status: prev.quickFilter === filter ? 'All' : filter,
      }))
      // Quick filters apply immediately
      void load()
    },
    [load],
  )

  const retry = useCallback(() => {
    void load()
  }, [load])

  // Client-side filtering for sidebar filters
  /*
   * The Department and Assigned By dropdowns each offered exactly one option,
   * `[{label:'All'}]`, hardcoded in the component - so a working filter sat
   * behind an input that could never express anything but "All".
   *
   * Derived from the rows actually loaded rather than fetched separately: the
   * list is what the filter narrows, so offering a value that is not in it
   * would produce a guaranteed-empty result.
   */
  const distinct = (pick: (a: LmsAssignment) => string | null | undefined) =>
    Array.from(new Set(assignments.map(pick).filter((v): v is string => Boolean(v && v.trim()))))
      .sort((a, b) => a.localeCompare(b))

  const departmentOptions = distinct((a) => a.department)
  const assignedByOptions = distinct((a) => a.assigned_by)
  const learningTypeOptions = distinct((a) => a.assignment_type)

  const filteredAssignments = assignments.filter((a) => {
    if (filters.assignmentType !== 'All' && a.assignment_type !== filters.assignmentType)
      return false
    if (filters.status !== 'All' && a.status !== filters.status) return false
    if (filters.quickFilter) {
      if (filters.quickFilter === 'Overdue' && a.status !== 'Overdue') return false
      if (filters.quickFilter === 'In Progress' && a.status !== 'In Progress') return false
      if (filters.quickFilter === 'Completed' && a.status !== 'Completed') return false
      if (filters.quickFilter === 'Not Started' && a.status !== 'Not Started') return false
      if (
        filters.quickFilter === 'Due Today' &&
        a.due_date &&
        new Date(a.due_date).toDateString() !== new Date().toDateString()
      )
        return false
      if (filters.quickFilter === 'Due This Week') {
        const today = new Date()
        const weekEnd = new Date(today)
        weekEnd.setDate(today.getDate() + (7 - today.getDay()))
        if (!a.due_date || new Date(a.due_date) > weekEnd || new Date(a.due_date) < today)
          return false
      }
    }
    if (filters.assignedBy !== 'All' && a.assigned_by !== filters.assignedBy) return false

    /*
     * ── THREE FILTERS THAT WERE COLLECTED AND NEVER READ ────────────────
     *
     * `learningType`, `department` and `dueDate` were bound to controls in the
     * sidebar, stored in state, and referenced NOWHERE in this predicate. A
     * user could set all three, press the prominent "Apply Filters" button,
     * and watch the list refetch identically — half that sidebar did nothing.
     */
    if (filters.learningType !== 'All' && a.assignment_type !== filters.learningType) return false

    if (filters.department !== 'All' && (a.department ?? '') !== filters.department) return false

    if (filters.dueDate) {
      // Everything due ON OR BEFORE the chosen date. A learner chasing
      // deadlines wants "what is due by Friday", not "what is due exactly on
      // Friday" - and an assignment with no due date is never overdue.
      if (!a.due_date) return false
      if (new Date(a.due_date) > new Date(filters.dueDate)) return false
    }

    return true
  })

  return {
    loading,
    error,
    assignments: filteredAssignments,
    changeStatus,
    departmentOptions,
    assignedByOptions,
    learningTypeOptions,
    stats,
    filters,
    selectedIds,
    activeTab,

    setActiveTab,
    setSelectedIds,
    setFilter,
    applyFilters,
    resetFilters,
    setQuickFilter,

    handleBulkUpdate,
    handleSearch,
    retry,
  }
}
