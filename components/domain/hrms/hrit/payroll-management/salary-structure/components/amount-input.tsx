'use client'

import { useState, type InputHTMLAttributes } from 'react'
import { Input } from '@/components/ui/input'
import { amountOf, sanitizeAmount } from '@/lib/hrms/salary-structure-input'

/**
 * One amount of the Salary Structure grid.
 *
 * The number is the screen's; the TEXT is the box's. While the box has focus it shows what is being typed, so clearing it really empties it and the next
 * digits start from nothing; the moment it loses focus it shows the stored number again (a cleared box becomes 0, which is what is saved). Focusing selects
 * the whole amount, so typing replaces it instead of landing beside it.
 */
export function AmountInput({
  value,
  onValue,
  className,
  ...rest
}: {
  value: number
  onValue: (amount: number) => void
  className?: string
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'size'>) {
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <Input
      {...rest}
      size="sm"
      className={className}
      inputMode="decimal"
      autoComplete="off"
      value={draft ?? String(value)}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        const text = sanitizeAmount(event.target.value)
        setDraft(text)
        onValue(amountOf(text))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
