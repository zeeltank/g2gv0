'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { EvidenceSettings } from '@/services/competency/evidence-settings'

export function EvidenceSettingsPanel({ settings, canEdit, saving, message, error, onSave }: {
  settings: EvidenceSettings
  canEdit: boolean
  saving: boolean
  message?: string | null
  error?: string | null
  onSave: (patch: Partial<EvidenceSettings>) => void
}) {
  const [mode, setMode] = useState(settings.evidence_mode)
  const [tasks, setTasks] = useState(settings.task_moves_level)
  const [minimum, setMinimum] = useState(String(settings.task_min_verified))
  const [windowDays, setWindowDays] = useState(String(settings.task_window_days))

  const save = () => {
    const min = Number(minimum)
    const days = Number(windowDays)
    if (!Number.isInteger(min) || min < 1 || min > 50 || !Number.isInteger(days) || days < 1 || days > 3650) return
    onSave({ evidence_mode: mode, task_moves_level: tasks, task_min_verified: min, task_window_days: days })
  }

  return (
    <section aria-label="Automatic capability evidence settings" className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-sm" data-testid="evidence-settings-panel">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Automatic capability evidence</h2>
        <p className="mt-1 text-sm text-muted-foreground">Verified quiz, assessment and second-person task evidence can update proficiency automatically. Course completion, certificates, plan ticks and self-ratings never do.</p>
      </div>
      <label className="flex items-start gap-3">
        <Switch checked={mode === 'automatic'} disabled={!canEdit || saving} onChange={(event) => setMode(event.target.checked ? 'automatic' : 'proposal')} data-testid="evidence-automatic-switch" />
        <span><span className="block text-sm font-semibold">Automatic capability updates</span><span className="block text-xs text-muted-foreground">Exceptions such as written answers and protected lowerings remain for a person.</span></span>
      </label>
      <label className="flex items-start gap-3">
        <Switch checked={tasks} disabled={!canEdit || saving} onChange={(event) => setTasks(event.target.checked)} data-testid="evidence-task-switch" />
        <span><span className="block text-sm font-semibold">Verified tasks may raise proficiency</span><span className="block text-xs text-muted-foreground">The approver must be different from the assignee.</span></span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Verified tasks needed<Input type="number" min={1} max={50} value={minimum} disabled={!canEdit || saving} onChange={(event) => setMinimum(event.target.value)} className="mt-1" /></label>
        <label className="text-sm font-semibold">Evidence window (days)<Input type="number" min={1} max={3650} value={windowDays} disabled={!canEdit || saving} onChange={(event) => setWindowDays(event.target.value)} className="mt-1" /></label>
      </div>
      {canEdit ? <Button disabled={saving} onClick={save} className="self-start">Save evidence settings</Button> : <p className="text-xs text-muted-foreground">Only an HR Manager or administrator can change these settings.</p>}
      {(message || error) && <p role={error ? 'alert' : 'status'} className={cn('rounded-lg border px-3 py-2 text-xs', error ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-muted/40')}>{error || message}</p>}
    </section>
  )
}
