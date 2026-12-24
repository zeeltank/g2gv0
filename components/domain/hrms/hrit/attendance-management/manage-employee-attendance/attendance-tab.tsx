'use client'

import * as React from 'react'
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Printer,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MonthPicker } from '@/components/ui/month-picker'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { csvText, downloadCsv } from '@/domain/hrms/hrit/payroll-management/shared/payroll-shell'
import { RegularisationQueue } from '@/domain/hrms/hrit/attendance-management/attendance-tracking/components/regularisation-queue'
import {
  STATUS_HELP,
  STATUS_LABEL,
  statusClass,
  statusLabel,
  type AttendanceDayStatus,
} from '@/domain/hrms/hrit/attendance-management/shared/attendance-day-status'
import type { TileDensity } from '@/domain/hrms/hrit/attendance-management/shared/attendance-day-tile'
import type { useAttendanceAdmin } from '@/hooks/use-attendance-admin'
import { cn } from '@/lib/utils'
import type {
  AttendanceGridCell,
  AttendanceGridDay,
  AttendanceGridEmployee,
} from '@/services/hrms'
import { MonthGrid } from './month-grid'

export type AttendanceAdmin = ReturnType<typeof useAttendanceAdmin>

/** localStorage key for the grid density. Namespaced, so it cannot collide. */
const DENSITY_KEY = 'g2g.mea.density'

/**
 * The month, everybody down and every day across: the HR attendance grid.
 *
 * ── AN ATTENDANCE EDIT IS A PAY EDIT ────────────────────────────────────────
 *
 * `timestamp_diff` is read by PayrollController, and a corrected 2nd-Saturday punch-in changes the late
 * count that is SUBTRACTED from payable days. The correction dialog says so where it is true, and every
 * change is recorded with its before-image and a required reason.
 *
 * ── NO SCHEDULE IS NOT AN ABSENCE ───────────────────────────────────────────
 *
 * A person nobody has set a week for reads "No roster" in its own colour, with a count above the grid
 * and a way to the Schedules tab. It is the difference between telling HR someone has nine absences and
 * telling them nobody recorded which days that person works.
 *
 * Lateness is the server's own verdict (`is_late`, `late_minutes`) when it sends one, so this grid, the
 * monthly report and Attendance Tracking say the same thing about the same punch.
 */
export function AttendanceTab({
  admin,
  onOpenEmployee,
  onPick,
  onGoToSchedules,
}: {
  admin: AttendanceAdmin
  onOpenEmployee: (employee: AttendanceGridEmployee, month: string) => void
  onPick: (employee: AttendanceGridEmployee, date: string, cell: AttendanceGridCell) => void
  onGoToSchedules: () => void
}) {
  const {
    month, setMonth, monthLabel,
    departmentId, setDepartmentId, departments,
    search, setSearch,
    page, setPage, perPage, setPerPage,
    days, employees, meta,
    isLoading,
    refresh,
    correctMany, isSaving,
  } = admin

  const [selected, setSelected] = React.useState<number[]>([])

  /**
   * How tall a day cell is. Persisted, because it is a per-person preference. Read inside try/catch, and
   * so is the write: localStorage throws outright in a few real contexts (private browsing, blocked site
   * data, an embedded webview) and an unguarded read would take the whole desk down to remember a row height.
   */
  const [density, setDensity] = React.useState<TileDensity>(() => {
    try {
      const stored = window.localStorage.getItem(DENSITY_KEY)
      return stored === 'comfortable' || stored === 'times' || stored === 'roomy' ? stored : 'compact'
    } catch {
      return 'compact'
    }
  })

  const changeDensity = React.useCallback((value: TileDensity) => {
    setDensity(value)
    try {
      window.localStorage.setItem(DENSITY_KEY, value)
    } catch {
      // See above.
    }
  }, [])

  /*
   * The selection, narrowed to who is actually on screen. DERIVED, not reset by an effect: ticking three
   * people, changing the department filter and pressing the bulk action must not write to three employees
   * you are no longer looking at. The raw state is kept so that paging away and back restores the ticks.
   */
  const visible = React.useMemo(() => new Set(employees.map((employee) => employee.user_id)), [employees])
  const effective = React.useMemo(() => selected.filter((userId) => visible.has(userId)), [selected, visible])

  const exportCsv = () => {
    downloadCsv(
      `attendance-${month}.csv`,
      ['Employee', 'Code', 'Department', 'Roster set', ...days.map((d) => `${d.day_of} ${d.weekday}`)],
      employees.map((employee) => [
        csvText(employee.name),
        // csvText on every code and time: an employee code like 0012 and a time like 09:15 are both
        // mangled into something else by a spreadsheet that reads them as a number or a duration.
        csvText(employee.employee_code ?? ''),
        csvText(employee.department_name ?? ''),
        employee.has_roster ? 'Yes' : 'No',
        ...days.map((d) => {
          const cell = employee.days[d.date]
          if (!cell) return csvText('')
          if (cell.in || cell.out) return csvText(`${cell.in ?? '--'} - ${cell.out ?? '--'}`)
          return csvText(statusLabel(cell.status))
        }),
      ]),
    )
  }

  return (
    <div className="mea-print-root flex w-full flex-col gap-3">
      {/*
        * Print rules, scoped to this screen. The grid is 31 columns of a table that normally scrolls inside
        * its own container; on paper there is nothing to scroll, so the container's overflow is released
        * and the sheet turned landscape. Backgrounds are forced because the cell colours ARE the data.
        */}
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          .mea-print-root { gap: 0.75rem; }
          .mea-print-root .overflow-x-auto { overflow: visible !important; }
          .mea-print-root table { font-size: 8pt; }
          .mea-print-root th, .mea-print-root td { page-break-inside: avoid; }
          .mea-print-root [class*="sticky"] { position: static !important; }
          .mea-print-root * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div className="flex flex-col gap-2.5">
        <GridFilters
          month={month}
          setMonth={setMonth}
          departmentId={departmentId}
          setDepartmentId={setDepartmentId}
          departments={departments}
          search={search}
          setSearch={setSearch}
          perPage={perPage}
          setPerPage={setPerPage}
          actions={
            <>
              <Button variant="ghost" size="icon" aria-label="Refresh the grid" onClick={() => void refresh()} disabled={isLoading}>
                <RefreshCw className={cn('size-4', isLoading && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
              </Button>
              <Button variant="outline" size="sm" onClick={exportCsv} disabled={employees.length === 0}>
                <Download className="size-4" aria-hidden="true" />
                Export CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()} disabled={employees.length === 0}>
                <Printer className="size-4" aria-hidden="true" />
                Print
              </Button>
            </>
          }
        />

        {!isLoading && meta.without_roster > 0 && (
          <Alert className="border-warning/40 bg-warning/5 py-2.5">
            <AlertTriangle className="size-4 text-warning" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-foreground">
              <span>
                <strong className="font-semibold">{meta.without_roster} of {employees.length} shown have no schedule.</strong>{' '}
                Their days read &ldquo;No roster&rdquo;, not absent.
              </span>
              <Button variant="link" size="sm" className="h-auto p-0" onClick={onGoToSchedules}>
                Set their schedules
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <Legend employees={employees} days={days} density={density} onDensityChange={changeDensity} />
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <CalendarClock className="mx-auto mb-4 size-10 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-base font-semibold text-foreground">No employees to show</h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {search
              ? `Nothing matches “${search}” in ${monthLabel}.`
              : departmentId !== 'all'
                ? `No active employees in this department for ${monthLabel}.`
                : `No active employees found for ${monthLabel}.`}
          </p>
        </div>
      ) : (
        <>
          <BulkBar
            days={days}
            employees={employees}
            selected={effective}
            isSaving={isSaving}
            onClear={() => setSelected([])}
            onApply={async (date, times, reason) => {
              const { failed } = await correctMany(
                effective.map((userId) => ({ userId, day: date, ...times, reason })),
              )
              if (failed === 0) setSelected([])
            }}
          />
          <MonthGrid
            days={days}
            employees={employees}
            density={density}
            onOpenEmployee={(employee) => onOpenEmployee(employee, month)}
            selected={effective}
            onToggle={(userId) =>
              setSelected((current) =>
                current.includes(userId) ? current.filter((entry) => entry !== userId) : [...current, userId],
              )
            }
            onToggleAll={() =>
              setSelected(() => (effective.length === employees.length ? [] : employees.map((employee) => employee.user_id)))
            }
            onPick={onPick}
          />

          {/*
            * The approver queue, in the same screen. Reused rather than rebuilt: it is the component
            * Attendance Tracking already uses, so approving here and approving there cannot drift. It
            * renders NOTHING when the caller lacks approve_leave, which is a different authority from this
            * screen's admin/hr gate, and deliberately so. The server decides.
            */}
          <div className="print:hidden">
            <RegularisationQueue onDecided={() => void refresh({ quiet: true })} />
          </div>
        </>
      )}

      {!isLoading && employees.length > 0 && <Pager page={page} setPage={setPage} meta={meta} />}
    </div>
  )
}

/* ========================================================================== */
/* Counts, density and the key                                                */
/* ========================================================================== */

const DENSITIES: Array<{ value: TileDensity; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'times', label: 'Times' },
]

/**
 * This month's counts, the density switch, and the key, in one slim row.
 *
 * The counts are built from the statuses actually present in the cells, not the full known vocabulary,
 * so a status this frontend has never heard of still appears (`statusLabel()` is total). The row scrolls
 * sideways rather than wrapping, so its height is fixed. The swatch key lives in a popover.
 */
function Legend({
  employees, days, density, onDensityChange,
}: {
  employees: AttendanceGridEmployee[]
  days: AttendanceGridDay[]
  density: TileDensity
  onDensityChange: (value: TileDensity) => void
}) {
  const counts = React.useMemo(() => {
    const tally = new Map<string, number>()
    for (const employee of employees) {
      for (const day of days) {
        const cell = employee.days[day.date]
        if (!cell) continue
        const status = String(cell.status ?? 'unknown')
        tally.set(status, (tally.get(status) ?? 0) + 1)
      }
    }
    // Biggest first: the thing worth noticing is usually the big number.
    return Array.from(tally.entries()).sort((a, b) => b[1] - a[1])
  }, [employees, days])

  const editedCount = React.useMemo(() => {
    let total = 0
    for (const employee of employees) {
      for (const day of days) {
        if (employee.days[day.date]?.edited) total += 1
      }
    }
    return total
  }, [employees, days])

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-card py-1.5 pl-2 pr-3 text-xs">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:hidden"
          >
            <Info className="size-3.5" aria-hidden="true" />
            Legend
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80">
          <p className="mb-2.5 text-xs font-medium text-muted-foreground">What each colour means</p>
          <div className="flex max-h-80 flex-col gap-2.5 overflow-y-auto">
            {(Object.keys(STATUS_LABEL) as AttendanceDayStatus[]).map((status) => (
              <div key={status} className="flex items-start gap-2.5">
                <span
                  className={cn('mt-0.5 inline-block size-3 shrink-0 rounded border border-border', statusClass(status))}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">{statusLabel(status)}</p>
                  <p className="text-xs leading-snug text-muted-foreground">{STATUS_HELP[status]}</p>
                </div>
              </div>
            ))}
            <div className="flex items-start gap-2.5 border-t border-border pt-2.5">
              <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">Changed by HR</p>
                <p className="text-xs leading-snug text-muted-foreground">
                  An admin or HR user corrected this day&apos;s punch times: the small dot in the corner of the cell.
                </p>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <div className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />

      {counts.length > 0 ? (
        <div role="region" aria-label="This month" tabIndex={0} className="g2g-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="shrink-0 text-muted-foreground">This month</span>
          {counts.map(([status, count]) => (
            <span
              key={status}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2 py-0.5"
              title={STATUS_HELP[status as AttendanceDayStatus] ?? undefined}
            >
              <span
                className={cn('inline-block size-2 rounded-full border border-border', statusClass(status as AttendanceDayStatus))}
                aria-hidden="true"
              />
              <span className="font-medium tabular-nums text-foreground">{count}</span>
              <span className="text-muted-foreground">{statusLabel(status as AttendanceDayStatus)}</span>
            </span>
          ))}
          {editedCount > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/5 px-2 py-0.5">
              <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
              <span className="font-medium tabular-nums text-foreground">{editedCount}</span>
              <span className="text-muted-foreground">changed by HR</span>
            </span>
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* print:hidden: a density switch on paper is noise. */}
      <div className="ml-auto flex shrink-0 items-center gap-1 print:hidden">
        <span className="text-muted-foreground">Size</span>
        {DENSITIES.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onDensityChange(option.value)}
            aria-pressed={density === option.value}
            className={cn(
              'rounded px-2 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              density === option.value
                ? 'bg-primary/10 text-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/* ========================================================================== */
/* Filters                                                                    */
/* ========================================================================== */

function GridFilters({
  month, setMonth, departmentId, setDepartmentId, departments, search, setSearch, perPage, setPerPage, actions,
}: {
  month: string
  setMonth: (value: string) => void
  departmentId: string
  setDepartmentId: (value: string) => void
  departments: Array<{ value: string; label: string }>
  search: string
  setSearch: (value: string) => void
  perPage: number
  setPerPage: (value: number) => void
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card px-3 py-2.5 print:hidden">
      <div className="flex w-40 flex-col gap-1">
        <Label htmlFor="mea-month" className="text-xs font-medium text-muted-foreground">Month</Label>
        <MonthPicker id="mea-month" value={month} onChange={setMonth} className="h-8 text-xs" />
      </div>

      <div className="flex w-44 flex-col gap-1">
        <Label htmlFor="mea-department" className="text-xs font-medium text-muted-foreground">Department</Label>
        <Select
          id="mea-department"
          aria-label="Department"
          size="sm"
          value={departmentId}
          onChange={setDepartmentId}
          options={[{ value: 'all', label: 'All departments' }, ...departments]}
          placeholder="All departments"
        />
      </div>

      <div className="flex min-w-[200px] flex-1 flex-col gap-1">
        <Label htmlFor="mea-search" className="text-xs font-medium text-muted-foreground">Find an employee</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            id="mea-search"
            size="sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name or employee code…"
            className="pl-8"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="flex w-36 flex-col gap-1">
        <Label htmlFor="mea-per-page" className="text-xs font-medium text-muted-foreground">Rows per page</Label>
        <Select
          id="mea-per-page"
          aria-label="Rows per page"
          size="sm"
          value={String(perPage)}
          onChange={(value) => setPerPage(Number(value))}
          options={[
            { value: '10', label: '10 employees' },
            { value: '25', label: '25 employees' },
            { value: '50', label: '50 employees' },
            { value: '100', label: '100 employees' },
          ]}
        />
      </div>

      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/* ========================================================================== */
/* Bulk action                                                                */
/* ========================================================================== */

/**
 * One day, the same times, several employees.
 *
 * "Mark absent" and "mark holiday" are not here because neither is a thing this system can write: an
 * absence is the ABSENCE of an attendance row (so marking somebody absent would mean deleting theirs, and
 * the correction endpoint has no delete path on purpose), and a holiday comes from the holiday calendar,
 * not from an attendance row. A button that quietly did something else would be worse than its absence.
 *
 * Each employee is changed separately (Promise.allSettled in the hook) and the count is reported:
 * "changed 18 of 20". A bulk write over a tenant boundary or onto a future day is refused per employee,
 * and claiming a clean sweep when two were refused is the kind of thing that gets found at payroll.
 */
function BulkBar({
  days, employees, selected, isSaving, onClear, onApply,
}: {
  days: Array<{ date: string; day_of: number; weekday: string; is_future: boolean }>
  employees: AttendanceGridEmployee[]
  selected: number[]
  isSaving: boolean
  onClear: () => void
  onApply: (date: string, times: { inTime?: string; outTime?: string }, reason: string) => Promise<void>
}) {
  // Only days that have happened. The server refuses a future date, and offering one turns a correct
  // refusal into a confusing one.
  const selectable = days.filter((day) => !day.is_future)

  const [date, setDate] = React.useState('')
  const [inTime, setInTime] = React.useState('09:00')
  const [outTime, setOutTime] = React.useState('18:00')
  const [reason, setReason] = React.useState('')
  const [localError, setLocalError] = React.useState<string | null>(null)

  if (selected.length === 0) {
    return (
      <p className="text-xs text-muted-foreground print:hidden">
        Tick people to set one day&apos;s punch times for all of them, or click a cell to change one day.
      </p>
    )
  }

  const names = employees.filter((employee) => selected.includes(employee.user_id)).map((employee) => employee.name)

  const submit = async () => {
    setLocalError(null)
    if (!date) return setLocalError('Pick the day to change.')
    if (!inTime && !outTime) return setLocalError('Give a punch in time, a punch out time, or both.')
    if (inTime && outTime && outTime <= inTime) return setLocalError('The punch out time has to be after the punch in time.')
    if (!reason.trim()) return setLocalError('A reason is required. It is recorded against every employee changed.')

    await onApply(date, { ...(inTime ? { inTime } : {}), ...(outTime ? { outTime } : {}) }, reason.trim())
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Users className="size-4" aria-hidden="true" />
          {selected.length} {selected.length === 1 ? 'employee' : 'employees'} selected
          <span className="max-w-[28rem] truncate font-normal text-muted-foreground" title={names.join(', ')}>
            {names.slice(0, 3).join(', ')}
            {names.length > 3 ? ` and ${names.length - 3} more` : ''}
          </span>
        </span>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={isSaving}>Clear selection</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mea-bulk-day">Day</Label>
          <Select
            id="mea-bulk-day"
            aria-label="Day"
            value={date}
            onChange={setDate}
            options={selectable.map((day) => ({ value: day.date, label: `${day.day_of} ${day.weekday}` }))}
            placeholder={selectable.length === 0 ? 'No days yet this month' : 'Pick a day'}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mea-bulk-in">Punch in</Label>
          <Input id="mea-bulk-in" type="time" value={inTime} onChange={(event) => setInTime(event.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mea-bulk-out">Punch out</Label>
          <Input id="mea-bulk-out" type="time" value={outTime} onChange={(event) => setOutTime(event.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="mea-bulk-reason">Reason <span className="text-destructive">*</span></Label>
          <Input
            id="mea-bulk-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Badge reader was down…"
            maxLength={255}
            autoComplete="off"
          />
        </div>
      </div>

      {localError && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertDescription>{localError}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void submit()} disabled={isSaving}>
          {isSaving ? 'Changing…' : `Set these times for ${selected.length} ${selected.length === 1 ? 'employee' : 'employees'}`}
        </Button>
        <span className="text-xs text-muted-foreground">
          Each person is changed separately and recorded with your name and this reason.
        </span>
      </div>
    </div>
  )
}

/* ========================================================================== */
/* Pager                                                                      */
/* ========================================================================== */

function Pager({
  page, setPage, meta,
}: {
  page: number
  setPage: (value: number) => void
  meta: { page: number; per_page: number; total: number; total_pages: number }
}) {
  const from = (meta.page - 1) * meta.per_page + 1
  const to = Math.min(meta.page * meta.per_page, meta.total)

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <p className="text-sm tabular-nums text-muted-foreground">
        {from}–{to} of {meta.total} employees
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={meta.page <= 1}>
          <ChevronLeft className="size-4" aria-hidden="true" />
          Previous
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground">
          {meta.page} / {Math.max(1, meta.total_pages)}
        </span>
        <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={meta.page >= meta.total_pages}>
          Next
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
