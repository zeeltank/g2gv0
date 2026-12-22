'use client'

/**
 * Leave encashment: the two lists of the page.
 *
 *  - "Your requests": every request the person made, newest first. A request that is still waiting has "Cancel". An approved one says what it adds to pay and in which month.
 *  - "Waiting for you": other people's requests that are still waiting, for someone who may decide them. "Approve" and "Reject"; a refusal (a payroll month that is locked, a
 *    balance that changed) is shown in that row, in the server's own sentence.
 *
 * Each request is a block that stacks on a phone (one column) and lays out in a row from the small breakpoint up. The status is a chip with a word and an icon: colour is only a help.
 */

import { Ban, Check, Clock, X, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { COPY } from '@/components/domain/master-setup/copy'
import type { RowWork } from '@/hooks/use-leave-encashment'
import { formatMoney, payrollMonthName, stampDay } from '@/lib/leave-encashment/money'
import { CHIP_BASE, CHIP_TONE, FIELD_ERROR_TEXT, type ChipTone } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'
import type { EncashmentRow, EncashmentStatus } from '@/types/leave-encashment'

const ICON: Record<EncashmentStatus, LucideIcon> = { pending: Clock, approved: Check, rejected: X, cancelled: Ban }
const TONE: Record<EncashmentStatus, ChipTone> = { pending: 'caution', approved: 'positive', rejected: 'muted', cancelled: 'muted' }

const LIST = 'divide-y divide-border overflow-hidden rounded-lg border border-border bg-card'
const ROW = 'flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between'

export function StatusChip({ status }: { status: EncashmentStatus }) {
  const Icon = ICON[status]

  return (
    <span className={cn(CHIP_BASE, CHIP_TONE[TONE[status]])}>
      <Icon className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {COPY.cashStatus[status]}
    </span>
  )
}

function RowError({ work }: { work: RowWork | undefined }) {
  return (
    <div aria-live="polite">
      {work?.error && (
        <p role="alert" className={cn('text-sm', FIELD_ERROR_TEXT)}>
          {work.error}
        </p>
      )}
    </div>
  )
}

/** What a request says, line by line. `who` is added for a request that is not the signed-in person's own. */
function RequestBody({ row, who }: { row: EncashmentRow; who?: string }) {
  const paidIn = row.status === 'approved' && row.amount !== null ? payrollMonthName(row.payroll_month, row.payroll_year) : null

  return (
    <div className="min-w-0 space-y-0.5">
      {who && <p className="break-words text-sm font-medium text-foreground">{who}</p>}
      <p className={cn('break-words text-sm text-foreground', !who && 'font-medium')}>{COPY.cashRequestLine(row.days, row.leave_type)}</p>
      <p className="text-sm text-muted-foreground">{COPY.cashAskedOn(stampDay(row.created_at))}</p>
      {row.reason && <p className="break-words text-sm text-muted-foreground">{COPY.cashReasonLine(row.reason)}</p>}
      {row.decision_note && <p className="break-words text-sm text-muted-foreground">{COPY.cashDecisionNote(row.decision_note)}</p>}
      {paidIn !== null && row.amount !== null && (
        <p className="text-sm text-foreground">
          {formatMoney(row.amount)}
          {paidIn !== '' && <span className="text-muted-foreground">{` · ${COPY.cashPaidIn(paidIn)}`}</span>}
        </p>
      )}
    </div>
  )
}

export function YourRequests({ rows, work, onCancel, titleId }: {
  rows: EncashmentRow[]
  work: Record<number, RowWork>
  onCancel: (row: EncashmentRow) => void
  titleId: string
}) {
  return (
    <section aria-labelledby={titleId} className="space-y-2">
      <h2 id={titleId} className="text-sm font-semibold text-foreground">
        {COPY.cashYourRequests}
      </h2>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{COPY.cashNoRequests}</p>
      ) : (
        <ul className={LIST}>
          {rows.map((row) => {
            const working = work[row.id]

            return (
              <li key={row.id} data-request={row.id} className={ROW}>
                <div className="min-w-0 space-y-1">
                  <RequestBody row={row} />
                  <RowError work={working} />
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <StatusChip status={row.status} />
                  {row.status === 'pending' && (
                    <Button type="button" variant="outline" className="h-10 px-3" disabled={working?.busy === true} aria-label={COPY.cashCancelFor(row.leave_type, row.days)} onClick={() => onCancel(row)}>
                      {working?.busy ? COPY.cashWorking : COPY.cashCancel}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function WaitingForYou({ rows, work, onDecide, titleId }: {
  rows: EncashmentRow[]
  work: Record<number, RowWork>
  onDecide: (row: EncashmentRow, status: 'approved' | 'rejected') => void
  titleId: string
}) {
  return (
    <section aria-labelledby={titleId} className="space-y-2">
      <h2 id={titleId} className="text-sm font-semibold text-foreground">
        {COPY.cashWaitingTitle}
      </h2>

      <ul className={LIST}>
        {rows.map((row) => {
          const working = work[row.id]
          const busy = working?.busy === true

          return (
            <li key={row.id} data-waiting={row.id} className={ROW}>
              <div className="min-w-0 space-y-1">
                <RequestBody row={row} who={COPY.personOption(row.employee_name, row.department)} />
                <RowError work={working} />
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Button type="button" className="h-10 px-3" disabled={busy} aria-label={COPY.cashApproveFor(row.employee_name, row.days, row.leave_type)} onClick={() => onDecide(row, 'approved')}>
                  {busy ? COPY.cashWorking : COPY.cashApprove}
                </Button>
                <Button type="button" variant="outline" className="h-10 px-3" disabled={busy} aria-label={COPY.cashRejectFor(row.employee_name, row.days, row.leave_type)} onClick={() => onDecide(row, 'rejected')}>
                  {COPY.cashReject}
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
