'use client'

/**
 * Master setup: "Cash in days", the three settings of a paid leave type that let people be paid for days they have not used.
 *
 *  - a switch, "Days can be cashed in";
 *  - while it is on, "Days a person must keep" (cashing in can never take the balance below it) and "Most days to cash in at a time" (empty is no limit).
 *
 * The leave form draws this row only when the server lists the setting `encash` (it lists the three only when the whole of cashing in is built) and only for a leave type that is
 * paid. The server's sentence for a refused box is shown under that box, and the box carries `data-field` with the path the server uses so a refused save can put focus on it.
 * Switched off, none of the three is sent: `cleanRules` leaves them out.
 */

import { useId } from 'react'
import { Switch } from '@/components/ui/switch'
import { chooseEncash } from '@/lib/master-setup/payload'
import type { LeaveTypeRules } from '@/types/master-setup'
import { COPY } from './copy'
import { DaysInput, FieldMessage, RuleRow } from './rule-controls'

/** One number of the group: its words, the box, the unit, what the server said about it. */
function CashBox({ label, hint, value, allowEmpty = false, placeholder, error, disabled, fieldPath, onValue }: {
  label: string
  hint?: string
  value: number | null
  allowEmpty?: boolean
  placeholder?: string
  error: string | undefined
  disabled: boolean
  fieldPath: string
  onValue: (value: number | null) => void
}) {
  const base = useId()
  const hintId = `${base}-hint`
  const errorId = `${base}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className="space-y-1">
      <div className="text-sm text-foreground">{label}</div>
      <DaysInput
        label={label}
        value={value}
        allowEmpty={allowEmpty}
        placeholder={placeholder}
        unit={COPY.unitDays}
        onValue={onValue}
        disabled={disabled}
        invalid={Boolean(error)}
        describedBy={describedBy}
        fieldPath={fieldPath}
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && <FieldMessage id={errorId}>{error}</FieldMessage>}
    </div>
  )
}

export function EncashmentSection({ rules, defaults, onRules, errors, path, disabled }: {
  rules: LeaveTypeRules
  /** What a rule starts from: the server's defaults over the neutral values. */
  defaults: LeaveTypeRules
  onRules: (rules: LeaveTypeRules) => void
  /** The server's sentence for each field path. */
  errors: Record<string, string>
  path: (key: string) => string
  disabled: boolean
}) {
  const on = rules.encash === true

  return (
    <RuleRow label={COPY.cashInDays} error={errors[path('encash')]} hint={COPY.cashInHint}>
      {(ids) => (
        <>
          <label className="inline-flex min-h-10 items-center gap-3">
            <Switch checked={on} disabled={disabled} aria-describedby={ids.describedBy} data-field={path('encash')} onChange={(event) => onRules(chooseEncash(rules, event.target.checked, defaults))} />
            <span className="text-sm text-foreground">{COPY.cashInSwitch}</span>
          </label>

          {on && (
            <div className="space-y-3 pt-1">
              <CashBox
                label={COPY.cashKeepLabel}
                value={rules.encash_keep_days ?? 0}
                error={errors[path('encash_keep_days')]}
                disabled={disabled}
                fieldPath={path('encash_keep_days')}
                onValue={(value) => onRules({ ...rules, encash_keep_days: value ?? 0 })}
              />
              <CashBox
                label={COPY.cashMostLabel}
                hint={COPY.cashMostHint}
                value={rules.encash_max_days ?? null}
                allowEmpty
                placeholder={COPY.noLimit}
                error={errors[path('encash_max_days')]}
                disabled={disabled}
                fieldPath={path('encash_max_days')}
                onValue={(value) => onRules({ ...rules, encash_max_days: value })}
              />
            </div>
          )}
        </>
      )}
    </RuleRow>
  )
}
