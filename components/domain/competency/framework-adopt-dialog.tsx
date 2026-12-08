'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  confirmSentence,
  disabledReason,
  initialSelection,
  orderRoles,
  peopleSentence,
  resultSentence,
  selectionToSend,
  type AdoptionPreview,
  type AdoptionResult,
} from '@/lib/competency/framework-adoption'

/**
 * "USE FOR A ROLE" - a role adopts a framework (FO9, DEC3 = A, 7 Dec 2026).
 *
 * Three steps in one dialog, and nothing is written until the last button:
 *   1. choose the role, read the table (what the framework would add, at the framework's own default levels; members it gave no level for are shown, flagged and cannot be ticked);
 *   2. confirm: one sentence names how many requirements will be added, to which role, and how many people hold it;
 *   3. the result: what was added, and a button to Role requirements.
 *
 * Props-only: the host owns the network (hooks/use-framework-adoption.ts), so this is tested with data the real organisations do not have.
 */
export interface AdoptionRoleOption {
  id: number
  jobrole: string
  department?: string
}

export interface FrameworkAdoptDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  framework: { id: number; name: string; jobrole_id: number | null } | null
  roles: AdoptionRoleOption[]
  /** The role in the picker, or null while none is chosen. */
  roleId: number | null
  onRoleChange: (roleId: number) => void
  loading: boolean
  preview: AdoptionPreview | null
  error: string | null
  applying: boolean
  applyError: string | null
  result: AdoptionResult | null
  /** "3 · Applied Expertise" for a level; the host passes the organisation's own words. */
  levelName: (level: number) => string
  /** Send exactly these members. */
  onApply: (competencyIds: number[]) => void
  onOpenRoleRequirements: (roleId: number) => void
  /** Back to the role picker after a result. */
  onStartOver: () => void
  /** Hands the focus back to the button that opened the dialog (hooks/use-return-focus.ts): a dialog opened from state has no Radix trigger to give it back to. */
  onCloseAutoFocus?: (event: Event) => void
}

export function FrameworkAdoptDialog({
  open, onOpenChange, framework, roles, roleId, onRoleChange, loading, preview, error, applying, applyError, result, levelName, onApply, onOpenRoleRequirements, onStartOver, onCloseAutoFocus,
}: FrameworkAdoptDialogProps) {
  const [ticked, setTicked] = useState<number[]>(() => initialSelection(preview))
  const [step, setStep] = useState<'choose' | 'confirm'>('choose')

  // A new table (another role, another framework, a fresh read) starts with every addable row ticked and on the first step. Derived during render, not in an effect.
  const key = preview ? `${preview.framework.id}:${preview.role.id}:${preview.proposals.map((p) => p.competency_id).join(',')}` : ''
  const [lastKey, setLastKey] = useState(key)
  if (key !== lastKey) {
    setLastKey(key)
    setTicked(initialSelection(preview))
    setStep('choose')
  }

  // Leaving the dialog and coming back starts clean too.
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) setStep('choose')
  }

  const tickedSet = new Set(ticked)
  const toSend = selectionToSend(preview, tickedSet)
  const toggle = (id: number, on: boolean) => setTicked((current) => (on ? [...current.filter((c) => c !== id), id] : current.filter((c) => c !== id)))

  const roleOptions = orderRoles(roles, framework?.jobrole_id ?? null).map((r) => ({
    value: String(r.id),
    label: r.department ? `${r.department} - ${r.jobrole}` : r.jobrole,
  }))
  const roleName = preview?.role.name ?? roles.find((r) => r.id === roleId)?.jobrole ?? 'this role'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="adopt-dialog" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Use this framework for a role</DialogTitle>
          <DialogDescription>
            {`${framework ? `"${framework.name}"` : 'The framework'} adds its competencies to a role's requirements at the framework's default levels. Requirements the role already has are never changed.`}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div data-testid="adopt-result" className="flex flex-col gap-3">
            <p className="text-sm text-foreground" data-testid="adopt-result-text">{resultSentence(result)}</p>
            {result.added.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {result.added.map((a) => (
                  <li key={a.competency_id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2 text-sm" data-testid={`adopt-added-${a.competency_id}`}>
                    <span className="font-semibold text-foreground truncate">{a.name ?? `Competency #${a.competency_id}`}</span>
                    <span className="text-muted-foreground shrink-0">{`${a.level} · ${levelName(a.level)}`}</span>
                  </li>
                ))}
              </ul>
            )}
            {result.already_there.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {result.already_there.length} already required, left as they were: {result.already_there.map((a) => a.name ?? `#${a.competency_id}`).join(', ')}.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <label htmlFor="adopt-role" className="text-xs font-semibold text-muted-foreground">Job role</label>
              <div className="mt-1" data-testid="adopt-role">
                <Select
                  id="adopt-role"
                  aria-label="Job role"
                  value={roleId === null ? '' : String(roleId)}
                  placeholder="Choose the role that should adopt it"
                  options={roleOptions}
                  disabled={applying || step === 'confirm'}
                  onChange={(v) => v && onRoleChange(Number(v))}
                />
              </div>
            </div>

            {roleId === null && <p className="text-sm text-muted-foreground" data-testid="adopt-pick">Choose a role to see what the framework would add.</p>}
            {roleId !== null && loading && (
              <div className="space-y-2" data-testid="adopt-loading">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
              </div>
            )}
            {roleId !== null && !loading && error && <p role="alert" className="text-sm text-destructive" data-testid="adopt-error">{error}</p>}

            {preview && !loading && (
              <>
                <p className="text-sm text-foreground" data-testid="adopt-people">{peopleSentence(preview.people_in_role, preview.role.name)}</p>
                {preview.message && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground" data-testid="adopt-message">{preview.message}</p>}

                {preview.proposals.length > 0 && (
                  <div className="flex flex-col gap-1.5" data-testid="adopt-table">
                    {preview.proposals.map((p) => {
                      const why = disabledReason(p)
                      const locked = why !== null
                      return (
                        <div
                          key={p.competency_id}
                          data-testid={`adopt-row-${p.competency_id}`}
                          data-status={p.status}
                          className={`flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 ${locked ? 'bg-muted/40' : 'bg-background'}`}
                        >
                          <label className="flex min-w-0 items-center gap-3">
                            <Checkbox
                              aria-label={`Add ${p.name}`}
                              data-testid={`adopt-check-${p.competency_id}`}
                              checked={!locked && tickedSet.has(p.competency_id)}
                              disabled={locked || step === 'confirm' || applying}
                              onCheckedChange={(on) => toggle(p.competency_id, on)}
                            />
                            <span className="truncate text-sm font-semibold text-foreground">{p.name}</span>
                          </label>
                          <span className="flex shrink-0 items-center gap-2 text-xs">
                            {p.proposed_level !== null ? (
                              <StatusBadge variant="processing" size="sm" label={`${p.proposed_level} · ${levelName(p.proposed_level)}`} />
                            ) : (
                              <StatusBadge variant="warning" size="sm" label="Choose a level" />
                            )}
                            {why && <span className="max-w-[16rem] text-muted-foreground" data-testid={`adopt-why-${p.competency_id}`}>{why}</span>}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}

                {preview.already_required.length > 0 && (
                  <p className="text-xs text-muted-foreground" data-testid="adopt-already">
                    Left as they are ({preview.already_required.length}):{' '}
                    {preview.already_required
                      .map((a) => (a.differs && a.required_level !== null && a.framework_default !== null
                        ? `${a.name} (the role asks for ${a.required_level}, the framework for ${a.framework_default})`
                        : a.name))
                      .join(', ')}.
                  </p>
                )}
                {preview.archived_skipped > 0 && (
                  <p className="text-xs text-muted-foreground" data-testid="adopt-archived">
                    {preview.archived_skipped} archived {preview.archived_skipped === 1 ? 'competency is' : 'competencies are'} not offered.
                  </p>
                )}
              </>
            )}

            {step === 'confirm' && preview && (
              <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground" data-testid="adopt-confirm-text">
                {confirmSentence(toSend.length, preview.role.name, preview.people_in_role)}
              </p>
            )}
            {applyError && <p role="alert" className="text-sm text-destructive" data-testid="adopt-apply-error">{applyError}</p>}
          </div>
        )}

        <DialogFooter>
          {result ? (
            <>
              <Button variant="outline" onClick={onStartOver} data-testid="adopt-another">Use for another role</Button>
              <Button variant="outline" onClick={() => onOpenRoleRequirements(result.role.id)} data-testid="adopt-open-requirements">Open role requirements</Button>
              <Button onClick={() => onOpenChange(false)} data-testid="adopt-close">Close</Button>
            </>
          ) : step === 'confirm' ? (
            <>
              <Button variant="outline" disabled={applying} onClick={() => setStep('choose')} data-testid="adopt-back">Back</Button>
              <Button disabled={applying || toSend.length === 0} onClick={() => onApply(toSend)} data-testid="adopt-apply">
                {applying ? 'Adding…' : `Add ${toSend.length} ${toSend.length === 1 ? 'requirement' : 'requirements'}`}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="adopt-cancel">Cancel</Button>
              <Button disabled={loading || !preview || toSend.length === 0} onClick={() => setStep('confirm')} data-testid="adopt-review">
                {toSend.length === 0 ? 'Nothing to add' : `Review ${toSend.length} ${toSend.length === 1 ? 'addition' : 'additions'}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
