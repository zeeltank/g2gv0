'use client'

/**
 * The Employee Directory and people who have left (exit closes the doors): the "Show" choice above the list, and what a row says about a person who has left.
 *
 * "Show" has three answers (current employees, include former employees, former employees only); the first is what the list always was. A former employee has a small neutral badge and,
 * under the name, the day they left. Nothing is drawn for a person who is still here.
 */

import * as React from 'react'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  FORMER_BADGE,
  FORMER_CHOICES,
  FORMER_DEFAULT,
  FORMER_LABEL,
  isFormer,
  isFormerChoice,
  leftOn,
  type FormerChoice,
  type FormerRow,
} from '@/lib/organization/former-employees'
import { cn } from '@/lib/utils'

/** Under a name: the badge and "Left on 18 Dec 2026". Draws nothing for a person who is still here. */
export function FormerEmployeeNote({ row, className }: { row: FormerRow; className?: string }) {
  if (!isFormer(row)) return null

  const left = leftOn(row)

  return (
    <div className={cn('mt-1 flex flex-wrap items-center gap-x-2 gap-y-1', className)}>
      <StatusBadge variant="inactive" size="sm">
        {FORMER_BADGE}
      </StatusBadge>
      {left && <span className="text-xs text-muted-foreground">{left}</span>}
    </div>
  )
}

/** The "Show" choice, in its own row under the filters: a box 44 pixels high on a phone, full width there and 14 rem wide from the small breakpoint up. */
export function FormerEmployeesFilter({ value, onChange }: { value: FormerChoice; onChange: (value: FormerChoice) => void }) {
  const id = React.useId()

  return (
    <div className="mt-3 flex flex-col gap-1 sm:ml-auto sm:w-56">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {FORMER_LABEL}
      </label>
      <Select
        id={id}
        aria-label={FORMER_LABEL}
        value={value}
        onChange={(next) => onChange(isFormerChoice(next) ? next : FORMER_DEFAULT)}
        options={FORMER_CHOICES.map((choice) => ({ value: choice.value, label: choice.label }))}
        className="h-11 sm:h-8"
      />
    </div>
  )
}
