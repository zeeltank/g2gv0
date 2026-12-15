'use client'

import { Checkbox } from '@/components/ui/checkbox'
import { ROLE_TITLE } from './copy'

/** A role key in a person's words: the ones we know by name, and for any other "hr_head" as "Hr head". */
export function roleTitle(role: string): string {
  if (ROLE_TITLE[role]) return ROLE_TITLE[role]
  const words = role.replace(/_/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export interface RolePickerProps {
  legend: string
  /** What it means when no role is ticked. */
  anyone: string
  value: readonly string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}

/**
 * Tick the roles that may see, or change, a field. Nothing ticked means whoever may see or change the record itself, which is the right default and says so in
 * words. A role already on the field that is not one we name is still listed, so opening and saving a field never drops it.
 */
export function RolePicker({ legend, anyone, value, onChange, disabled }: RolePickerProps) {
  const roles = [...Object.keys(ROLE_TITLE), ...value.filter((role) => !(role in ROLE_TITLE))]

  const toggle = (role: string, on: boolean) => onChange(roles.filter((candidate) => (candidate === role ? on : value.includes(candidate))))

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1 text-sm font-medium text-foreground">{legend}</legend>
      <p className="mb-1 text-xs text-muted-foreground">{anyone}</p>
      {roles.map((role) => (
        <label key={role} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox size="lg" checked={value.includes(role)} disabled={disabled} onCheckedChange={(on) => toggle(role, on)} />
          {roleTitle(role)}
        </label>
      ))}
    </fieldset>
  )
}
