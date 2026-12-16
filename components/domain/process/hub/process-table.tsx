'use client'

import type { MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { whereLabel } from '@/lib/process/catalog'
import { formatDateTime, updatedWords } from '@/lib/process/format'
import { plural } from '@/lib/process/labels'
import type { ProcessSummary } from '@/lib/process/types'
import { cn } from '@/lib/utils'
import { ProcessStatusChip } from '../chips'

const HEAD = 'h-10 px-3 text-xs font-medium normal-case tracking-normal text-muted-foreground'
const CELL = 'px-3 py-3'

/** `4 steps`, or `No steps yet`: how big a process is, said in words (a process nobody has run has no state to draw, so it has no picture either). */
const stepsWords = (count: number) => (count > 0 ? plural(count, 'step') : 'No steps yet')

/**
 * The hub's one table: name, where it belongs, group, how many steps, how many are running, status, last change. The table is the screen; there are no cards.
 *
 * Below a laptop's width the columns that only repeat the name's own line (where, group, how many steps) fold into lines under the name, each on its own line, so a phone still
 * reads one row as one process and no place is cut to three letters. A very long name takes two lines and carries its whole self in `title`. The name is the link, and the whole
 * row opens the process, so a click on its other cells does not miss. `showWhere` is false in a screen that is for one place, where every row would say the same.
 */
export function ProcessTable({ rows, hrefFor, onOpen, busy = false, showWhere = true, now = new Date() }: { rows: ProcessSummary[]; hrefFor: (id: number) => string; onOpen?: (id: number) => void; busy?: boolean; showWhere?: boolean; now?: Date }) {
  const router = useRouter()

  const open = (id: number) => (event: MouseEvent) => {
    if (!onOpen) return
    event.preventDefault()
    onOpen(id)
  }

  // A click on the row itself, not on the link or a button in it, which have their own way of going there.
  const openFromRow = (id: number) => (event: MouseEvent<HTMLTableRowElement>) => {
    if ((event.target as HTMLElement).closest('a, button')) return
    if (onOpen) onOpen(id)
    else router.push(hrefFor(id))
  }

  return (
    <div className={cn('overflow-x-auto rounded-lg border border-border bg-card transition-opacity', busy && 'opacity-60')} aria-busy={busy}>
      <Table>
        <TableCaption className="sr-only">Processes</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className={HEAD}>Name</TableHead>
            {showWhere ? <TableHead className={cn(HEAD, 'hidden md:table-cell')}>Where</TableHead> : null}
            <TableHead className={cn(HEAD, 'hidden lg:table-cell')}>Group</TableHead>
            <TableHead className={cn(HEAD, 'hidden sm:table-cell')}>Steps</TableHead>
            <TableHead className={cn(HEAD, 'hidden md:table-cell text-right')}>Running</TableHead>
            <TableHead className={HEAD}>Status</TableHead>
            <TableHead className={cn(HEAD, 'hidden lg:table-cell')}>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const where = whereLabel(row)

            return (
              <TableRow key={row.id} onClick={openFromRow(row.id)} className="cursor-pointer">
                <TableCell className={cn(CELL, 'max-w-0 w-[34%] min-w-40')}>
                  <div className="flex min-w-0 items-center gap-2">
                    <Link
                      href={hrefFor(row.id)}
                      onClick={open(row.id)}
                      title={row.name}
                      className="line-clamp-2 min-w-0 break-words rounded-sm text-sm font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {row.name}
                    </Link>
                    {row.is_template ? <Badge variant="muted" className="shrink-0 px-2 py-0 font-normal">Template</Badge> : null}
                  </div>
                  {/* Where the columns do not fit, what they would say goes under the name, one thing to a line: how many steps below a phone's width, where it belongs and its group below a
                      laptop's. Whole, not cut: a place cut to three letters says nothing. */}
                  <div className="mt-1 space-y-0.5 md:hidden">
                    {showWhere ? <p className="break-words text-xs text-muted-foreground">{where}</p> : null}
                    {row.group_label ? <p className="break-words text-xs text-muted-foreground">{row.group_label}</p> : null}
                    <p className="text-xs tabular-nums text-muted-foreground sm:hidden">{stepsWords(row.step_count)}</p>
                  </div>
                </TableCell>
                {showWhere ? (
                  <TableCell className={cn(CELL, 'hidden max-w-0 w-[20%] md:table-cell')}>
                    <p className="truncate text-sm text-foreground/80" title={where}>{where}</p>
                  </TableCell>
                ) : null}
                <TableCell className={cn(CELL, 'hidden max-w-0 w-[14%] lg:table-cell')}>
                  {row.group_label ? <p className="truncate text-sm text-foreground/80" title={row.group_label}>{row.group_label}</p> : <span className="text-sm text-muted-foreground">No group</span>}
                </TableCell>
                <TableCell className={cn(CELL, 'hidden whitespace-nowrap text-sm tabular-nums text-muted-foreground sm:table-cell')}>{stepsWords(row.step_count)}</TableCell>
                <TableCell className={cn(CELL, 'hidden text-right tabular-nums md:table-cell', row.running_runs > 0 ? 'font-medium text-foreground' : 'text-muted-foreground')}>{row.running_runs}</TableCell>
                <TableCell className={CELL}>
                  <ProcessStatusChip status={row.status} />
                </TableCell>
                <TableCell className={cn(CELL, 'hidden whitespace-nowrap text-sm text-muted-foreground lg:table-cell')}>
                  <span title={[formatDateTime(row.updated_at, now), row.updated_by_name ? `by ${row.updated_by_name}` : ''].filter(Boolean).join(' ')}>{updatedWords(row.updated_at, now)}</span>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
