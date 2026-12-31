'use client'

/**
 * The Employee Directory and people who have left (S2, 31 Dec 2026): what the Ex-employees tab says about each person, and the banner at the top of an ex-employee's record.
 *
 * The tab itself is in ex-employee-tabs.tsx. Here: the three columns after Job Role ("Left on", "Exit", "Access"), the same three facts as one muted line each on a person's card in the grid view, and the
 * quiet banner in the drawer with the outlined "Restore access" button. What is said is what the server sent, in words (lib/organization/former-employees.ts); a fact the server did not send
 * is drawn as a dash, never as a default.
 */

import * as React from 'react'
import { Button } from '@/components/ui/button'
import type { Column } from '@/components/ui/data-table'
import {
  accessText,
  bannerText,
  exitWord,
  exLines,
  isFormer,
  leftOnDay,
  leftOnText,
  UNKNOWN,
  type FormerRow,
} from '@/lib/organization/former-employees'
import { cn } from '@/lib/utils'
import type { Employee } from '@/types/employee'

/** "Left on": the day they left, or "Not recorded". */
export const leftOnColumn: Column<Employee> = {
  id: 'last_working_day',
  header: 'Left on',
  render: (_, row) => (
    <span className={cn('text-sm font-medium tabular-nums', leftOnDay(row) === null && 'text-muted-foreground')}>{leftOnText(row)}</span>
  ),
}

/** "Exit": what the exit case says ("Resigned", "Ended by the company"), or a dash. */
export const exitColumn: Column<Employee> = {
  id: 'exit_type',
  header: 'Exit',
  render: (_, row) => {
    const word = exitWord(row.exit_type)

    return <span className={cn('text-sm font-medium', word === null && 'text-muted-foreground')}>{word ?? UNKNOWN}</span>
  },
}

/** "Access": "Login off" or "Payslips only until 30 Jan 2027", or a dash when the server did not say. */
export const accessColumn: Column<Employee> = {
  id: 'access',
  header: 'Access',
  render: (_, row) => {
    const text = accessText(row)

    return <span className={cn('text-sm font-medium', text === null && 'text-muted-foreground')}>{text ?? UNKNOWN}</span>
  },
}

/** The same three facts on a person's card in the grid view: one muted line each, shortened (with the whole sentence as a tooltip) when the card is narrow. */
export function ExEmployeeLines({ row }: { row: FormerRow }) {
  return (
    <>
      {exLines(row).map((line) => (
        <p key={line} title={line} className="truncate text-[11px] text-muted-foreground">
          {line}
        </p>
      ))}
    </>
  )
}

/**
 * The quiet banner at the top of an ex-employee's record: "Ex-employee: left on 30 Aug 2026. Login off." (or "Deactivated. Login off." when there is no leaving date) and an outlined
 * "Restore access" button. Draws nothing for a person who is still here. The button is drawn only when the screen gave it something to do.
 */
export function ExEmployeeBanner({ row, onRestore, className }: { row: FormerRow; onRestore?: () => void; className?: string }) {
  if (!isFormer(row)) return null

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground', className)}>
      <p>{bannerText(row)}</p>
      {onRestore && (
        <Button type="button" variant="outline" size="sm" onClick={onRestore} className="h-11 sm:h-8">
          Restore access
        </Button>
      )}
    </div>
  )
}
