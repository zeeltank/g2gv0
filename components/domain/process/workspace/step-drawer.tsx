'use client'

import { useMemo } from 'react'

import { Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect, RecordDrawer, useConfirm } from '@/components/shared/scaffolds'
import { ADDABLE_TYPES, dueWords, isHumanStep, isReferenceType, stepTypeLabel } from '@/lib/process/labels'
import { changeStepType, removeStep, setAssignee, stepByKey, stepNumber, updateStep, type GraphModel } from '@/lib/process/steps'
import type { ScopeType, SlaUnit, StepType } from '@/lib/process/types'
import { ChoiceChips } from '../hub/choice-chips'
import { Notice } from '../notice'
import { useSource, type DocumentLists, type DocumentsSource, type PeopleSource } from '../people'
import { AssigneeEditor } from './assignee-editor'
import { NextStepsEditor } from './next-steps-editor'

const NO_DOCUMENTS: DocumentLists = { sops: [], policies: [], rules: [] }

const REFERENCE_KINDS = [
  { value: 'sop_reference' as const, label: 'A written guide' },
  { value: 'policy_reference' as const, label: 'A policy' },
  { value: 'rule_reference' as const, label: 'A rule' },
]

/**
 * One step, all of it: its title, what kind it is, the instructions, who does it, when it is due, whether it asks for a note, what it points at, and where it goes next.
 *
 * Every change is made to the working copy as it is typed, which is not the saved process until it is saved: the button is "Save step", and it is the page's own save (the whole
 * working copy, in one go, with the same check that nobody else saved first), then the drawer closes. When nothing has changed it only closes. A refusal is said in the drawer,
 * which stays open, because the page behind it is covered. Only the fields that make sense for the kind of step are drawn: a Wait has a length of time and no person, a
 * Reference has a document and no due date. A person who may not edit sees the same drawer with every field switched off, and a plain "Close".
 *
 * What is wrong with the step is not said here: the list above the steps says it once, with a link to this step, and the field it is about says what to choose.
 */
export function StepDrawer({
  open,
  onClose,
  model,
  stepKey,
  onChange,
  scope,
  departmentId,
  roles,
  people,
  documents,
  canEdit,
  dirty,
  saving,
  saveError,
  onSave,
}: {
  open: boolean
  onClose: () => void
  model: GraphModel
  stepKey: string | null
  onChange: (next: GraphModel) => void
  scope: ScopeType
  departmentId: number
  roles: ReadonlyArray<{ value: string; label: string }> | null
  people: PeopleSource
  documents: DocumentsSource
  canEdit: boolean
  /** The working copy holds changes that are not saved. */
  dirty: boolean
  /** The page's save is running. */
  saving: boolean
  /** The sentence for a save that was refused, or null. */
  saveError: string | null
  /** The page's own save: resolves true when it was saved. */
  onSave: () => Promise<boolean>
}) {
  const { confirm, confirmDialog } = useConfirm()
  const step = stepKey ? stepByKey(model, stepKey) : null
  const number = stepKey ? stepNumber(model, stepKey) : null

  const wantsDocuments = !!step && isReferenceType(step.step_type) && departmentId > 0
  const docs = useSource(wantsDocuments ? () => documents.list(departmentId) : null, NO_DOCUMENTS, 'The documents could not be loaded.', `docs-${departmentId}`)
  const documentOptions = useMemo(() => {
    const list = step?.step_type === 'policy_reference' ? docs.value.policies : step?.step_type === 'rule_reference' ? docs.value.rules : docs.value.sops

    return [{ value: '', label: 'No document chosen' }, ...list.map((item) => ({ value: String(item.id), label: item.title }))]
  }, [docs.value, step?.step_type])

  if (!step || number === null) return null

  const key = step.node_key
  const kindValue: StepType = isReferenceType(step.step_type) ? 'sop_reference' : step.step_type
  const waits = step.step_type === 'wait_delay'
  const human = isHumanStep(step.step_type)
  const evidence = (step.config as { evidence?: { kind?: string } }).evidence?.kind === 'note'
  const linkedValue = step.step_type === 'policy_reference' ? step.linked_policy_id : step.step_type === 'rule_reference' ? step.linked_rule_id : step.linked_sop_id

  const setDue = (raw: string, unit: SlaUnit | null) => {
    const value = raw === '' ? null : Math.max(1, Math.floor(Number(raw)))
    onChange(updateStep(model, key, { sla_value: Number.isFinite(value) ? value : null, sla_unit: value === null ? null : (unit ?? 'days') }))
  }

  const setNote = (wanted: boolean) => {
    const { evidence: _drop, ...rest } = step.config as Record<string, unknown>
    onChange(updateStep(model, key, { config: wanted ? { ...rest, evidence: { kind: 'note' } } : rest }))
  }

  const setReferenceKind = (type: StepType) => {
    onChange(updateStep(model, key, { step_type: type, linked_sop_id: null, linked_policy_id: null, linked_rule_id: null }))
  }

  const setLink = (raw: string) => {
    const id = raw === '' ? null : Number(raw)
    const field = step.step_type === 'policy_reference' ? 'linked_policy_id' : step.step_type === 'rule_reference' ? 'linked_rule_id' : 'linked_sop_id'
    onChange(updateStep(model, key, { [field]: id }))
  }

  const saveStep = async () => {
    if (!dirty || (await onSave())) onClose()
  }

  const remove = async () => {
    const yes = await confirm({
      title: `Remove step ${number}?`,
      description: `“${step.title.trim() || 'Untitled'}” is taken out of the process, and the steps around it are joined up. Nothing is lost until you save.`,
      confirmLabel: 'Remove step',
    })
    if (!yes) return
    onClose()
    onChange(removeStep(model, key))
  }

  return (
    <>
      <RecordDrawer
        open={open}
        onClose={onClose}
        title={`Step ${number}`}
        description={stepTypeLabel(step.step_type)}
        width="lg"
        busy={saving}
        footer={() => (
          <>
            {canEdit ? (
              <Button type="button" variant="outline" className="mr-auto" onClick={() => void remove()}>
                Remove this step
              </Button>
            ) : null}
            {canEdit ? (
              <Button type="button" onClick={() => void saveStep()} disabled={saving}>
                {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" /> : null}
                {saving ? 'Saving…' : 'Save step'}
              </Button>
            ) : (
              <Button type="button" onClick={onClose}>
                Close
              </Button>
            )}
          </>
        )}
      >
        <div className="space-y-5">
          {saveError ? <Notice tone="error">{saveError}</Notice> : null}

          <fieldset disabled={!canEdit} className="space-y-5">
            <legend className="sr-only">Details of step {number}</legend>

            <Field label="Title" required error={step.title.trim() === '' ? 'A step needs a title.' : undefined}>
              {(control) => <Input {...control} autoComplete="off" value={step.title} maxLength={191} onChange={(event) => onChange(updateStep(model, key, { title: event.target.value }))} />}
            </Field>

            <Field label="Kind of step">
              {(control) => (
                <NativeSelect
                  {...control}
                  value={kindValue}
                  onChange={(event) => onChange(changeStepType(model, key, event.target.value as StepType))}
                >
                  {ADDABLE_TYPES.map((item) => (
                    <option key={item.type} value={item.type}>
                      {item.label} · {item.hint}
                    </option>
                  ))}
                  {ADDABLE_TYPES.some((item) => item.type === kindValue) ? null : <option value={kindValue}>{stepTypeLabel(kindValue)}</option>}
                </NativeSelect>
              )}
            </Field>

            {!waits ? (
              <Field label="Instructions" hint="Plain text, shown to whoever does the step">
                {(control) => <Textarea {...control} rows={4} value={step.description} maxLength={4000} onChange={(event) => onChange(updateStep(model, key, { description: event.target.value }))} />}
              </Field>
            ) : null}

            {human || step.step_type === 'notification' ? (
              <AssigneeEditor
                step={step}
                scope={scope}
                roles={roles}
                people={people}
                label={step.step_type === 'notification' ? 'Who is told' : 'Who does this step'}
                told={step.step_type === 'notification'}
                disabled={!canEdit}
                onChange={(next) => onChange(setAssignee(model, key, { type: next.type, value: next.value, label: next.label }))}
              />
            ) : null}

            {human || waits ? (
              <Field label={waits ? 'Wait for' : 'Due after the step starts'} hint={dueWords(step) || undefined}>
                {(control) => (
                  <div className="flex gap-2">
                    <Input {...control} type="number" inputMode="numeric" min={1} max={9999} className="w-28" value={step.sla_value ?? ''} onChange={(event) => setDue(event.target.value, step.sla_unit)} />
                    <NativeSelect aria-label="Unit of time" className="w-28" value={step.sla_unit ?? 'days'} onChange={(event) => setDue(step.sla_value === null ? '' : String(step.sla_value), event.target.value as SlaUnit)}>
                      <option value="hours">hours</option>
                      <option value="days">days</option>
                    </NativeSelect>
                  </div>
                )}
              </Field>
            ) : null}

            {human && step.step_type !== 'decision' ? (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox checked={evidence} onCheckedChange={setNote} />
                Ask for a short note when it is done
              </label>
            ) : null}

            {isReferenceType(step.step_type) ? (
              <div className="grid gap-3">
                <ChoiceChips legend="Points to" name="reference-kind" options={REFERENCE_KINDS} value={step.step_type as 'sop_reference' | 'policy_reference' | 'rule_reference'} onChange={setReferenceKind} />
                {departmentId > 0 ? (
                  <div className="grid gap-1.5">
                    <SearchableSelect aria-label="Document" placeholder={docs.loading ? 'Loading documents…' : 'Choose a document'} searchPlaceholder="Search documents" emptyMessage="No document has that title" disabled={!canEdit || docs.loading} options={documentOptions} value={linkedValue ? String(linkedValue) : ''} onChange={setLink} />
                    {docs.error ? <p role="alert" className="text-xs text-foreground">{docs.error}</p> : null}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Documents are chosen from a department. This process does not belong to one, so the step says what to read in its title and instructions.</p>
                )}
              </div>
            ) : null}

            <NextStepsEditor model={model} stepKey={key} onChange={onChange} disabled={!canEdit} />
          </fieldset>
        </div>
      </RecordDrawer>
      {confirmDialog}
    </>
  )
}
