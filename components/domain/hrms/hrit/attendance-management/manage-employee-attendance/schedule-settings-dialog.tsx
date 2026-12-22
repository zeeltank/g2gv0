'use client'

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useScheduleSettings } from '@/hooks/use-schedule-settings'
import { graceFromProblem, nextMonthKey } from '@/lib/hrms/shift-schedule'
import type { CompliancePack } from '@/services/organization/shifts'

const PACKS: ReadonlyArray<{ value: CompliancePack; label: string }> = [
  { value: 'gujarat_shops', label: 'Gujarat Shops and Establishments Act' },
  { value: 'osh_code', label: 'OSH Code 2020' },
  { value: 'off', label: 'No hints' },
]

/**
 * The two switches of the organisation: which working-hours rules the editor hints from, and whether a
 * shift's grace minutes count towards lateness.
 *
 * Grace is off until it is switched on and takes effect from the first day of a month that has not started,
 * so a month already under way keeps being judged the way it was. It changes lateness on the attendance
 * screens; payroll does not use it, and the dialog says so where it is true.
 *
 * Mount it with a new `key` each time it opens: it takes its values once the settings arrive.
 */
export function ScheduleSettingsDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (message: string) => void | Promise<void>
}) {
  const { settings, loaded, isLoading, isSaving, error, save } = useScheduleSettings()
  const [pack, setPack] = React.useState<CompliancePack | null>(null)
  const [graceOn, setGraceOn] = React.useState<boolean | null>(null)
  const [graceFrom, setGraceFrom] = React.useState<string | null>(null)
  const [problem, setProblem] = React.useState('')

  const effective = {
    compliance_pack: pack ?? settings.compliance_pack,
    grace_enabled: graceOn ?? settings.grace_enabled,
    grace_from: graceFrom ?? settings.grace_from ?? '',
  }
  const minMonth = nextMonthKey()

  async function submit() {
    setProblem('')
    if (effective.grace_enabled) {
      const message = graceFromProblem(effective.grace_from)
      if (message) return setProblem(message)
    }
    const ok = await save({
      compliance_pack: effective.compliance_pack,
      grace_enabled: effective.grace_enabled,
      grace_from: effective.grace_enabled ? effective.grace_from : null,
    })
    if (ok) {
      await onSaved?.('Settings saved.')
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Schedule settings</DialogTitle>
          <DialogDescription>Both apply to the whole organisation.</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : !loaded ? (
          <p role="alert" className="text-sm text-destructive">{error ?? 'Could not load the settings.'}</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="settings-pack">Working-hours hints</Label>
              <Select
                id="settings-pack"
                size="sm"
                value={effective.compliance_pack}
                onChange={(next) => setPack(next as CompliancePack)}
                options={PACKS.map((entry) => ({ value: entry.value, label: entry.label }))}
              />
              <p className="text-xs text-muted-foreground">Hints only warn. They never stop a save.</p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <Switch checked={effective.grace_enabled} onChange={(event) => setGraceOn(event.target.checked)} />
                <span>
                  Count grace minutes
                  <span className="block text-xs text-muted-foreground">A person is late only after the shift’s grace has passed.</span>
                </span>
              </label>

              {effective.grace_enabled && (
                <div className="flex flex-col gap-1.5 pl-14">
                  <Label htmlFor="settings-grace-from">From</Label>
                  <Input
                    id="settings-grace-from"
                    type="month"
                    size="sm"
                    min={minMonth}
                    value={effective.grace_from}
                    onChange={(event) => setGraceFrom(event.target.value)}
                    className="w-44"
                  />
                  <p className="text-xs text-muted-foreground">The earliest is {minMonth}. Months already under way are not changed.</p>
                </div>
              )}

              <p className="text-xs text-muted-foreground">Grace changes lateness on the attendance screens. Payroll is not changed by it.</p>
            </div>

            {(problem || error) && <p role="alert" className="text-sm text-destructive">{problem || error}</p>}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={isSaving || !loaded}>
            {isSaving ? 'Saving…' : 'Save settings'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
