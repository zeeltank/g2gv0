'use client'

/**
 * Leave encashment: the card where a person asks to be paid for days they have not used.
 *
 * One column on a phone, two boxes side by side from the small breakpoint up. What the person is told is the server's: the days they can cash in now, the days they must keep,
 * the most at a time, and what one day is worth. The line "About ₹4,839 will be added to your pay for December 2026." is worked from `per_day × days` while they type, rounded half
 * up like the server, and sits in a polite live region so a screen reader hears it change. A number that cannot be sent (not whole or half days, nothing to cash in, more than the
 * limit) is said next to the box before anything is asked of the server; whatever the server then refuses is said in the same place, in its own words.
 */

import { useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { inputVariants } from '@/components/ui/input'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import { COPY } from '@/components/domain/master-setup/copy'
import { Notice } from '@/components/domain/master-setup/notice'
import type { SendResult } from '@/hooks/use-leave-encashment'
import { amountFor, checkDays, formatMoney, isHalfDaysTyping, payrollMonthName } from '@/lib/leave-encashment/money'
import { FIELD_ERROR_TEXT } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'
import type { EncashmentOptions, EncashmentRequestInput } from '@/types/leave-encashment'

const LABEL = 'text-sm font-medium text-foreground'
const BOX = 'h-10'

export function CashInCard({ options, sending, onSend }: {
  options: EncashmentOptions
  sending: boolean
  onSend: (input: EncashmentRequestInput) => Promise<SendResult>
}) {
  const uid = useId()
  const types = options.leave_types
  const [typeId, setTypeId] = useState(() => String((types.find((type) => type.can_cash_in_now > 0) ?? types[0]).leave_type_id))
  const [days, setDays] = useState('')
  const [reason, setReason] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const daysBox = useRef<HTMLInputElement>(null)

  // The leave type chosen earlier may be gone when the list is read again: the first one stands in.
  const selected = types.find((type) => String(type.leave_type_id) === typeId) ?? types[0]
  const check = checkDays(days, selected.can_cash_in_now)
  const month = payrollMonthName(selected.payroll_month, selected.payroll_year)

  const typed = days.trim() !== '' || attempted
  const problem = 'problem' in check ? check.problem : null
  const own =
    problem === 'invalid' ? COPY.cashDaysInvalid : problem === 'too_many' ? COPY.cashDaysTooMany(selected.can_cash_in_now) : null
  // "Nothing can be cashed in" is already the hint under the box.
  const error = refusal ?? (typed ? own : null)

  const money = 'days' in check && selected.per_day > 0 ? COPY.cashMoneyLine(formatMoney(amountFor(selected.per_day, check.days)), month) : ''

  const ids = { type: `${uid}-type`, days: `${uid}-days`, reason: `${uid}-reason`, hint: `${uid}-hint`, error: `${uid}-error` }
  const describedBy = [ids.hint, error ? ids.error : null].filter(Boolean).join(' ')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (sending) return

    setAttempted(true)
    setRefusal(null)
    setFailure(null)

    if (!('days' in check)) {
      daysBox.current?.focus()
      return
    }

    const result = await onSend({ leave_type_id: selected.leave_type_id, days: check.days, ...(reason.trim() ? { reason: reason.trim() } : {}) })

    if (result.ok) {
      setDays('')
      setReason('')
      setAttempted(false)
    } else if (result.refused) {
      setRefusal(result.fields.days ?? result.sentence)
      daysBox.current?.focus()
    } else {
      setFailure(result.sentence)
    }
  }

  return (
    <section aria-labelledby={`${uid}-title`} className="rounded-lg border border-border bg-card p-4">
      <h2 id={`${uid}-title`} className="text-base font-semibold text-foreground">
        {COPY.cashCardTitle}
      </h2>

      <form onSubmit={submit} noValidate className="mt-3 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={ids.type} className={LABEL}>
              {COPY.cashTypeLabel}
            </label>
            <NativeSelect
              id={ids.type}
              value={String(selected.leave_type_id)}
              disabled={sending}
              className={BOX}
              onChange={(event) => {
                setTypeId(event.target.value)
                setRefusal(null)
              }}
            >
              {types.map((type) => (
                <option key={String(type.leave_type_id)} value={String(type.leave_type_id)}>
                  {COPY.cashTypeOption(type.leave_type, type.balance)}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={ids.days} className={LABEL}>
              {COPY.cashDaysLabel}
            </label>
            <input
              ref={daysBox}
              id={ids.days}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={days}
              disabled={sending}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className={cn(inputVariants({}), BOX, 'tabular-nums sm:max-w-40')}
              onChange={(event) => {
                if (!isHalfDaysTyping(event.target.value)) return
                setDays(event.target.value)
                setRefusal(null)
              }}
            />
            <div id={ids.hint} className="space-y-0.5 text-xs text-muted-foreground">
              <p>{selected.can_cash_in_now > 0 ? COPY.cashDaysUpTo(selected.can_cash_in_now) : COPY.cashDaysNone}</p>
              {selected.keep_days > 0 && <p>{COPY.cashKeepNote(selected.keep_days)}</p>}
              {selected.max_days !== null && <p>{COPY.cashMostNote(selected.max_days)}</p>}
            </div>
            <div id={ids.error} aria-live="polite">
              {error && <p className={cn('text-sm', FIELD_ERROR_TEXT)}>{error}</p>}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={ids.reason} className={LABEL}>
            {COPY.cashReasonLabel}
          </label>
          <input id={ids.reason} type="text" autoComplete="off" value={reason} disabled={sending} className={cn(inputVariants({}), BOX)} onChange={(event) => setReason(event.target.value)} />
        </div>

        <p role="status" className="min-h-5 text-sm text-foreground">
          {money}
        </p>

        {failure && <Notice tone="error">{failure}</Notice>}

        <Button type="submit" className="h-10 px-4" disabled={sending || selected.can_cash_in_now <= 0} aria-busy={sending || undefined}>
          {sending ? COPY.cashSending : COPY.cashSend}
        </Button>
      </form>
    </section>
  )
}
