'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, CalendarDays, Download, FileText, Info, Search, Users, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { SearchInput } from '@/components/ui/search-input'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog'
import { KPICard } from '@/shared/business'
import { useAuth } from '@/hooks/use-auth'
import { usePayrollDepartments } from '@/hooks/use-payroll-shared'
import { useMonthlyPayroll, type MonthlyPayrollRow } from '@/hooks/use-monthly-payroll'
import { formatMoney } from '@/lib/hrms/monthly-payroll'
import { MonthLockCard } from './components/month-lock-card'
import { MonthlyPayrollRegister, SALARY_STRUCTURE_HREF } from './components/register-table'
import { usePayslipDownload } from '@/hooks/use-payslip-download'
import {
  PayrollMessages,
  PayrollPageShell,
  PayrollTableSkeleton,
  downloadCsv,
} from '@/domain/hrms/hrit/payroll-management/shared/payroll-shell'

const PAYROLL_TYPE_HREF = '/module/hrit-solutions/payroll-management/payroll-type'

/**
 * Monthly Payroll.
 *
 * Each row starts from the employee's attendance-derived days. The pay lines for those days are asked of Laravel (GET /getMonthlyData) as soon as the
 * register opens, and again a moment after the days are edited, because the PF slab rules, PT rules and day-wise pro-rating all live in the controller
 * and it recomputes every row on save. A row with no salary structure says so and links to where it is set; a row is generated on its own button, or all
 * together, and the payslip PDF is filed under the employee's staff documents.
 */
export default function MonthlyPayrollPage() {
  const {
    loading,
    refreshing,
    processing,
    busyIds,
    error,
    actionMessage,
    searched,
    rows,
    header,
    heads,
    months,
    years,
    search,
    setDays,
    settleDays,
    setReceivedBy,
    recalculate,
    generate,
    remove,
    retry,
    refresh,
    clearMessages,
    lastQuery,
    maxDays,
    pendingCount,
    calcTotal,
  } = useMonthlyPayroll()
  const { departments } = usePayrollDepartments()
  const { user, isLoading: authLoading } = useAuth()

  const [month, setMonth] = useState(currentMonthAbbr())
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [departmentId, setDepartmentId] = useState('')
  const [tableSearch, setTableSearch] = useState('')
  const [pendingDelete, setPendingDelete] = useState<MonthlyPayrollRow | null>(null)

  const departmentOptions = useMemo(
    () => [{ label: 'All departments', value: '' }, ...departments],
    [departments],
  )

  const monthOptions = useMemo(() => months.map((value) => ({ value, label: value })), [months])

  const yearOptions = useMemo(
    () =>
      years.length > 0
        ? years
        : Array.from({ length: 5 }, (_, index) => {
            const value = String(new Date().getFullYear() - 2 + index)
            return { value, label: value }
          }),
    [years],
  )

  // Load the current month once auth has resolved the tenant context. Firing
  // before that would only earn a 401 from the controller.
  useEffect(() => {
    if (authLoading || searched) return
    search({ month, year, departmentIds: [], employeeIds: [], userProfileName: user?.role ?? '' })
    // Intentionally a first-load effect: later loads go through the Search button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, searched])

  useEffect(() => {
    if (months.length > 0 && !months.includes(month)) setMonth(months[0])
  }, [month, months])

  const visibleRows = useMemo(() => {
    const term = tableSearch.trim().toLowerCase()
    if (!term) return rows
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(term) ||
        row.employeeNo.toLowerCase().includes(term) ||
        row.department.toLowerCase().includes(term),
    )
  }, [rows, tableSearch])

  const summary = useMemo(() => {
    const drafts = rows.filter((row) => !row.isSaved)
    const counted = rows.filter((row) => row.isSaved || row.calc === 'ready')
    return {
      employees: rows.length,
      saved: rows.length - drafts.length,
      ready: drafts.filter((row) => row.calc === 'ready').length,
      noStructure: drafts.filter((row) => row.calc === 'no-structure').length,
      failed: drafts.filter((row) => row.calc === 'error').length,
      payout: counted.reduce((sum, row) => sum + row.totalPayment, 0),
    }
  }, [rows])

  /** Earning heads set as a flat amount: the reason a row's pay did not move when its days did. */
  const fixedEarnings = useMemo(
    () => header.filter((column) => heads[column.id]?.kind === 'Earning' && !heads[column.id].proRated).map((column) => column.label),
    [header, heads],
  )

  /*
   * F-209. The payslip was a window.open on a URL carrying the token, behind
   * `row.isSaved && payslipUrl(row)` - so when the Laravel context was not yet
   * ready the control simply WAS NOT THERE, with nothing to explain its
   * absence. A download that vanishes is indistinguishable from one that was
   * never built, which is how this arrived as "the payslip download option is
   * not there". Shared with the four other screens that show a paid month.
   */
  const payslip = usePayslipDownload()

  const handleExport = () => {
    downloadCsv(
      `monthly-payroll-${lastQuery?.month}-${lastQuery?.year}.csv`,
      [
        'Sr. No',
        'Employee No',
        'Employee',
        'Department',
        'Days attended',
        ...header.map((column) => column.label),
        'Total Deduction',
        'Net Pay',
        'Received By',
        'Status',
      ],
      visibleRows.map((row, index) => [
        index + 1,
        row.employeeNo,
        row.name,
        row.department,
        row.totalDay,
        ...header.map((column) => row.values[column.id] ?? 0),
        row.totalDeduction,
        row.totalPayment,
        row.receivedBy,
        row.isSaved
          ? 'Generated'
          : row.calc === 'ready'
            ? 'Draft'
            : row.calc === 'no-structure'
              ? 'No salary structure'
              : row.calc === 'error'
                ? 'Calculation failed'
                : 'Calculating',
      ]),
    )
  }

  /*
   * F-129 follow-up. The lock lived ONLY inside MonthLockCard's local state, so
   * the page had no idea whether the month it was showing was writable -
   * "Generate Payroll" stayed enabled on a locked month and the save came back
   * refused, which reads as a broken button rather than as the lock doing its
   * job. The card now reports on load as well as after a lock/reopen.
   */
  const [monthLocked, setMonthLocked] = useState(false)

  const generateAllLabel = processing
    ? 'Generating...'
    : monthLocked
      ? 'Month locked'
      : pendingCount > 0
        ? 'Calculating...'
        : `Generate Payroll (${summary.ready})`

  const actions = (
    <>
      <Button variant="outline" className="gap-2" onClick={handleExport} disabled={visibleRows.length === 0}>
        <Download className="size-4" />
        Export CSV
      </Button>
      <Button
        className="gap-2"
        onClick={() => generate()}
        disabled={processing || summary.ready === 0 || monthLocked || pendingCount > 0}
        title={
          monthLocked
            ? 'This month is locked. Reopen it to change payroll.'
            : pendingCount > 0
              ? 'Waiting for every row to be calculated'
              : undefined
        }
      >
        <Wallet className="size-4" />
        {generateAllLabel}
      </Button>
    </>
  )

  const period = lastQuery ? `${lastQuery.month} ${lastQuery.year}` : ''

  return (
    <PayrollPageShell
      title="Monthly Payroll"
      description="Run the month's payroll from attendance and the saved salary structures, then issue payslips."
      actions={actions}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KPICard
          label="Employees"
          value={loading ? '-' : summary.employees}
          description={lastQuery ? period : 'No period selected'}
          icon={<Users className="size-5" />}
        />
        <KPICard
          label="Payslips Generated"
          value={loading ? '-' : summary.saved}
          variant="success"
          description="Saved for this month"
          icon={<FileText className="size-5" />}
        />
        <KPICard
          label="Ready to Generate"
          value={loading || pendingCount > 0 ? '-' : summary.ready}
          variant="warning"
          description={
            pendingCount > 0
              ? 'Still calculating'
              : summary.noStructure > 0
                ? `${summary.noStructure} need a salary structure`
                : 'All calculated'
          }
        />
        <KPICard
          label="Net Payout"
          value={loading || pendingCount > 0 ? '-' : formatMoney(summary.payout)}
          variant="primary"
          description="Generated and ready rows"
          icon={<Wallet className="size-5" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">Payroll Period</CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            January to March belong to the previous financial year, so Laravel stores them against
            year + 1 automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid gap-2">
              <Label htmlFor="payrollMonth" required>
                Month
              </Label>
              <Select
                id="payrollMonth"
                value={month}
                onChange={setMonth}
                options={monthOptions.length > 0 ? monthOptions : [{ value: month, label: month }]}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="payrollYear" required>
                Year
              </Label>
              <Select id="payrollYear" value={year} onChange={setYear} options={yearOptions} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="payrollDepartment">Department</Label>
              <Select
                id="payrollDepartment"
                value={departmentId}
                onChange={setDepartmentId}
                options={departmentOptions}
                placeholder="All departments"
              />
            </div>
            <div className="flex items-end">
              <Button
                className="w-full gap-2"
                disabled={loading}
                onClick={() =>
                  search(
                    {
                      month,
                      year,
                      departmentIds: departmentId ? [departmentId] : [],
                      employeeIds: [],
                      userProfileName: user?.role ?? '',
                    },
                    { fresh: true },
                  )
                }
              >
                <Search className="size-4" />
                {loading ? 'Loading...' : 'Search'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <PayrollMessages error={error} actionMessage={actionMessage} onDismiss={clearMessages} />

      {/* Kept separate from the grid's own error: a payslip that would not
          build says nothing about whether the month loaded. */}
      <PayrollMessages
        error={payslip.error}
        actionMessage={null}
        onDismiss={payslip.clearError}
      />

      {searched && !loading && summary.noStructure > 0 && (
        <Alert>
          <AlertCircle className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {summary.noStructure === 1 ? '1 employee has' : `${summary.noStructure} employees have`} no salary structure for{' '}
              {period}, so no payslip can be generated for them yet.
            </span>
            <Button variant="outline" size="sm" asChild>
              <Link href={SALARY_STRUCTURE_HREF}>Open Salary Structure</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {searched && !loading && rows.length > 0 && fixedEarnings.length > 0 && (
        <Alert>
          <Info className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {fixedEarnings.join(', ')} {fixedEarnings.length === 1 ? 'is' : 'are'} set as a fixed amount, so changing the days attended does
              not change {fixedEarnings.length === 1 ? 'it' : 'them'}. To pay by the day, turn on Day Wise Count for{' '}
              {fixedEarnings.length === 1 ? 'it' : 'them'} in Payroll Types.
            </span>
            <Button variant="outline" size="sm" asChild>
              <Link href={PAYROLL_TYPE_HREF}>Open Payroll Types</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <PayrollTableSkeleton />
      ) : error && rows.length === 0 ? (
        <ErrorState title="Unable to load the monthly payroll" description={error} retry={retry} />
      ) : rows.length === 0 && searched ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<CalendarDays className="size-10" />}
              title="No employees for this period"
              description="Widen the department filter, or confirm that active employees exist for this organization."
            />
            {/*
              The lock card used to live ONLY inside the populated branch below,
              so on a month with no rows the Lock/Reopen controls disappeared
              entirely - and a month with nothing in it is exactly the one an
              administrator may want to declare finished, or reopen to find out
              why it is empty.
            */}
            {lastQuery && (
              <div className="mt-4">
                <MonthLockCard
                  month={lastQuery.month}
                  year={Number(lastQuery.year)}
                  onChange={setMonthLocked}
                />
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card aria-busy={refreshing || pendingCount > 0}>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base sm:text-lg">Payroll Register — {period}</CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                Type the days each person attended; their pay follows. Pay is worked out on the {maxDays} days of the month.
                Generated rows are locked; delete one to regenerate it.
              </CardDescription>
              {/* Announced to a screen reader as it moves; the table below is the visual progress. */}
              <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
                {pendingCount > 0
                  ? `Calculating pay: ${Math.max(0, calcTotal - pendingCount)} of ${Math.max(calcTotal, pendingCount)} rows done`
                  : refreshing
                    ? 'Updating...'
                    : ''}
              </p>
            </div>
            <div className="w-full sm:max-w-xs">
              <SearchInput
                placeholder="Search employee, code or department"
                aria-label="Search employees"
                icon={<Search className="size-4" />}
                value={tableSearch}
                onChange={(event) => setTableSearch(event.target.value)}
              />
            </div>
          </CardHeader>

          {/*
            F-129. Whether this month is still writable, read from the SAME
            endpoint that refuses the save. A month that has been paid should be
            declarable finished, and reopening it should leave a reason behind.
          */}
          {lastQuery && (
            <div className="px-6 pb-2">
              <MonthLockCard
                month={lastQuery.month}
                year={Number(lastQuery.year)}
                onChange={setMonthLocked}
                // Refresh only after a real lock/reopen. onChange also fires on
                // every load of the card, and re-searching from there made the
                // page reload the register in an endless loop.
                onToggled={() => refresh()}
              />
            </div>
          )}
          <CardContent className="p-0">
            {visibleRows.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">Nobody matches that search.</p>
            ) : (
              <MonthlyPayrollRegister
                rows={visibleRows}
                header={header}
                heads={heads}
                maxDays={maxDays}
                period={period}
                busyIds={busyIds}
                monthLocked={monthLocked}
                payslipBusy={payslip.busy}
                onDays={(row, text) => setDays(row.employeeId, text)}
                onDaysSettled={(row) => settleDays(row.employeeId)}
                onReceivedBy={(row, value) => setReceivedBy(row.employeeId, value)}
                onGenerate={(row) => generate([row.employeeId])}
                onRetry={(row) => recalculate([row.employeeId])}
                onDownload={(row) =>
                  payslip.download({
                    employeeId: row.employeeId,
                    employeeName: row.name,
                    employeeNo: row.employeeNo,
                    month: lastQuery?.month ?? '',
                    year: lastQuery?.year ?? '',
                  })
                }
                onDelete={setPendingDelete}
              />
            )}
          </CardContent>
        </Card>
      )}

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
      >
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Payroll Record</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? `This removes ${pendingDelete.name}'s ${lastQuery?.month} ${lastQuery?.year} payslip and the filed PDF document. The row can then be regenerated.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setPendingDelete(null)}
              disabled={processing}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="w-full sm:w-auto"
              disabled={processing}
              onClick={async () => {
                if (!pendingDelete) return
                const result = await remove(pendingDelete)
                if (result.ok) setPendingDelete(null)
              }}
            >
              {processing ? 'Deleting...' : 'Delete'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PayrollPageShell>
  )
}

/** Laravel's month lists use three-letter abbreviations ('Apr', 'May', ...). */
function currentMonthAbbr() {
  return new Date().toLocaleString('en-US', { month: 'short' })
}
