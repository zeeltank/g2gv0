'use client'

/**
 * The Employee Directory and each person's weekly off: the "Weekly off" column of the list and the one muted line of a person's card in the grid view.
 *
 * What is shown is what the server sent from the one working-days service payroll uses ("Sat, Sun"); a person with no schedule, whose Sunday is counted by default, says so in a small muted word
 * beside the day, with the reason as a tooltip; a person the server could not say it for shows a dash. Nothing is worked out here.
 *
 * The column takes the room of ONE custom column (WEEKLY_OFF_COLUMNS), the way the Grade column does, so the table is not wider than it was at any window width.
 */

import type { Column } from '@/components/ui/data-table'
import { WEEKLY_OFF_DEFAULT_WORD, WEEKLY_OFF_HEADER, weeklyOffLine, weeklyOffView, type WeeklyOffRow } from '@/lib/organization/weekly-off'
import { cn } from '@/lib/utils'
import type { Employee } from '@/types/employee'

/** How many of the organisation's own columns this column takes the room of: the table was already full at each window width. */
export const WEEKLY_OFF_COLUMNS = 1

/** The cell: "Sat, Sun" muted; for a person whose Sunday is counted by default, "Sun" and a small muted "default", the reason in the tooltip; a dash when the server could not say. */
export function WeeklyOffCell({ row }: { row: WeeklyOffRow }) {
  const view = weeklyOffView(row)

  return (
    <span title={view.title ?? undefined} className="text-sm text-muted-foreground">
      {view.isDefault ? (
        <>
          {view.text} <span className="text-xs text-muted-foreground">{WEEKLY_OFF_DEFAULT_WORD}</span>
        </>
      ) : (
        view.text
      )}
    </span>
  )
}

/** The column, after "Job Role". */
export const weeklyOffColumn: Column<Employee> = {
  id: 'weekly_off',
  header: WEEKLY_OFF_HEADER,
  render: (_, row) => <WeeklyOffCell row={row} />,
}

/** The one muted line of a person's card in the grid view: "Weekly off: Sat, Sun". */
export function WeeklyOffLine({ row, className }: { row: WeeklyOffRow; className?: string }) {
  return (
    <p title={weeklyOffView(row).title ?? undefined} className={cn('truncate text-[11px] text-muted-foreground', className)}>
      {weeklyOffLine(row)}
    </p>
  )
}
