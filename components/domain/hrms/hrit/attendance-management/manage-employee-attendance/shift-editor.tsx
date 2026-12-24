'use client'

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { useAuth } from '@/hooks/use-auth'
import { useShiftCheck } from '@/hooks/use-shift-check'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  CATEGORIES,
  SHIFT_COLOR_TOKENS,
  applyCategoryHours,
  buildShiftInput,
  formatDuration,
  shiftToForm,
  summariseWeek,
  weekProblems,
  weeklyMinutes,
  type ShiftFormValues,
} from '@/lib/hrms/shift-schedule'
import { cn } from '@/lib/utils'
import { shiftService, type ComplianceWarning, type Shift, type ShiftCategory, type ShiftDay } from '@/services/organization/shifts'
import { ComplianceHints, hintsByDay } from './compliance-hints'
import { WeekEditor } from './week-editor'

export type ShiftSaved = { message: string; warnings: ComplianceWarning[]; shift: Shift | null }

/**
 * Add or change a shift: its name, its week, its break.
 *
 * The week is the shift. Each day has its own start and end (a half-day Saturday is normal), the
 * headline hours the old list showed are worked out from it and never typed twice, and the hints under
 * the grid come from the server's working-hours rules as the week changes. The hints only warn.
 *
 * Mount it again with a new `key` for each use: it takes its starting values once, which is what lets
 * a cancelled edit leave nothing behind.
 */
export function ShiftEditor({
  open,
  onOpenChange,
  shift,
  preset,
  suggestedColor,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The shift to change, or null to add one. */
  shift: Shift | null
  /** For a new shift: start from this kind's usual hours. */
  preset?: ShiftCategory | null
  /** For a new shift: a colour none of the others has, so two shifts are not the same blue in a list. */
  suggestedColor?: string
  onSaved: (result: ShiftSaved) => void | Promise<void>
}) {
  const { user } = useAuth()
  const [form, setForm] = React.useState<ShiftFormValues>(() => {
    const base = shiftToForm(shift)
    const start = !shift && preset ? { ...base, category: preset, week: applyCategoryHours(base.week, preset) } : base
    return !shift && suggestedColor ? { ...start, color: suggestedColor } : start
  })
  const [weekTouched, setWeekTouched] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState('')
  const [showProblems, setShowProblems] = React.useState(false)

  const custom = useCustomFields({
    entity: 'hrms_shifts',
    surface: shift ? 'edit' : 'create',
    recordId: shift?.id ?? null,
    enabled: open,
  })

  const breakMinutes = Number(form.breakMinutes) || 0
  const problems = React.useMemo(() => weekProblems(form.week, breakMinutes), [form.week, breakMinutes])
  const { warnings, checking, checked } = useShiftCheck(form.week, breakMinutes, open)
  const byDay = React.useMemo(() => hintsByDay(warnings), [warnings])

  const set = <K extends keyof ShiftFormValues>(key: K, value: ShiftFormValues[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const setWeek = (week: ShiftDay[]) => {
    setWeekTouched(true)
    set('week', week)
  }

  /** On a shift nobody has laid out yet, a category brings its usual hours. Never on one that has been worked on. */
  const chooseCategory = (category: ShiftCategory) => {
    setForm((current) => ({
      ...current,
      category,
      week: !shift && !weekTouched ? applyCategoryHours(current.week, category) : current.week,
    }))
  }

  const colors = React.useMemo(() => {
    const known = SHIFT_COLOR_TOKENS.map((entry) => entry.value)
    // A shift saved with a hex colour before there were tokens keeps its swatch.
    return form.color && !known.includes(form.color)
      ? [...SHIFT_COLOR_TOKENS, { value: form.color, label: 'Current' }]
      : SHIFT_COLOR_TOKENS
  }, [form.color])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    setShowProblems(true)

    if (!form.name.trim()) return setFormError('Give the shift a name.')
    if (problems.errors.length > 0) return setFormError(problems.errors[0])
    if (!custom.validate()) return setFormError('Some additional details need attention.')

    const payload = buildShiftInput(form, custom.payload)

    setSaving(true)
    try {
      const context = getLaravelContext(user)
      const response = shift
        ? await shiftService.update(context, shift.id, payload)
        : await shiftService.create(context, payload)
      const saved = (response?.data ?? null) as Shift | null
      onOpenChange(false)
      await onSaved({
        message: response?.message || 'Saved.',
        warnings: saved?.warnings ?? warnings,
        shift: saved,
      })
    } catch (cause) {
      custom.applyServerErrors(cause instanceof Error ? cause : null)
      setFormError(cause instanceof Error ? cause.message : 'Could not save the shift.')
    } finally {
      setSaving(false)
    }
  }

  const summary = summariseWeek(form.week)
  const total = weeklyMinutes(form.week, breakMinutes)

  return (
    <Sheet open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="border-b border-border px-5 py-4 pr-12">
            <SheetTitle>{shift ? 'Edit shift' : 'Add shift'}</SheetTitle>
            <SheetDescription className="mt-1.5 tabular-nums">
              {summary}
              {total > 0 ? ` · ${formatDuration(total)} a week` : ''}
            </SheetDescription>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="shift-name">Name</Label>
                <Input
                  id="shift-name"
                  value={form.name}
                  onChange={(event) => set('name', event.target.value)}
                  placeholder="Morning shift"
                  maxLength={100}
                  aria-invalid={showProblems && !form.name.trim() ? true : undefined}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shift-code">Code</Label>
                <Input
                  id="shift-code"
                  value={form.code}
                  onChange={(event) => set('code', event.target.value)}
                  placeholder="MS"
                  maxLength={20}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span id="shift-category-label" className="text-sm font-medium text-foreground">Kind of shift</span>
              <div role="radiogroup" aria-labelledby="shift-category-label" className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((entry) => {
                  const on = form.category === entry.id
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => chooseCategory(entry.id)}
                      className={cn(
                        'h-7 rounded-md border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        on
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground',
                      )}
                    >
                      {entry.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span id="shift-colour-label" className="text-sm font-medium text-foreground">Colour</span>
              <div role="radiogroup" aria-labelledby="shift-colour-label" className="flex flex-wrap gap-2">
                {colors.map((entry) => {
                  const on = form.color === entry.value
                  return (
                    <button
                      key={entry.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={entry.label}
                      title={entry.label}
                      onClick={() => set('color', entry.value)}
                      className={cn(
                        'size-6 rounded-full ring-offset-2 ring-offset-card transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        on ? 'ring-2 ring-foreground' : 'hover:ring-2 hover:ring-border',
                      )}
                      style={{ backgroundColor: entry.value }}
                    />
                  )
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-sm font-medium text-foreground">Week</span>
              <WeekEditor
                week={form.week}
                onChange={setWeek}
                breakMinutes={breakMinutes}
                errors={showProblems ? problems.byDay : undefined}
                hints={byDay}
                idPrefix="shift-week"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="shift-break">Break (minutes)</Label>
                <Input
                  id="shift-break"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={600}
                  value={String(form.breakMinutes)}
                  onChange={(event) => set('breakMinutes', Number(event.target.value) || 0)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shift-grace">Grace (minutes)</Label>
                <Input
                  id="shift-grace"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={240}
                  value={String(form.graceMinutes)}
                  onChange={(event) => set('graceMinutes', Number(event.target.value) || 0)}
                />
              </div>
              <p className="col-span-2 -mt-1 text-xs text-muted-foreground">
                Grace counts only when it is switched on for the organisation (Schedules, Settings).
              </p>
            </div>

            <ComplianceHints warnings={warnings} checking={checking} checked={checked} />

            <div className="space-y-1.5">
              <Label htmlFor="shift-description">Note</Label>
              <Input
                id="shift-description"
                value={form.description}
                onChange={(event) => set('description', event.target.value)}
                placeholder="Optional"
                maxLength={1000}
                autoComplete="off"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <Switch checked={form.active} onChange={(event) => set('active', event.target.checked)} />
              <span>
                Active
                <span className="block text-xs text-muted-foreground">
                  An inactive shift cannot be given to anyone new. People already on it keep it.
                </span>
              </span>
            </label>

            <CustomFieldsSection
              entity="hrms_shifts"
              surface={shift ? 'edit' : 'create'}
              recordId={shift?.id ?? null}
              fields={custom.fields}
              values={custom.values}
              onChange={custom.setValues}
              errors={custom.errors}
            />
          </div>

          <div className="border-t border-border px-5 py-3">
            {formError && (
              <p role="alert" className="mb-2 text-sm text-destructive">{formError}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || custom.loading}>
                {saving ? 'Saving…' : shift ? 'Save changes' : 'Add shift'}
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
