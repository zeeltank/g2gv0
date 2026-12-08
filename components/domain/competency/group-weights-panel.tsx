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
  NOT_FILED,
  NOT_FILED_LABEL,
  NOT_FILED_NOTE,
  READ_ONLY_NOTE,
  SWITCH_COPY,
  changedWeights,
  confirmCopy,
  draftFrom,
  groupSizeText,
  hasInvalid,
  percentText,
  previewSentence,
  sharesFor,
  totalLine,
  typedFrom,
  type WeightDraft,
} from '@/lib/competency/group-weights'
import type { GroupWeightsData, GroupWeightsPatch, GroupWeightsPreview } from '@/services/competency/group-weights'

export interface GroupWeightsPanelProps {
  data: GroupWeightsData
  /** May this person change the weights? Otherwise they are shown, disabled, with the same numbers. */
  canEdit: boolean
  saving: boolean
  /** What turning the switch on would change; null when the back end cannot say (an older deploy) - the numbers are then left out, never guessed. */
  preview: GroupWeightsPreview | null
  message?: string | null
  error?: string | null
  /** Only called with what changed: the boxes that differ (Save), or the switch (after the confirm step when turning ON, straight away when turning OFF). */
  onSave: (patch: GroupWeightsPatch) => void
}

const signatureOf = (data: GroupWeightsData) => data.groups.map((group) => `${group.id}:${group.weight ?? ''}`).join('|')

/**
 * The weight of each competency group and the switch that lets them feed the overall role fit, for the Weighting & Configuration tab of the Competency Framework screen (FO8, 7 Dec 2026).
 *
 * Props only, so the real panel is tested with the shapes the back end sends and without a router or a login. A number is relative and never blocked on a total: the line under the boxes
 * says what the numbers come to and that they are scaled to 100%, and each group says what it will count for as the person types. The switch starts OFF; turning it ON goes through a confirm
 * step that says how many people's role fit it would change; turning it OFF is immediate.
 */
export function GroupWeightsPanel({ data, canEdit, saving, preview, message, error, onSave }: GroupWeightsPanelProps) {
  const [draft, setDraft] = useState<WeightDraft>(() => draftFrom(data.groups))
  // When the saved numbers change (after a save), the boxes follow them. Done while rendering, guarded by the signature it last saw, which is React's own pattern for state that tracks a prop.
  const [seen, setSeen] = useState(() => signatureOf(data))
  const [confirming, setConfirming] = useState(false)
  // TE4 (d): the question has no Radix trigger, so Escape or Cancel dropped the focus to the page; it goes back to the switch that opened it.
  const { remember, onCloseAutoFocus } = useReturnFocus()
  if (seen !== signatureOf(data)) {
    setSeen(signatureOf(data))
    setDraft(draftFrom(data.groups))
  }

  const on = data.settings.role_fit_uses_weights
  const hasNotFiled = data.not_filed !== null
  const buckets = [...data.groups.map((group) => group.id), ...(hasNotFiled ? [NOT_FILED] : [])]
  const shares = sharesFor(buckets, typedFrom(draft))
  const changes = changedWeights(draft, data.groups)
  const invalid = hasInvalid(draft)
  const anySaved = data.groups.some((group) => group.weight !== null && group.weight !== undefined)
  const sentence = previewSentence(preview, on)
  const confirm = confirmCopy(preview, anySaved)
  const disabled = !canEdit || saving

  return (
    <section
      aria-label="Weight by competency group"
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-sm"
      data-testid="group-weights-panel"
    >
      <div>
        <h2 className="text-lg font-semibold text-foreground">Weight by competency group</h2>
        <p className="mt-1 text-sm text-muted-foreground" data-testid="group-weights-intro">
          Give each group of competencies a number to say how much it counts in the overall role fit. The numbers are relative: there is no total to add up, we scale them to 100% for you.
        </p>
      </div>

      {data.groups.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="group-weights-empty">
          There are no competency groups yet. Groups are created in the Competency Library.
        </p>
      ) : (
        <div className="flex flex-col gap-2" data-testid="group-weights-rows">
          {data.groups.map((group) => (
            <div
              key={group.id}
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center"
              data-testid={`group-weight-row-${group.id}`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{group.name}</p>
                <p className="text-xs text-muted-foreground">{groupSizeText(group)}</p>
              </div>
              <div className="flex items-center gap-3">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={draft[group.id] ?? ''}
                  placeholder="No number"
                  disabled={disabled}
                  aria-label={`Weight for ${group.name}`}
                  data-testid={`group-weight-input-${group.id}`}
                  onChange={(event) => setDraft((current) => ({ ...current, [group.id]: event.target.value }))}
                  className="h-9 w-28"
                />
                <span className="w-32 text-xs font-medium text-foreground" data-testid={`group-weight-share-${group.id}`}>
                  Counts for {percentText(shares[group.id] ?? 0)}
                </span>
              </div>
            </div>
          ))}

          {hasNotFiled && data.not_filed && (
            <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-dashed border-border p-3 sm:flex-row sm:items-center" data-testid="group-weight-row-not-filed">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{NOT_FILED_LABEL}</p>
                <p className="text-xs text-muted-foreground">
                  {data.not_filed.competencies} {data.not_filed.competencies === 1 ? 'competency' : 'competencies'} with no group. {NOT_FILED_NOTE}
                </p>
              </div>
              <span className="w-32 text-xs font-medium text-foreground sm:text-right" data-testid="group-weight-share-not-filed">
                Counts for {percentText(shares[NOT_FILED] ?? 0)}
              </span>
            </div>
          )}
        </div>
      )}

      {data.groups.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-foreground" data-testid="group-weights-total">
            {totalLine(draft, data.groups.length, hasNotFiled)}
          </p>
          {invalid && (
            <p className="text-xs text-destructive" data-testid="group-weights-invalid">
              Enter a number from 0 to 100, or leave the box empty.
            </p>
          )}
          <div className="flex items-center gap-2">
            <Button
              disabled={disabled || invalid || changes.length === 0}
              onClick={() => onSave({ weights: changes })}
              className="h-9 font-semibold"
              data-testid="group-weights-save"
            >
              Save numbers
            </Button>
            <Button
              variant="outline"
              disabled={disabled || changes.length === 0}
              onClick={() => setDraft(draftFrom(data.groups))}
              className="h-9 font-semibold"
              data-testid="group-weights-reset"
            >
              Undo changes
            </Button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-1.5">
        <label className="flex items-start gap-3">
          <Switch
            checked={on}
            disabled={disabled}
            onChange={(event) => {
              remember(event.target)
              if (!event.target.checked) {
                onSave({ role_fit_uses_weights: false })
                return
              }
              setConfirming(true)
            }}
            className="mt-0.5 shrink-0"
            data-testid="group-weights-switch"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">{SWITCH_COPY.label}</span>
            <span className="block text-xs text-muted-foreground">{SWITCH_COPY.help}</span>
          </span>
        </label>
        {sentence && (
          <p className="pl-[3.25rem] text-xs font-medium text-foreground" data-testid="group-weights-preview">
            {sentence}
          </p>
        )}
        {on && (
          <p className="pl-[3.25rem] text-xs text-muted-foreground" data-testid="group-weights-on">
            This is on: the overall role fit is a weighted average of the groups.
          </p>
        )}
      </div>

      {!canEdit && (
        <p className="text-xs text-muted-foreground" data-testid="group-weights-read-only">
          {READ_ONLY_NOTE}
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

      <Dialog open={confirming} onOpenChange={(open) => !open && setConfirming(false)}>
        <DialogContent className="sm:max-w-[480px]" data-testid="group-weights-confirm" onCloseAutoFocus={onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>{confirm.title}</DialogTitle>
            <DialogDescription>{confirm.body[0]}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 text-sm text-foreground">
            {confirm.body.slice(1).map((line) => (
              <p key={line} className={line.startsWith('It changes') ? 'text-xs text-muted-foreground' : 'font-medium'}>
                {line}
              </p>
            ))}
            {changes.length > 0 && <p className="text-xs text-muted-foreground">Numbers you typed but did not save are not part of this.</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} className="font-semibold">
              Cancel
            </Button>
            <Button
              disabled={saving}
              onClick={() => {
                onSave({ role_fit_uses_weights: true })
                setConfirming(false)
              }}
              className="font-semibold"
            >
              Turn on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
