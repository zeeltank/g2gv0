'use client'

import * as React from 'react'
import { AlertTriangle, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useShiftCheck } from '@/hooks/use-shift-check'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  WEEKDAYS,
  WEEKDAY_SHORT,
  briefWeek,
  leftAloneList,
  normaliseWeek,
  previewFigures,
  rosterFieldsForSave,
  weekProblems,
  weekdaysText,
} from '@/lib/hrms/shift-schedule'
import { cn } from '@/lib/utils'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { scheduleService, type DepartmentDefault } from '@/services/hrms/schedules'
import { shiftService, type AssignPreview, type Shift, type ShiftDay } from '@/services/organization/shifts'
import { ComplianceHints } from './compliance-hints'
import { Segmented } from './segmented'
import { WeekEditor } from './week-editor'
import { WeekStrip } from './week-strip'

export type AssignPerson = { user_id: number; name: string }

type Who = 'fixed' | 'department' | 'people'
type Mode = 'shift' | 'own'

/** A shift's week in a line; a server that sent no days gets its headline hours. */
function shiftLine(shift: Shift): string {
  return shift.days && shift.days.length > 0 ? briefWeek(shift.days) : `${shift.start_time}–${shift.end_time}`
}

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * Put people on a shift: pick who, pick the shift, SEE what it would change, then apply.
 *
 * This is the one place a roster is written in bulk and it is the only place it is written from, so the
 * Schedules tab, the Shifts tab, the Directory's bulk bar and one person's drawer all open this same
 * dialog. There is no second roster editor to drift from it.
 *
 * ── THE PREVIEW IS THE POINT ────────────────────────────────────────────────
 *
 * The numbers under the pickers are asked of the server with `preview: true`, which writes nothing and
 * computes with the same code the apply uses. "4 people keep days they chose themselves" is what the
 * old department apply was deleted for not saying. Those people are left alone unless the box under the
 * numbers is ticked, and ticking it asks again so the figures on screen are the figures the write will
 * produce.
 *
 * ── ONE PERSON CAN ALSO KEEP THEIR OWN HOURS ────────────────────────────────
 *
 * With exactly one person and `customFor`, a second mode writes hours that belong to nobody but them
 * (through the Employee save, as a custom week). Everything else is a shift.
 */
export function AssignScheduleDialog({
  open,
  onOpenChange,
  shifts,
  initialShiftId = null,
  people = [],
  departments = [],
  initialDepartmentId,
  customFor,
  onApplied,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Active shifts. An inactive shift cannot be given to anyone. */
  shifts: ReadonlyArray<Shift>
  initialShiftId?: number | null
  /** Who it is for, when that is already known (a selection, or one person's drawer). Empty lets the dialog ask. */
  people?: ReadonlyArray<AssignPerson>
  departments?: ReadonlyArray<DepartmentDefault>
  initialDepartmentId?: string
  /** One person and their current week: offers "Own hours" next to "Shift". */
  customFor?: { user_id: number; name: string; week: ReadonlyArray<ShiftDay> }
  onApplied: (message: string) => void | Promise<void>
}) {
  const { user } = useAuth()
  const active = React.useMemo(() => shifts.filter((shift) => Number(shift.status) === 1), [shifts])

  const fixed = people.length > 0
  const [who, setWho] = React.useState<Who>(fixed ? 'fixed' : 'department')
  const [mode, setMode] = React.useState<Mode>('shift')
  const [shiftId, setShiftId] = React.useState(initialShiftId ? String(initialShiftId) : '')
  const [departmentId, setDepartmentId] = React.useState(initialDepartmentId ?? '')
  const [daysMode, setDaysMode] = React.useState<'all' | 'some'>('all')
  const [chosenDays, setChosenDays] = React.useState<string[]>([])
  const [override, setOverride] = React.useState(false)

  // The people who were picked by name, and the search that finds them.
  const [picked, setPicked] = React.useState<Record<number, string>>({})
  const [query, setQuery] = React.useState('')
  const [found, setFound] = React.useState<AssignPerson[]>([])
  const [finding, setFinding] = React.useState(false)

  // A whole department, resolved to ids.
  const [resolved, setResolved] = React.useState<{ key: string; ids: number[]; names: Record<number, string>; truncated: boolean; total: number } | null>(null)
  const [resolving, setResolving] = React.useState(false)

  // The preview, and who would be left alone before the override was ticked.
  const [preview, setPreview] = React.useState<AssignPreview | null>(null)
  const [previewing, setPreviewing] = React.useState(false)
  const [previewError, setPreviewError] = React.useState('')
  const [baseline, setBaseline] = React.useState<{ count: number; who: Array<{ user_id: number; weekdays: string[]; name?: string }> } | null>(null)

  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState('')

  // Own hours (one person only).
  const [ownWeek, setOwnWeek] = React.useState<ShiftDay[]>(() => normaliseWeek(customFor?.week))
  const ownProblems = React.useMemo(() => weekProblems(ownWeek), [ownWeek])
  const ownCheck = useShiftCheck(ownWeek, 0, open && mode === 'own')

  const shift = active.find((entry) => String(entry.id) === shiftId) ?? null

  const weekdays = daysMode === 'some' ? WEEKDAYS.filter((day) => chosenDays.includes(day)) : []

  /** Names for everyone this dialog has heard of, so a left-alone list can say who. */
  const names = React.useMemo(() => {
    const out: Record<number, string> = { ...(resolved?.names ?? {}), ...picked }
    for (const person of people) out[person.user_id] = person.name
    return out
  }, [people, picked, resolved])

  const targetIds = React.useMemo(() => {
    if (who === 'fixed') return people.map((person) => person.user_id)
    if (who === 'people') return Object.keys(picked).map(Number)
    return resolved && resolved.key === `d:${departmentId}` ? resolved.ids : []
  }, [who, people, picked, resolved, departmentId])

  const idsKey = targetIds.join(',')
  const daysKey = weekdays.join(',')

  // Find people by name for "Pick people".
  React.useEffect(() => {
    if (!open || who !== 'people') return
    let live = true
    const handle = setTimeout(async () => {
      setFinding(true)
      try {
        const response = await scheduleService.overview(getLaravelContext(user), { search: query.trim() || undefined, perPage: 8 })
        if (live) setFound((response.data?.employees ?? []).map((row) => ({ user_id: row.user_id, name: row.name })))
      } catch {
        if (live) setFound([])
      } finally {
        if (live) setFinding(false)
      }
    }, query ? 300 : 0)
    return () => { live = false; clearTimeout(handle) }
  }, [open, who, query, user])

  // Turn a department into the people in it.
  React.useEffect(() => {
    if (!open || who !== 'department' || !departmentId) return
    let live = true
    const handle = setTimeout(async () => {
      setResolving(true)
      try {
        const result = await scheduleService.allIds(getLaravelContext(user), { departmentId })
        if (live) setResolved({ key: `d:${departmentId}`, ...result })
      } catch (cause) {
        if (live) {
          setResolved(null)
          setPreviewError(toMessage(cause, 'Could not list the people in that department.'))
        }
      } finally {
        if (live) setResolving(false)
      }
    }, 0)
    return () => { live = false; clearTimeout(handle) }
  }, [open, who, departmentId, user])

  // What the assign would do. Asked again whenever anything it depends on changes.
  React.useEffect(() => {
    if (!open || mode !== 'shift') return
    if (!shiftId || targetIds.length === 0) {
      const clear = setTimeout(() => { setPreview(null); setPreviewError(''); setPreviewing(false) }, 0)
      return () => clearTimeout(clear)
    }
    let live = true
    const handle = setTimeout(async () => {
      setPreviewing(true)
      setPreviewError('')
      try {
        const response = await shiftService.assignPreview(getLaravelContext(user), Number(shiftId), targetIds, {
          weekdays: weekdays.length > 0 ? weekdays : undefined,
          overrideEmployeeHours: override,
        })
        if (!live) return
        setPreview(response.data ?? null)
        if (!override) {
          const alone = leftAloneList(response.data?.employees_left_alone_list)
          setBaseline({ count: Number(response.data?.employees_left_alone ?? alone.length), who: alone })
        }
      } catch (cause) {
        if (!live) return
        setPreview(null)
        setPreviewError(toMessage(cause, 'Could not work out what this would change.'))
      } finally {
        if (live) setPreviewing(false)
      }
    }, 250)
    return () => { live = false; clearTimeout(handle) }
    // `weekdays` is derived from `daysKey`; listing the key keeps the effect from re-running on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, shiftId, idsKey, daysKey, override, user])

  const figures = previewFigures(preview)
  const leftAlone = baseline && baseline.count > 0 ? baseline : null
  const touched = figures.willChange

  const description =
    who === 'fixed'
      ? `${people.length} ${people.length === 1 ? 'person' : 'people'}: ${people.slice(0, 3).map((person) => person.name).join(', ')}${people.length > 3 ? ` and ${people.length - 3} more` : ''}`
      : 'Choose who, then a shift. You see what changes before anything is written.'

  async function apply() {
    setError('')
    setSaving(true)
    try {
      const response = await shiftService.assign(getLaravelContext(user), Number(shiftId), targetIds, {
        weekdays: weekdays.length > 0 ? weekdays : undefined,
        overrideEmployeeHours: override,
      })
      const parts = [`${response.updated ?? 0} updated`]
      if (response.unchanged) parts.push(`${response.unchanged} already matched`)
      if (response.left_alone) parts.push(`${response.left_alone} kept their own days`)
      await onApplied(response.message || `${shift?.name ?? 'Shift'}: ${parts.join(', ')}.`)
      onOpenChange(false)
    } catch (cause) {
      setError(toMessage(cause, 'Could not put them on the shift.'))
    } finally {
      setSaving(false)
    }
  }

  async function saveOwn() {
    if (!customFor) return
    setError('')
    if (ownProblems.errors.length > 0) return setError(ownProblems.errors[0])
    // Only a week that differs from the one on record is sent: a save that changed nothing writes nothing.
    const roster = rosterFieldsForSave({ week: customFor.week }, { week: ownWeek })
    if (!roster.schedule) return setError('Nothing has changed.')
    setSaving(true)
    try {
      const response = await employeeDirectoryService.update(getLaravelContext(user), customFor.user_id, { schedule: roster.schedule })
      await onApplied(response?.message || `${customFor.name}'s own hours are saved.`)
      onOpenChange(false)
    } catch (cause) {
      setError(toMessage(cause, 'Could not save these hours.'))
    } finally {
      setSaving(false)
    }
  }

  const overwriting = figures.overwrites > 0
  const applyLabel = saving
    ? 'Applying…'
    : touched === 0 && preview
      ? 'Nothing to change'
      : `Apply to ${touched || targetIds.length} ${(touched || targetIds.length) === 1 ? 'person' : 'people'}`

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <DialogHeader className="mb-0 border-b border-border px-5 py-4 pr-12">
          <DialogTitle>{customFor ? `Change ${customFor.name}’s schedule` : 'Put people on a shift'}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 px-5 py-4">
          {customFor && (
            <Segmented
              label="What to change"
              value={mode}
              onChange={setMode}
              options={[
                { id: 'shift', label: 'Put on a shift' },
                { id: 'own', label: 'Own hours' },
              ]}
            />
          )}

          {mode === 'own' && customFor ? (
            <div className="flex flex-col gap-3">
              <WeekEditor week={ownWeek} onChange={setOwnWeek} errors={ownProblems.byDay} idPrefix="own-week" />
              <ComplianceHints warnings={ownCheck.warnings} checking={ownCheck.checking} checked={ownCheck.checked} />
              <p className="text-xs text-muted-foreground">
                These hours belong to {customFor.name} alone. They stay when a shift is edited.
              </p>
            </div>
          ) : (
            <>
              {!fixed && (
                <div className="flex flex-col gap-2">
                  <Segmented
                    label="Who"
                    value={who}
                    onChange={(next) => { setWho(next); setPreview(null); setBaseline(null); setOverride(false) }}
                    options={[
                      { id: 'department', label: 'A whole department' },
                      { id: 'people', label: 'Pick people', count: Object.keys(picked).length || null },
                    ]}
                  />

                  {who === 'department' ? (
                    <div className="flex flex-col gap-1.5">
                      <Select
                        aria-label="Department"
                        size="sm"
                        value={departmentId}
                        onChange={(next) => { setDepartmentId(next); setPreview(null); setBaseline(null); setOverride(false) }}
                        placeholder="Choose a department"
                        options={departments.map((department) => ({
                          value: String(department.department_id),
                          label: `${department.department_name} (${department.employee_count})`,
                        }))}
                      />
                      {resolving && <p className="text-xs text-muted-foreground">Finding the people…</p>}
                      {resolved && resolved.key === `d:${departmentId}` && resolved.truncated && (
                        <p className="text-xs text-muted-foreground">
                          Only the first {resolved.ids.length} of {resolved.total} people are included.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input
                          size="sm"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="Name or employee code…"
                          aria-label="Find people"
                          className="pl-8"
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </div>
                      <ul className="max-h-40 overflow-y-auto rounded-lg border border-border" aria-busy={finding}>
                        {found.length === 0 ? (
                          <li className="px-3 py-3 text-xs text-muted-foreground">{finding ? 'Searching…' : 'Nobody found.'}</li>
                        ) : (
                          found.map((person) => (
                            <li key={person.user_id} className="border-b border-border last:border-b-0">
                              <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-accent">
                                <Checkbox
                                  checked={picked[person.user_id] !== undefined}
                                  onCheckedChange={(checked) =>
                                    setPicked((current) => {
                                      const next = { ...current }
                                      if (checked === true) next[person.user_id] = person.name
                                      else delete next[person.user_id]
                                      return next
                                    })
                                  }
                                />
                                <span className="truncate">{person.name}</span>
                              </label>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <span id="assign-shift-label" className="text-sm font-medium text-foreground">Shift</span>
                <Select
                  aria-label="Shift"
                  size="sm"
                  value={shiftId}
                  onChange={(next) => { setShiftId(next); setOverride(false); setBaseline(null) }}
                  placeholder={active.length === 0 ? 'No active shifts yet' : 'Choose a shift'}
                  options={active.map((entry) => ({
                    value: String(entry.id),
                    label: `${entry.name} · ${shiftLine(entry)}`,
                  }))}
                />
                {shift && (
                  <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <WeekStrip week={shift.days ?? []} color={shift.color} size="sm" />
                    <span className="min-w-0 text-xs tabular-nums text-muted-foreground">
                      {shiftLine(shift)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-foreground">Days</span>
                <Segmented
                  label="Days to change"
                  value={daysMode}
                  onChange={(next) => { setDaysMode(next); setOverride(false); setBaseline(null) }}
                  options={[
                    { id: 'all', label: 'The whole week' },
                    { id: 'some', label: 'Only some days' },
                  ]}
                />
                {daysMode === 'some' && (
                  <div role="group" aria-label="Days" className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((day) => {
                      const on = chosenDays.includes(day)
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setChosenDays((current) => (on ? current.filter((entry) => entry !== day) : [...current, day]))}
                          className={cn(
                            'h-7 min-w-11 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            on ? 'border-primary bg-primary/10 text-foreground' : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground',
                          )}
                        >
                          {WEEKDAY_SHORT[day]}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div aria-live="polite" className="rounded-lg border border-border bg-muted/30 p-3">
                {!shiftId || targetIds.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {targetIds.length === 0 ? 'Choose who to see what would change.' : 'Choose a shift to see what would change.'}
                  </p>
                ) : previewing && !preview ? (
                  <div className="flex flex-col gap-2" aria-busy="true">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                ) : previewError ? (
                  <p className="text-sm text-destructive">{previewError}</p>
                ) : preview ? (
                  <div className={cn('flex flex-col gap-2.5', previewing && 'opacity-60')}>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
                      <Figure label={figures.people === 1 ? 'Person' : 'People'} value={figures.people} />
                      <Figure label="Will change" value={figures.willChange} strong />
                      <Figure label="Already match" value={figures.alreadyMatch} />
                      <Figure label="Keep own days" value={figures.keepOwn} />
                    </div>

                    {weekdays.length > 0 && (
                      <p className="text-xs text-muted-foreground">Only {weekdaysText(weekdays)}.</p>
                    )}

                    {overwriting && (
                      <p className="flex items-start gap-1.5 text-xs text-foreground">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                        {figures.overwrites} {figures.overwrites === 1 ? 'day' : 'days'} that already have hours will be replaced. The old hours are kept in the history.
                      </p>
                    )}

                    {preview.per_weekday && preview.per_weekday.length > 0 && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Day by day</summary>
                        <table className="mt-1.5 w-full tabular-nums">
                          <tbody>
                            {preview.per_weekday.map((row) => (
                              <tr key={row.weekday} className="border-t border-border">
                                <th scope="row" className="py-1 pr-3 text-left font-medium text-foreground">
                                  {WEEKDAY_SHORT[row.weekday as keyof typeof WEEKDAY_SHORT] ?? row.weekday}
                                </th>
                                <td className="py-1 pr-3 text-muted-foreground">
                                  {row.is_working === false ? 'off' : row.in_time && row.out_time ? `${row.in_time}–${row.out_time}` : '—'}
                                </td>
                                <td className="py-1 text-right text-muted-foreground">
                                  {(row.would_change ?? 0) + (row.would_set ?? 0)} change
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    )}
                  </div>
                ) : null}
              </div>

              {leftAlone && (
                <div className="rounded-lg border border-border p-3">
                  <p className="text-sm text-foreground">
                    {leftAlone.count} {leftAlone.count === 1 ? 'person has' : 'people have'} days they set themselves
                    {leftAlone.who.length > 0 && (
                      <span className="text-muted-foreground">
                        {' '}({leftAlone.who.slice(0, 3).map((entry) => entry.name ?? names[entry.user_id] ?? `#${entry.user_id}`).join(', ')}
                        {leftAlone.who.length > 3 ? ` and ${leftAlone.who.length - 3} more` : ''})
                      </span>
                    )}
                    . {override ? 'These will be changed too.' : 'They are left alone.'}
                  </p>
                  <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-muted-foreground">
                    <Checkbox
                      className="mt-0.5"
                      checked={override}
                      onCheckedChange={(checked) => setOverride(checked === true)}
                    />
                    <span>Change their days too. They asked for these hours and somebody approved them.</span>
                  </label>
                </div>
              )}

              {preview?.warnings && preview.warnings.length > 0 && (
                <ComplianceHints warnings={preview.warnings} checking={false} checked />
              )}

              <p className="text-xs text-muted-foreground">
                The week decides who is late and who is absent. Pay is worked out from attendance as before.
              </p>
            </>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="mt-0 border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          {mode === 'own' && customFor ? (
            <Button type="button" onClick={() => void saveOwn()} disabled={saving}>
              {saving ? 'Saving…' : 'Save hours'}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => void apply()}
              disabled={saving || previewing || !preview || touched === 0}
              variant={override && figures.keepOwn === 0 && leftAlone ? 'destructive' : 'default'}
            >
              {applyLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Figure({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className={cn('text-lg tabular-nums leading-tight', strong ? 'font-semibold text-foreground' : 'text-foreground')}>{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}
