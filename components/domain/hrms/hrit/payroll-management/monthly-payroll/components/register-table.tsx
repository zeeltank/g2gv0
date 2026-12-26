'use client'

import type { KeyboardEvent } from 'react'
import Link from 'next/link'
import { FileText, Loader2, Trash2, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { formatMoney } from '@/lib/hrms/monthly-payroll'
import type { MonthlyPayrollRow, PayHeadInfo } from '@/hooks/use-monthly-payroll'

export const SALARY_STRUCTURE_HREF = '/module/hrit-solutions/payroll-management/salary-structure'

/** Only these rows have figures worth adding up: a row with no structure, a failed one or one still calculating would make the total look complete when it is not. */
const counts = (row: MonthlyPayrollRow) => row.isSaved || row.calc === 'ready'

/** A row waiting on a salary structure is tinted. Opaque, because the name cell sticks and the columns scroll under it. */
const NEEDS_STRUCTURE = 'bg-[color-mix(in_oklab,var(--warning)_6%,var(--card))]'

/** Enter and the arrow keys move down and up the days column, so a month can be keyed in without the mouse. */
function moveBetweenRows(event: KeyboardEvent<HTMLInputElement>, step: 1 | -1) {
  event.preventDefault()
  let row = event.currentTarget.closest('tr')
  while (row) {
    row = (step === 1 ? row.nextElementSibling : row.previousElementSibling) as HTMLTableRowElement | null
    const target = row?.querySelector<HTMLInputElement>('input[data-days]:not(:disabled)')
    if (target) {
      target.focus()
      return
    }
  }
}

function DaysField({
  row,
  max,
  onChange,
  onSettled,
}: {
  row: MonthlyPayrollRow
  max: number
  onChange: (text: string) => void
  onSettled: () => void
}) {
  // A generated payslip is frozen, so its days are a fact, not a field.
  if (row.isSaved) {
    return (
      <span className="whitespace-nowrap text-sm tabular-nums text-foreground">
        {row.totalDay}
        <span className="text-muted-foreground"> / {max}</span>
      </span>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        data-days=""
        inputMode="decimal"
        autoComplete="off"
        aria-label={`Attended days for ${row.name}`}
        className="h-9 w-16 text-right tabular-nums sm:h-8"
        value={row.totalDay}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onSettled}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'ArrowDown') moveBetweenRows(event, 1)
          else if (event.key === 'ArrowUp') moveBetweenRows(event, -1)
        }}
      />
      <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">/ {max}</span>
    </div>
  )
}

function RowStatus({ row }: { row: MonthlyPayrollRow }) {
  if (row.isSaved) return <StatusBadge variant="active" label="Generated" />

  switch (row.calc) {
    case 'pending':
      return <StatusBadge variant="processing" label="Calculating" icon={<Loader2 className="size-3 motion-safe:animate-spin" />} />
    case 'no-structure':
      return <StatusBadge variant="warning" label={row.calcReason === 'no-heads' ? 'No pay heads' : 'No salary structure'} />
    case 'error':
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge variant="error" label="Calculation failed" />
          {row.calcMessage && <span className="max-w-[14rem] text-xs text-muted-foreground">{row.calcMessage}</span>}
        </span>
      )
    default:
      return <StatusBadge variant="pending" label="Draft" />
  }
}

function RowActions({
  row,
  busy,
  locked,
  payslipBusy,
  onGenerate,
  onRetry,
  onDownload,
  onDelete,
}: {
  row: MonthlyPayrollRow
  busy: boolean
  locked: boolean
  payslipBusy: boolean
  onGenerate: () => void
  onRetry: () => void
  onDownload: () => void
  onDelete: () => void
}) {
  if (row.isSaved) {
    return (
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" disabled={payslipBusy} onClick={onDownload} aria-label={`Download payslip for ${row.name}`}>
          <FileText className="size-3.5" />
          Payslip
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-destructive hover:text-destructive"
          disabled={busy}
          onClick={onDelete}
          aria-label={`Delete payroll for ${row.name}`}
          title="Delete this payslip so it can be generated again"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    )
  }

  if (row.calc === 'no-structure') {
    return (
      <Button variant="outline" size="sm" asChild>
        <Link href={SALARY_STRUCTURE_HREF}>Add structure</Link>
      </Button>
    )
  }

  if (row.calc === 'error') {
    return (
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    )
  }

  return (
    <Button
      size="sm"
      disabled={row.calc === 'pending' || busy || locked}
      onClick={onGenerate}
      aria-label={`Generate payslip for ${row.name}`}
      title={
        locked
          ? 'This month is locked. Reopen it to change payroll.'
          : row.calc === 'pending'
            ? 'Waiting for the calculation to finish'
            : undefined
      }
    >
      {busy ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <Wallet className="size-3.5" />}
      Generate
    </Button>
  )
}

/** The amount in one pay head cell, in the state its row is in. */
function Amount({ row, value }: { row: MonthlyPayrollRow; value: number }) {
  if (row.calc === 'no-structure' || row.calc === 'error') return <span className="text-muted-foreground">-</span>
  // Nothing worked out yet: a bar where the figure will be, not a 0 that reads as an answer.
  if (row.calc === 'pending' && Object.keys(row.values).length === 0 && row.totalPayment === 0) {
    return <Skeleton className="ml-auto h-4 w-12" />
  }

  return (
    <span className={cn(row.calc === 'pending' && 'opacity-50 transition-opacity', value === 0 && 'text-muted-foreground')}>
      {formatMoney(value)}
    </span>
  )
}

export function MonthlyPayrollRegister({
  rows,
  header,
  heads,
  maxDays,
  period,
  busyIds,
  monthLocked,
  payslipBusy,
  onDays,
  onDaysSettled,
  onReceivedBy,
  onGenerate,
  onRetry,
  onDownload,
  onDelete,
}: {
  rows: MonthlyPayrollRow[]
  header: Array<{ id: string; label: string }>
  heads: Record<string, PayHeadInfo>
  maxDays: number
  period: string
  busyIds: string[]
  monthLocked: boolean
  payslipBusy: boolean
  onDays: (row: MonthlyPayrollRow, text: string) => void
  onDaysSettled: (row: MonthlyPayrollRow) => void
  onReceivedBy: (row: MonthlyPayrollRow, value: string) => void
  onGenerate: (row: MonthlyPayrollRow) => void
  onRetry: (row: MonthlyPayrollRow) => void
  onDownload: (row: MonthlyPayrollRow) => void
  onDelete: (row: MonthlyPayrollRow) => void
}) {
  const counted = rows.filter(counts)
  const sum = (pick: (row: MonthlyPayrollRow) => number) => counted.reduce((total, row) => total + pick(row), 0)
  const settledCount = rows.filter((row) => row.calc !== 'pending').length

  return (
    <div className="overflow-x-auto">
      <Table className="[&_td]:px-3 [&_td]:py-2.5 [&_th]:px-3 [&_th]:py-2.5">
        <TableHeader className="bg-surface-muted">
          <TableRow>
            <TableHead className="sticky left-0 z-20 min-w-[12rem] bg-surface-muted font-semibold">Employee</TableHead>
            <TableHead className="min-w-[7rem] font-semibold">
              Days
              <span className="block text-xs font-normal normal-case tracking-normal text-muted-foreground">
                of {maxDays} in {period}
              </span>
            </TableHead>
            {header.map((column) => {
              const head = heads[column.id]
              return (
                <TableHead key={column.id} className="whitespace-nowrap text-right font-semibold">
                  {column.label}
                  {head?.kind === 'Earning' && (
                    <span className="block text-xs font-normal normal-case tracking-normal text-muted-foreground">{head.proRated ? 'by days' : 'fixed'}</span>
                  )}
                </TableHead>
              )
            })}
            <TableHead className="whitespace-nowrap text-right font-semibold">Deduction</TableHead>
            <TableHead className="whitespace-nowrap text-right font-semibold">Net pay</TableHead>
            <TableHead className="font-semibold">Received by</TableHead>
            <TableHead className="font-semibold">Status</TableHead>
            <TableHead className="font-semibold">Actions</TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {rows.map((row) => {
            const key = String(row.employeeId)
            return (
              <TableRow key={key} data-state={row.isSaved ? 'saved' : row.calc} className={cn(!row.isSaved && row.calc === 'no-structure' && NEEDS_STRUCTURE)}>
                <TableCell className={cn('sticky left-0 z-10 bg-card', !row.isSaved && row.calc === 'no-structure' && NEEDS_STRUCTURE)}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">{row.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[row.employeeNo, row.department].filter((part) => part && part !== '-').join(' · ') || '-'}
                    </span>
                  </span>
                </TableCell>
                <TableCell>
                  <DaysField row={row} max={maxDays} onChange={(text) => onDays(row, text)} onSettled={() => onDaysSettled(row)} />
                </TableCell>
                {header.map((column) => (
                  <TableCell key={column.id} className="whitespace-nowrap text-right text-sm tabular-nums text-foreground">
                    <Amount row={row} value={row.values[column.id] ?? 0} />
                  </TableCell>
                ))}
                <TableCell className="whitespace-nowrap text-right text-sm tabular-nums text-foreground">
                  <Amount row={row} value={row.totalDeduction} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-foreground">
                  <Amount row={row} value={row.totalPayment} />
                </TableCell>
                <TableCell>
                  {row.isSaved ? (
                    <span className="text-sm text-foreground">{row.receivedBy}</span>
                  ) : (
                    <Input
                      className="h-9 w-28 sm:h-8"
                      aria-label={`Received by for ${row.name}`}
                      value={row.receivedBy}
                      onChange={(event) => onReceivedBy(row, event.target.value)}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <RowStatus row={row} />
                </TableCell>
                <TableCell>
                  <RowActions
                    row={row}
                    busy={busyIds.includes(key)}
                    locked={monthLocked}
                    payslipBusy={payslipBusy}
                    onGenerate={() => onGenerate(row)}
                    onRetry={() => onRetry(row)}
                    onDownload={() => onDownload(row)}
                    onDelete={() => onDelete(row)}
                  />
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>

        <TableFooter className="bg-surface-muted">
          <TableRow>
            <TableCell className="sticky left-0 z-10 bg-surface-muted text-sm font-semibold text-foreground">
              Total
              <span className="block text-xs font-normal text-muted-foreground">
                {counted.length} of {rows.length} with figures
              </span>
            </TableCell>
            <TableCell />
            {header.map((column) => (
              <TableCell key={column.id} className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-foreground">
                {settledCount === rows.length ? formatMoney(sum((row) => row.values[column.id] ?? 0)) : ''}
              </TableCell>
            ))}
            <TableCell className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-foreground">
              {settledCount === rows.length ? formatMoney(sum((row) => row.totalDeduction)) : ''}
            </TableCell>
            <TableCell className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-foreground">
              {settledCount === rows.length ? formatMoney(sum((row) => row.totalPayment)) : ''}
            </TableCell>
            <TableCell colSpan={3} className="text-xs font-normal text-muted-foreground">
              {settledCount === rows.length ? '' : `Totals appear when all ${rows.length} rows are calculated`}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
