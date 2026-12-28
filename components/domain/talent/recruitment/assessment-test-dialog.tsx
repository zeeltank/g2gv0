'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { roleRequirementsHref } from '@/lib/competency/career-readiness'
import { recruitmentService } from '@/services/talent/recruitment'
import { roleGuidance } from '@/components/domain/talent/recruitment/assessment-format'
import { AssessmentRolePicker } from '@/components/domain/talent/recruitment/assessment-role-picker'
import { AssessmentRoleRequirements } from '@/components/domain/talent/recruitment/assessment-role-requirements'
import type { AssessmentBlueprintPayload, AssessmentJobRoleApi, AssessmentKind } from '@/types/recruitment'

/**
 * TEST DETAILS: one test of a job role's plan (Recruitment > Candidate assessments > Exam templates > a role > Add a test / Edit).
 *
 * It replaces the one-template-per-role dialog on a server that has round-wise tests (the screen asks the server, and an older server keeps the old dialog). A test has a TYPE (Simple: HR writes
 * the paper; Competency: the paper is written once from the role's competencies), its pass mark in PERCENT, its weight, how many days the candidate's link works, and ONE plain sentence about moving
 * on: "A clear pass starts the next test. Anything else waits for you. Nobody is rejected automatically." The paper itself is written in the paper editor, which opens after a simple test is saved.
 */

export const MOVE_ON_SENTENCE = 'A clear pass starts the next test. Anything else waits for you. Nobody is rejected automatically.'

export interface AssessmentTestDialogProps {
  draft: AssessmentBlueprintPayload | null
  testTypes: Record<string, string>
  /** The number of the test being made or edited, and how many the role will have, for the heading ("Test 2 of 3"). */
  position?: { number: number; total: number } | null
  saving: boolean
  error: string | null
  onChange: (draft: AssessmentBlueprintPayload) => void
  onClose: () => void
  onSave: () => void
  onCloseAutoFocus?: (event: Event) => void
  resolveAccessLink: (accessLink: string) => string
}

const KINDS: Array<{ value: AssessmentKind; label: string; hint: string }> = [
  { value: 'simple', label: 'Simple', hint: 'You write the questions: an aptitude or knowledge paper, multiple choice.' },
  { value: 'competency', label: 'Competency', hint: 'The paper is written once from the role\'s competencies.' },
]

export function AssessmentTestDialog({ draft, testTypes, position, saving, error, onChange, onClose, onSave, onCloseAutoFocus, resolveAccessLink }: AssessmentTestDialogProps) {
  const [roles, setRoles] = useState<AssessmentJobRoleApi[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [rolesError, setRolesError] = useState<string | null>(null)
  const [rolesAttempt, setRolesAttempt] = useState(0)
  /* While the role list is open, Escape closes the list and not the whole dialog. */
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    if (!draft) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setRolesLoading(true)
      setRolesError(null)
      recruitmentService
        .getAssessmentJobRoles()
        .then((response) => {
          if (active) setRoles(response.data ?? [])
        })
        .catch((cause: unknown) => {
          if (!active) return
          setRoles([])
          setRolesError(cause instanceof Error ? cause.message : 'The job roles could not be loaded.')
        })
        .finally(() => {
          if (active) setRolesLoading(false)
        })
    })
    return () => {
      active = false
    }
    // Loaded when the dialog opens (and again on Try again), not on every keystroke in it.
  }, [draft !== null, rolesAttempt]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) return null

  const selectedRole = roles.find((role) => role.id === draft.jobrole_id) ?? null
  const guidance = roleGuidance(selectedRole)
  const set = (patch: Partial<AssessmentBlueprintPayload>) => onChange({ ...draft, ...patch })
  const kind: AssessmentKind = draft.kind ?? 'competency'

  const toggleType = (type: string) => {
    const next = draft.test_types.includes(type) ? draft.test_types.filter((value) => value !== type) : [...draft.test_types, type]
    set({ test_types: next })
  }

  const percent = draft.pass_percent ?? Number.NaN
  const percentBad = !Number.isFinite(percent) || percent < 1 || percent > 100
  const noTypes = kind === 'competency' && draft.test_types.length === 0
  const noRole = !draft.jobrole_id
  const totalBad = !Number.isInteger(draft.total_marks) || draft.total_marks < 1
  const invalid = percentBad || noTypes || noRole || totalBad
  // the smallest whole number of marks that is at least the percent: what the server writes beside it for the old screen
  const marksToPass = Number.isFinite(percent) && !totalBad ? Math.min(draft.total_marks, Math.ceil(Number(((percent * draft.total_marks) / 100).toFixed(6)))) : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus} onEscapeKeyDown={(event) => { if (pickerOpen) event.preventDefault() }}>
        <DialogHeader>
          <DialogTitle>{draft.id ? 'Test details' : 'Add a test'}{position ? ` · Test ${position.number} of ${position.total}` : ''}</DialogTitle>
          <DialogDescription>
            A job role can have several tests, one after another. Every candidate of a test sits the same paper, with the questions in an order of their own, and is held to the pass mark below.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">Job role</span>
            <AssessmentRolePicker
              roles={roles}
              value={draft.jobrole_id ? String(draft.jobrole_id) : ''}
              onChange={(value) => set({ jobrole_id: Number(value) })}
              onOpenChange={setPickerOpen}
              disabled={rolesLoading || Boolean(draft.id) || Boolean(position && draft.jobrole_id)}
              placeholder={rolesLoading ? 'Loading roles…' : 'Search your job roles'}
            />
            <span className="text-xs text-muted-foreground">
              {draft.id ? 'The role cannot be changed on an existing test. Add a new test for the other role instead.' : 'Your organisation\'s own job roles. A role can have more than one test.'}
            </span>

            {rolesError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
                <span>The job roles could not be loaded. {rolesError}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setRolesAttempt((value) => value + 1)}>Try again</Button>
              </div>
            )}

            {guidance && kind === 'competency' && (
              <p className={cn('flex items-start gap-2 rounded-md px-3 py-2 text-xs', guidance.tone === 'warning' ? 'border border-warning/40 bg-warning/10 text-foreground' : 'bg-muted/40 text-muted-foreground')}>
                {guidance.tone === 'warning' && <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning-foreground" aria-hidden="true" />}
                {guidance.text}
              </p>
            )}

            {selectedRole && kind === 'competency' && (
              <AssessmentRoleRequirements roleId={selectedRole.id} requirementsHref={roleRequirementsHref({ id: selectedRole.id, name: selectedRole.jobrole }, resolveAccessLink)} />
            )}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground">Name (optional)</span>
            <Input className="h-9 text-sm" placeholder="e.g. Numerical reasoning" value={draft.title ?? ''} onChange={(event) => set({ title: event.target.value })} />
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-medium text-foreground">Type of test</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {KINDS.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer flex-col gap-0.5 rounded-md border px-3 py-2 text-sm transition-colors',
                    kind === option.value ? 'border-primary bg-primary/5 text-foreground' : 'border-border/60 text-muted-foreground hover:border-primary/40',
                    draft.id && draft.kind && draft.kind !== option.value && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    <input type="radio" name="test-kind" className="size-4" checked={kind === option.value} onChange={() => set({ kind: option.value })} />
                    {option.label}
                  </span>
                  <span className="text-xs text-muted-foreground">{option.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {kind === 'competency' && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-foreground">What the paper asks</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(testTypes).map(([value, label]) => (
                  <label
                    key={value}
                    className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors', draft.test_types.includes(value) ? 'border-primary bg-primary/5 text-foreground' : 'border-border/60 text-muted-foreground hover:border-primary/40')}
                  >
                    <Checkbox checked={draft.test_types.includes(value)} onCheckedChange={() => toggleType(value)} />
                    {label}
                  </label>
                ))}
              </div>
              {noTypes && <span className="text-xs text-destructive">Pick at least one kind of question.</span>}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {kind === 'competency' && (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground">Questions</span>
                <Input type="number" min={1} max={50} className="h-9 text-sm" value={draft.question_count} onChange={(event) => set({ question_count: Number(event.target.value) })} />
              </label>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Total marks</span>
              <Input type="number" min={1} max={1000} className={cn('h-9 text-sm', totalBad && 'border-destructive')} value={draft.total_marks} onChange={(event) => set({ total_marks: Number(event.target.value) })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Pass mark (%)</span>
              <Input type="number" min={1} max={100} step="0.5" className={cn('h-9 text-sm', percentBad && 'border-destructive')} value={Number.isFinite(percent) ? percent : ''} onChange={(event) => set({ pass_percent: event.target.value === '' ? undefined : Number(event.target.value) })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Weight</span>
              <Input type="number" min={0} max={100} step="0.5" className="h-9 text-sm" value={draft.weight ?? 1} onChange={(event) => set({ weight: Number(event.target.value) })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Link works for (days)</span>
              <Input type="number" min={1} max={90} className="h-9 text-sm" value={draft.valid_days ?? 7} onChange={(event) => set({ valid_days: Number(event.target.value) })} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Time limit (min)</span>
              <Input type="number" min={5} max={480} className="h-9 text-sm" placeholder="Open" value={draft.time_limit_minutes ?? ''} onChange={(event) => set({ time_limit_minutes: event.target.value ? Number(event.target.value) : null })} />
            </label>
          </div>

          {percentBad && <p className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">The pass mark is a percent from 1 to 100.</p>}

          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground" aria-live="polite">
            {marksToPass !== null
              ? <>A candidate needs <b className="tabular-nums text-foreground">{percent}%</b> ({marksToPass} of {draft.total_marks} marks). The pass mark is fixed on each candidate&rsquo;s test when it is sent: changing it later only affects the candidates you send it to after.</>
              : 'Set the pass mark and the total marks.'}
          </p>

          <label className="flex flex-col gap-1 text-xs text-foreground">
            <span className="flex items-center gap-2">
              <Checkbox checked={draft.auto_advance !== false} onCheckedChange={(checked) => set({ auto_advance: checked === true })} />
              <span className="font-medium">Move on automatically</span>
            </span>
            <span className="pl-6 text-muted-foreground">{MOVE_ON_SENTENCE}</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <Checkbox checked={draft.is_active !== false} onCheckedChange={(checked) => set({ is_active: checked === true })} />
            Active: candidates can be sent this test
          </label>

          {kind === 'simple' && (
            <p className="rounded-md border border-border/60 px-3 py-2 text-xs text-muted-foreground">
              {draft.id ? 'Open Paper on the test\'s card to write or change its questions.' : 'After you save, the paper opens so you can write the questions, or paste them in.'}
            </p>
          )}

          {error && <p className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">{error}</p>}

          <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" disabled={saving || invalid} onClick={onSave}>{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Add test'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
