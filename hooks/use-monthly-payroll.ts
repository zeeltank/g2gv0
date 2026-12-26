'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { isLaravelContextReady } from '@/lib/laravel-context'
import { createBreakdownScheduler, type BreakdownScheduler } from '@/lib/hrms/breakdown-scheduler'
import {
  SUMMARY_KEYS,
  classifyBreakdown,
  daysInPayrollMonth,
  isProRated,
  normalizeDays,
  sanitizeDays,
  type BreakdownResult,
} from '@/lib/hrms/monthly-payroll'
import {
  parseSalaryDataJson,
  payrollEmployeeLabel,
  toMessage,
  useLaravelContext,
  type PayrollOption,
} from '@/hooks/use-payroll-shared'
import {
  payrollService,
  toRecord,
  type MonthlyPayrollEmployee,
  type MonthlyPayrollQuery,
  type MonthlyPayrollSaveRow,
} from '@/services/hrms'

/**
 * `pending`: the pay lines are being worked out. `ready`: they are worked out for the days shown. `no-structure`: the employee has no salary structure
 * for the year (or one with none of the active pay heads), so there is nothing to pay from. `error`: the server could not be asked.
 */
export type RowCalc = 'pending' | 'ready' | 'no-structure' | 'error'

export interface MonthlyPayrollRow {
  employeeId: number | string
  employeeNo: string
  name: string
  department: string
  /** What the days box shows. A string so a half-typed "2." stays what the person typed. */
  totalDay: string
  receivedBy: string
  /** payroll_type_id -> amount for this month */
  values: Record<string, number>
  totalDeduction: number
  totalPayment: number
  /** employee_monthly_salary_data.id, present once the month has been saved. */
  savedId: number | string | null
  isSaved: boolean
  calc: RowCalc
  calcReason: 'missing' | 'no-heads' | null
  calcMessage: string | null
}

/** One pay head as the Payroll Types screen holds it: what the columns are called, and whether the days attended change the amount. */
export interface PayHeadInfo {
  name: string
  kind: 'Earning' | 'Deduction'
  proRated: boolean
}

/** The three synthetic header keys Laravel appends after the payroll type ids. */
export const MONTHLY_SUMMARY_KEYS = SUMMARY_KEYS

/** The pause after the last keystroke before the server is asked. Long enough for "17", short enough to feel live. */
const TYPING_PAUSE_MS = 350

function toMonthlyRow(employee: MonthlyPayrollEmployee): MonthlyPayrollRow {
  const saved = employee.monthlyData ?? null
  const values = parseSalaryDataJson(saved?.employee_salary_data)

  return {
    employeeId: employee.id,
    employeeNo: employee.employee_no ?? '',
    name: payrollEmployeeLabel(employee),
    department: employee.department ?? '-',
    totalDay: String(saved?.total_day ?? employee.totalDay ?? 0),
    receivedBy: saved?.received_by ?? 'Self',
    values,
    totalDeduction: Number(saved?.total_deduction ?? 0) || 0,
    totalPayment: Number(saved?.total_payment ?? 0) || 0,
    savedId: saved?.id ?? null,
    isSaved: Boolean(saved?.id),
    // A saved month is frozen: its figures are what the payslip says. An unsaved row has no figures until the server has worked them out.
    calc: saved?.id ? 'ready' : 'pending',
    calcReason: null,
    calcMessage: null,
  }
}

/**
 * After a save or a delete the register is read again, but the server only knows attendance, not what a person has typed since. A row that was a draft
 * before and is a draft after keeps its days, its "received by" and the figures worked out for them; everything else takes the server's version.
 */
function mergeRows(previous: MonthlyPayrollRow[], fresh: MonthlyPayrollRow[]): MonthlyPayrollRow[] {
  const before = new Map(previous.map((row) => [String(row.employeeId), row]))

  return fresh.map((row) => {
    const old = before.get(String(row.employeeId))
    if (row.isSaved || !old || old.isSaved) return row
    return { ...old, employeeNo: row.employeeNo, name: row.name, department: row.department }
  })
}

type ActionResult = { ok: true; message: string } | { ok: false; message: string }

/**
 * Monthly Payroll - GET /monthly-payroll/create, GET /getMonthlyData,
 * POST /monthly-payroll-store and POST /monthly-payroll-delete/{month}.
 *
 * The register arrives with each employee's attendance-derived days but no pay lines, so the lines are asked for here, row by row, from the server:
 * PF and PT slabs and day-wise pro-rating live in the controller, and on save the controller recomputes every row and refuses figures that differ.
 * `lib/hrms/breakdown-scheduler` decides when those questions are asked (after typing pauses, a few at a time, newest answer wins); this hook turns
 * its answers into row states.
 */
export function useMonthlyPayroll() {
  const resolveContext = useLaravelContext()
  const { user } = useAuth()

  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [busyIds, setBusyIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)
  const [rows, setRows] = useState<MonthlyPayrollRow[]>([])
  const [header, setHeader] = useState<Array<{ id: string; label: string }>>([])
  const [heads, setHeads] = useState<Record<string, PayHeadInfo>>({})
  const [months, setMonths] = useState<string[]>([])
  const [years, setYears] = useState<PayrollOption[]>([])
  const [employeeOptions, setEmployeeOptions] = useState<PayrollOption[]>([])
  const [lastQuery, setLastQuery] = useState<MonthlyPayrollQuery | null>(null)
  /** How many rows were waiting for their pay lines when the register opened, so "37 of 122" has a 122. */
  const [calcTotal, setCalcTotal] = useState(0)

  // What the scheduler's callbacks read. They run long after the render that created them, so they read these, not the render's values.
  const liveRef = useRef({ resolveContext })
  const rowsRef = useRef<MonthlyPayrollRow[]>([])
  const queryRef = useRef<MonthlyPayrollQuery | null>(null)
  const cacheRef = useRef(new Map<string, BreakdownResult>())
  const searchRef = useRef(0)
  const headsLoadedRef = useRef(false)

  useEffect(() => {
    liveRef.current = { resolveContext }
    rowsRef.current = rows
  })

  // Made in an effect, not in render: its callbacks read the refs above, and render must not.
  const schedulerRef = useRef<BreakdownScheduler | null>(null)

  useEffect(() => {
    const scheduler = createBreakdownScheduler<BreakdownResult>({
      concurrency: 4,
      compute: async (key, days) => {
        const query = queryRef.current
        if (!query) throw new Error('Search for a month first.')

        const cacheKey = `${key}|${query.month}|${query.year}|${days}`
        const cached = cacheRef.current.get(cacheKey)
        if (cached) return cached

        const response = await payrollService.getMonthlySalaryBreakdown(liveRef.current.resolveContext(), {
          employeeId: key,
          totalDay: days,
          month: query.month,
          year: query.year,
        })

        const result = classifyBreakdown(response)
        cacheRef.current.set(cacheKey, result)
        return result
      },
      onResult: (key, _days, result) =>
        setRows((previous) =>
          previous.map((row) => {
            if (String(row.employeeId) !== key || row.isSaved) return row
            return result.kind === 'ready'
              ? {
                  ...row,
                  values: result.values,
                  totalDeduction: result.totalDeduction,
                  totalPayment: result.totalPayment,
                  calc: 'ready',
                  calcReason: null,
                  calcMessage: null,
                }
              : { ...row, values: {}, totalDeduction: 0, totalPayment: 0, calc: 'no-structure', calcReason: result.reason, calcMessage: null }
          }),
        ),
      onError: (key, _days, failure) =>
        setRows((previous) =>
          previous.map((row) =>
            String(row.employeeId) === key && !row.isSaved
              ? { ...row, calc: 'error', calcReason: null, calcMessage: toMessage(failure, 'Could not work out this payslip.') }
              : row,
          ),
        ),
    })

    schedulerRef.current = scheduler
    return () => {
      scheduler.cancelAll()
      schedulerRef.current = null
    }
  }, [])

  /** Which heads are pro-rated by days and which are flat amounts, for the column captions. A failure only means the captions are missing. */
  const loadHeads = useCallback(async () => {
    if (headsLoadedRef.current) return
    headsLoadedRef.current = true

    try {
      const response = await payrollService.getPayrollTypes(liveRef.current.resolveContext())
      const list = Array.isArray(response) ? response : (response?.data ?? [])
      const next: Record<string, PayHeadInfo> = {}
      for (const item of list) {
        next[String(item.id)] = {
          name: item.payroll_name ?? '',
          kind: String(item.payroll_type ?? '') === '1' ? 'Earning' : 'Deduction',
          proRated: isProRated(item.day_count),
        }
      }
      setHeads(next)
    } catch {
      headsLoadedRef.current = false
    }
  }, [])

  /**
   * Reads the register. `silent` keeps the rows on screen (a save, a delete or a lock change re-reads without a skeleton) and merges the person's
   * unsaved edits back in; otherwise the screen starts over. `fresh` also forgets every pay line worked out so far (the Search button: the salary
   * structures may have changed since).
   */
  const search = useCallback(
    async (query: MonthlyPayrollQuery, options: { silent?: boolean; fresh?: boolean } = {}) => {
      const { silent = false, fresh = false } = options
      searchRef.current += 1
      const mine = searchRef.current

      if (silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
        setError(null)
        setActionMessage(null)
      }
      if (fresh) cacheRef.current.clear()
      queryRef.current = query
      setLastQuery(query)

      const context = resolveContext()
      if (!isLaravelContextReady(context)) {
        setError('Your session could not be resolved. Please sign in again.')
        setLoading(false)
        setRefreshing(false)
        setSearched(true)
        return
      }

      try {
        const response = await payrollService.getMonthlyPayroll(context, {
          ...query,
          userProfileName: query.userProfileName ?? '',
        })
        // A newer search started while this one was on its way: its answer is the one to show.
        if (mine !== searchRef.current) return

        const headerMap = toRecord<string>(response.header)
        setHeader(
          Object.entries(headerMap)
            .filter(([key]) => !SUMMARY_KEYS.has(key))
            .map(([id, label]) => ({ id, label })),
        )
        setMonths(response.months ?? [])
        setYears(Object.entries(toRecord<string>(response.years)).map(([value, label]) => ({ value, label })))

        const employees = response.employeeDetails ?? []
        setEmployeeOptions(employees.map((employee) => ({ value: String(employee.id), label: payrollEmployeeLabel(employee) })))

        const freshRows = employees.map(toMonthlyRow)
        const previous = rowsRef.current
        const next = silent ? mergeRows(previous, freshRows) : freshRows
        const wasSaved = new Set(previous.filter((row) => row.isSaved).map((row) => String(row.employeeId)))
        const known = new Set(previous.map((row) => String(row.employeeId)))

        if (!silent) schedulerRef.current?.cancelAll()
        setRows(next)

        // Ask for the pay lines of every draft row that has none yet: the rows with days first, then the rest.
        const waiting = next.filter((row) => {
          if (row.isSaved) return false
          return !silent || !known.has(String(row.employeeId)) || wasSaved.has(String(row.employeeId))
        })
        waiting
          .sort((a, b) => Number(Number(b.totalDay) > 0) - Number(Number(a.totalDay) > 0))
          .forEach((row) => schedulerRef.current?.schedule(String(row.employeeId), normalizeDays(row.totalDay), { priority: 'low' }))
        if (silent) next.filter((row) => row.isSaved).forEach((row) => schedulerRef.current?.cancel(String(row.employeeId)))
        if (!silent) setCalcTotal(waiting.length)

        // status_code 0 reaches the client as `status` after is_mobile renames it.
        if (!silent && String(response.status ?? '') === '0' && response.message) setError(response.message)
        setSearched(true)
        void loadHeads()
      } catch (loadError) {
        if (mine !== searchRef.current) return
        setError(toMessage(loadError, 'Failed to load the monthly payroll.'))
        if (!silent) setRows([])
        setSearched(true)
      } finally {
        if (mine === searchRef.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [resolveContext, loadHeads],
  )

  const maxDays = useMemo(() => (lastQuery ? daysInPayrollMonth(lastQuery.month, lastQuery.year) : 31), [lastQuery])

  /** Every keystroke in the days box lands here: the box keeps what was typed at once, and the pay lines follow once the typing pauses. */
  const setDays = useCallback(
    (employeeId: number | string, text: string) => {
      const query = queryRef.current
      const days = sanitizeDays(text, query ? daysInPayrollMonth(query.month, query.year) : 31)
      const key = String(employeeId)

      setRows((previous) =>
        previous.map((row) =>
          String(row.employeeId) === key && !row.isSaved ? { ...row, totalDay: days, calc: 'pending', calcMessage: null } : row,
        ),
      )
      schedulerRef.current?.schedule(key, normalizeDays(days), { delay: TYPING_PAUSE_MS, priority: 'high' })
    },
    [],
  )

  /** Leaving the box: "" becomes 0 and "5." becomes 5, so what is shown is what was asked for. */
  const settleDays = useCallback((employeeId: number | string) => {
    const key = String(employeeId)
    setRows((previous) =>
      previous.map((row) =>
        String(row.employeeId) === key && !row.isSaved && row.totalDay !== normalizeDays(row.totalDay)
          ? { ...row, totalDay: normalizeDays(row.totalDay) }
          : row,
      ),
    )
  }, [])

  const setReceivedBy = useCallback((employeeId: number | string, receivedBy: string) => {
    setRows((previous) =>
      previous.map((row) => (String(row.employeeId) === String(employeeId) ? { ...row, receivedBy } : row)),
    )
  }, [])

  /** Asks again for rows that failed, or whose figures can no longer be trusted. */
  const recalculate = useCallback(
    (employeeIds: Array<number | string>) => {
      const keys = new Set(employeeIds.map(String))
      for (const cacheKey of Array.from(cacheRef.current.keys())) {
        if (keys.has(cacheKey.split('|')[0])) cacheRef.current.delete(cacheKey)
      }

      setRows((previous) =>
        previous.map((row) => (keys.has(String(row.employeeId)) && !row.isSaved ? { ...row, calc: 'pending', calcMessage: null } : row)),
      )
      for (const row of rowsRef.current) {
        if (keys.has(String(row.employeeId)) && !row.isSaved) {
          schedulerRef.current?.schedule(String(row.employeeId), normalizeDays(row.totalDay), { priority: 'high' })
        }
      }
    },
    [],
  )

  const refresh = useCallback(() => (lastQuery ? search(lastQuery, { silent: true }) : undefined), [lastQuery, search])

  const run = useCallback(
    async (action: () => Promise<{ message: string }>, fallback: string, ids: string[], success?: string): Promise<ActionResult> => {
      setBusyIds(ids)
      setError(null)
      setActionMessage(null)

      try {
        const response = await action()
        setActionMessage(success ?? response.message)
        if (lastQuery) await search(lastQuery, { silent: true })
        return { ok: true, message: success ?? response.message }
      } catch (actionError) {
        let message = toMessage(actionError, fallback)
        // The server recomputed and disagreed: the structure changed since these lines were worked out. Work them out again rather than leave stale ones.
        if (/do not match/i.test(message)) {
          recalculate(ids)
          message = `${message} The figures have been refreshed - check them, then generate again.`
        }
        setError(message)
        return { ok: false, message }
      } finally {
        setBusyIds([])
      }
    },
    [lastQuery, search, recalculate],
  )

  /**
   * Saves the draft rows that have figures worked out for the days they show. Never a row still calculating (the server would compare stale figures and
   * refuse the lot) and never one with no salary structure. `only` limits it to some employees: the row's own Generate button.
   */
  const generate = useCallback(
    async (only?: Array<number | string>): Promise<ActionResult> => {
      const refuse = (message: string): ActionResult => {
        setError(message)
        return { ok: false, message }
      }
      if (!lastQuery) return refuse('Search for a month before generating.')

      const wanted = only ? new Set(only.map(String)) : null
      const pool = rows.filter((row) => !row.isSaved && (!wanted || wanted.has(String(row.employeeId))))

      if (pool.some((row) => row.calc === 'pending')) return refuse('Some rows are still calculating. Try again in a moment.')

      const ready = pool.filter((row) => row.calc === 'ready')
      if (ready.length === 0) {
        return refuse(
          pool.length === 0
            ? 'Every row for this month is already generated. Delete a row to regenerate it.'
            : 'Nothing here can be generated yet. A row needs a salary structure, and a calculation that worked.',
        )
      }

      const payload: MonthlyPayrollSaveRow[] = ready.map((row) => ({
        employeeId: row.employeeId,
        totalDay: normalizeDays(row.totalDay),
        totalDeduction: row.totalDeduction,
        totalPayment: row.totalPayment,
        receivedBy: row.receivedBy || 'Self',
        payrollHead: Object.fromEntries(header.map((column) => [column.id, row.values[column.id] ?? 0])),
      }))

      const skipped = pool.length - ready.length
      const single = ready.length === 1 ? ready[0] : null

      return run(
        () => payrollService.saveMonthlyPayroll(liveRef.current.resolveContext(), { month: lastQuery.month, year: lastQuery.year, rows: payload }),
        'Failed to generate the payslips.',
        ready.map((row) => String(row.employeeId)),
        single
          ? `Payslip generated for ${single.name}.`
          : `${ready.length} payslips generated${skipped > 0 ? `; ${skipped} skipped (no salary structure or not calculated)` : ''}.`,
      )
    },
    [lastQuery, rows, header, run],
  )

  const remove = useCallback(
    (row: MonthlyPayrollRow): Promise<ActionResult> => {
      if (!lastQuery || row.savedId === null) {
        return Promise.resolve({ ok: false, message: 'This row has not been saved yet.' })
      }

      return run(
        () =>
          payrollService.deleteMonthlyPayroll(liveRef.current.resolveContext(), {
            month: lastQuery.month,
            year: lastQuery.year,
            entries: [{ dataId: row.savedId as number | string, employeeId: row.employeeId }],
          }),
        'Failed to delete this payroll record.',
        [String(row.employeeId)],
      )
    },
    [lastQuery, run],
  )

  const pendingCount = useMemo(() => rows.filter((row) => row.calc === 'pending').length, [rows])

  return {
    loading,
    refreshing,
    processing: busyIds.length > 0,
    busyIds,
    error,
    actionMessage,
    searched,
    rows,
    header,
    heads,
    months,
    years,
    employeeOptions,
    lastQuery,
    maxDays,
    pendingCount,
    calcTotal,
    currentUserRole: user?.role ?? '',
    search,
    setDays,
    settleDays,
    setReceivedBy,
    recalculate,
    generate,
    remove,
    /** Re-read the register from the top, with a skeleton: the "Try again" of a failed load. */
    retry: () => (lastQuery ? search(lastQuery) : undefined),
    /** Re-read it in place: after a lock or reopen. */
    refresh,
    clearMessages: () => {
      setError(null)
      setActionMessage(null)
    },
  }
}
