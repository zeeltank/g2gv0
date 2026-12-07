'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useReturnFocus } from '@/hooks/use-return-focus'
import {
  SUGGESTED_STALE_DAYS,
  SWITCH_COPY,
  confirmCopy,
  parseDays,
  previewSentence,
  scenarioFor,
  summaryLine,
} from '@/lib/competency/engine-settings-view'
import type { EnginePreview, EngineSettings, EngineSwitchKey } from '@/services/competency/engine-settings'

export interface EngineSettingsPanelProps {
  settings: EngineSettings
  /** May this person change the switches? Otherwise they are shown, disabled, with the numbers. */
  canEdit: boolean
  saving: boolean
  /** What each switch would change; null when the back end cannot say (an older deploy) - the numbers are then left out, never guessed. */
  preview: EnginePreview | null
  message?: string | null
  error?: string | null
  /** Only called with the keys that changed: after the confirm step when something is being turned ON, straight away when it is being turned OFF. */
  onSave: (patch: Partial<EngineSettings>) => void
  /** The person typed a different number of days: count the stale scenario with it. */
  onPreviewDays?: (days: number) => void
}

type Pending = { key: EngineSwitchKey; patch: Partial<EngineSettings>; days?: number }

/**
 * The three capability-engine switches, for the Weighting & Configuration tab of the Competency Framework screen (FO1d, 7 Dec 2026).
 *
 * Props only, so the real panel is tested with the shapes the back end sends and without a router or a login. Every switch starts OFF; turning one ON goes through a confirm step that
 * says how many requirement rows, people and competencies it would change; turning one OFF is immediate. A person who may not change them sees the same panel, disabled, with the same numbers.
 */
export function EngineSettingsPanel({ settings, canEdit, saving, preview, message, error, onSave, onPreviewDays }: EngineSettingsPanelProps) {
  const [pending, setPending] = useState<Pending | null>(null)
  // TE4 (d): the question has no Radix trigger, so Escape or Cancel dropped the focus to the page; it goes back to the switch or the button that opened it.
  const { remember, onCloseAutoFocus } = useReturnFocus()
  const [days, setDays] = useState(String(settings.stale_after_days))
  // When the saved number changes (after a save), the box follows it. Done while rendering, guarded by the number it last saw, which is React's own pattern for state that tracks a prop.
  const [seenDays, setSeenDays] = useState(settings.stale_after_days)
  if (seenDays !== settings.stale_after_days) {
    setSeenDays(settings.stale_after_days)
    setDays(String(settings.stale_after_days))
  }

  const parsed = parseDays(days)
  const daysChanged = parsed !== null && parsed !== settings.stale_after_days
  const staleScenario = scenarioFor(preview, 'stale_after_days')
  const confirm = pending ? confirmCopy(pending.key, scenarioFor(preview, pending.key), pending.days) : null

  const toggle = (key: 'no_target_is_not_met' | 'self_rating_is_unverified', value: boolean) => {
    if (!value) {
      onSave({ [key]: false })
      return
    }
    setPending({ key, patch: { [key]: true } })
  }

  const saveDays = () => {
    if (parsed === null || !daysChanged) return
    if (parsed === 0) {
      onSave({ stale_after_days: 0 })
      return
    }
    setPending({ key: 'stale_after_days', patch: { stale_after_days: parsed }, days: parsed })
  }

  const switches: Array<{ key: 'no_target_is_not_met' | 'self_rating_is_unverified'; testId: string }> = [
    { key: 'no_target_is_not_met', testId: 'engine-switch-no-target' },
    { key: 'self_rating_is_unverified', testId: 'engine-switch-self-rating' },
  ]

  return (
    <section aria-label="Capability engine switches" className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-sm" data-testid="engine-settings-panel">
      <div>
        <h2 className="text-lg font-semibold text-foreground">How ratings are read</h2>
        <p className="mt-1 text-sm text-muted-foreground" data-testid="engine-summary">
          {summaryLine(settings)}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {switches.map(({ key, testId }) => {
          const sentence = previewSentence(scenarioFor(preview, key))
          return (
            <div key={key} className="flex min-w-0 flex-col gap-1.5">
              <label className="flex items-start gap-3">
                <Switch
                  checked={settings[key]}
                  disabled={!canEdit || saving}
                  onChange={(event) => {
                    remember(event.target)
                    toggle(key, event.target.checked)
                  }}
                  className="mt-0.5 shrink-0"
                  data-testid={testId}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{SWITCH_COPY[key].label}</span>
                  <span className="block text-xs text-muted-foreground">{SWITCH_COPY[key].help}</span>
                </span>
              </label>
              {sentence && (
                <p className="pl-[3.25rem] text-xs font-medium text-foreground" data-testid={`engine-preview-${key}`}>
                  {settings[key] ? sentence.replace('Turning this on changes', 'This changes') : sentence}
                </p>
              )}
            </div>
          )
        })}

        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">{SWITCH_COPY.stale_after_days.label}</span>
              <span className="block text-xs text-muted-foreground">{SWITCH_COPY.stale_after_days.help}</span>
            </label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={3650}
                value={days}
                disabled={!canEdit || saving}
                aria-label="Number of days after which a rating is stale"
                data-testid="engine-days-input"
                onChange={(event) => setDays(event.target.value)}
                onBlur={() => {
                  if (parsed !== null && parsed > 0 && onPreviewDays) onPreviewDays(parsed)
                }}
                className="h-9 w-24"
              />
              <Button
                variant="outline"
                disabled={!canEdit || saving || !daysChanged}
                onClick={(event) => {
                  remember(event.currentTarget)
                  saveDays()
                }}
                className="h-9 font-semibold"
                data-testid="engine-days-save"
              >
                Save
              </Button>
            </div>
          </div>
          {parsed === null && (
            <p className="text-xs text-destructive" data-testid="engine-days-invalid">
              Enter a whole number of days from 0 to 3650.
            </p>
          )}
          {settings.stale_after_days === 0 && canEdit && parsed === 0 && (
            <p className="text-xs text-muted-foreground">{SUGGESTED_STALE_DAYS} days is the number suggested.</p>
          )}
          {previewSentence(staleScenario) && (
            <p className="text-xs font-medium text-foreground" data-testid="engine-preview-stale_after_days">
              {preview ? `Counted with ${preview.stale_days} days. ` : ''}
              {settings.stale_after_days > 0
                ? previewSentence(staleScenario)?.replace('Turning this on changes', 'This changes')
                : previewSentence(staleScenario)}
            </p>
          )}
        </div>
      </div>

      {!canEdit && (
        <p className="text-xs text-muted-foreground" data-testid="engine-read-only">
          Only an HR Manager or an administrator can change these.
        </p>
      )}

      {(message || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={cn(
            'rounded-lg border px-3 py-2 text-xs font-medium text-foreground',
            error ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-muted/40',
          )}
        >
          {error || message}
        </p>
      )}

      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent className="sm:max-w-[480px]" data-testid="engine-confirm" onCloseAutoFocus={onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.body[0]}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm text-foreground">
            {confirm?.body.slice(1).map((line) => (
              <p key={line} className={line.startsWith('It changes') ? 'text-xs text-muted-foreground' : 'font-medium'}>
                {line}
              </p>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)} className="font-semibold">
              Cancel
            </Button>
            <Button
              disabled={saving}
              onClick={() => {
                if (pending) onSave(pending.patch)
                setPending(null)
              }}
              className="font-semibold"
            >
              {pending?.key === 'stale_after_days' && settings.stale_after_days > 0 ? `Change to ${pending.days} days` : 'Turn on'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
