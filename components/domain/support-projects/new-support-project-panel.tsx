'use client'

/**
 * "New Support Project": the side panel (the approved mock-up, screen 2). A panel and not a modal: the list stays in view behind it, and the person can see which customer they are about to
 * give a project to.
 *
 * It asks for what a Support Project needs and nothing more: a name, the customer organisation and a manager (all marked), then the optional things: the main project it belongs to (with a quiet
 * note when that project's dates are over: a Support Project may run past it), the department (not drawn at all in a company that has none), the team, and the dates. "Add everyone from <department>"
 * fills the team from the people the server says belong to it, never from a department's name.
 *
 * Built on the product's scaffolds: `RecordDrawer` (closing with unsaved changes asks first; a save in flight cannot be closed), `FormLayout`, `Field` (the label, the hint and the error are tied to the
 * control), `splitFieldErrors` (the server's sentence goes under its own field; one that fits no field is shown on top). Create is never disabled by what is missing: it says what is missing, beside
 * the field, and puts the cursor there.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Info, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { splitFieldErrors } from '@/components/shared/scaffolds/form-errors'
import { FormErrorSummary, FormLayout } from '@/components/shared/scaffolds/form-layout'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { todayDay } from '@/lib/gantt/dates'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core/api-client'
import { supportProjectsService } from '@/services/support-projects'
import type { SupportProjectDetail, SupportProjectOptions } from '@/types/support-projects'
import { CustomerPicker, type CustomerSearch } from './customer-picker'
import { departmentsWord, everyoneFrom, initialForm, isDirty, parentNote, problems, toPayload, type FormState } from './form-model'
import { CONTROL_TOUCH, LINK } from './look'
import { Person } from './marks'
import { explain } from './words'

const FORM_ID = 'new-support-project'

/** The names the server's field errors use, mapped to the fields on this form. */
const SERVER_FIELDS = ['name', 'crm_organization_id', 'manager_id', 'parent_project_id', 'department_ids', 'department_id', 'member_ids', 'start_date', 'due_date'] as const
const FIELD_OF: Readonly<Record<string, string>> = {
  name: 'name', crm_organization_id: 'organisation', manager_id: 'manager', parent_project_id: 'main', department_ids: 'departments', department_id: 'departments',
  member_ids: 'team', start_date: 'dates', due_date: 'dates',
}

type Phase = 'loading' | 'ready' | 'error'
type Errors = Record<string, string[]>

const nameOf = (list: ReadonlyArray<{ id: string | number; name: string | null }>, id: string): string => list.find((item) => String(item.id) === id)?.name ?? ''

export function NewSupportProjectPanel({ open, onClose, onCreated, defaultParentId }: {
  open: boolean
  onClose: () => void
  onCreated: (project: SupportProjectDetail) => void
  /** Started from a main project's page: that project is already chosen. */
  defaultParentId?: string
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [options, setOptions] = useState<SupportProjectOptions | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<FormState>(() => initialForm({ parentId: defaultParentId }))
  const [errors, setErrors] = useState<Errors>({})
  const [summary, setSummary] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [wasOpen, setWasOpen] = useState(false)
  const [shake, setShake] = useState(0)
  const body = useRef<HTMLDivElement>(null)

  // A fresh form every time the panel opens (render-phase, so the first paint is already the right one): what was typed into the last one must not come back.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(initialForm({ parentId: defaultParentId }))
      setErrors({})
      setSummary([])
      setSaving(false)
      setOptions(null)
      setPhase('loading')
    }
  }

  useEffect(() => {
    if (!open) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setLoadError('Your sign-in has run out. Sign in again to create a Support Project.'); setPhase('error'); return }
      supportProjectsService.getOptions(context)
        .then((response) => {
          if (!active) return
          setOptions(response.data)
          setPhase('ready')
          // The person who is creating it is the likely manager: offered, not forced.
          const me = response.data.users.some((user) => String(user.id) === context.userId) ? context.userId : ''
          if (me !== '') setForm((current) => (current.managerId === '' ? { ...current, managerId: me } : current))
        })
        .catch((reason: unknown) => { if (active) { setLoadError(explain(reason, 'The choices for this form could not be loaded.')); setPhase('error') } })
    })
    return () => { active = false }
  }, [open, context, attempt])

  const initial = useMemo(() => initialForm({
    parentId: defaultParentId,
    managerId: options?.users.some((user) => String(user.id) === context.userId) ? context.userId : '',
  }), [defaultParentId, options, context.userId])

  // After a failed save the cursor goes to the first field that is marked wrong, as the form guidelines ask.
  useEffect(() => {
    if (shake === 0) return
    const first = body.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    first?.focus()
  }, [shake])

  const searchCustomers = useCallback(async (text: string): Promise<CustomerSearch> => {
    const response = await supportProjectsService.getOptions(context, { search: text })
    return { customers: response.data.customers.map((customer) => ({ id: String(customer.id), name: customer.name })), capped: response.data.customers_capped === true }
  }, [context])

  const set = <K extends keyof FormState>(key: K, value: FormState[K], clears: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => (current[clears] ? { ...current, [clears]: [] } : current))
  }

  const users = options?.users ?? []
  const departments = options?.departments ?? []
  const main = options?.main_projects.find((project) => String(project.id) === form.parentId) ?? null
  const note = parentNote(main, form.start, form.due, todayDay())
  const everyone = everyoneFrom(form.departmentIds, users, form.memberIds)
  const dirty = isDirty(form, initial)

  const submit = async () => {
    if (saving || phase !== 'ready') return
    const local = problems(form)
    if (Object.keys(local).length > 0) {
      setErrors({ name: local.name ? [local.name] : [], organisation: local.organisation ? [local.organisation] : [], manager: local.manager ? [local.manager] : [], dates: local.dates ? [local.dates] : [] })
      setSummary([])
      setShake((value) => value + 1)
      return
    }
    setSaving(true)
    setErrors({})
    setSummary([])
    try {
      const response = await supportProjectsService.create(context, toPayload(form))
      onCreated(response.data)
    } catch (reason) {
      const fields = reason instanceof ApiError ? splitFieldErrors(reason.errors, SERVER_FIELDS) : { byField: {}, unplaced: [] as string[] }
      const next: Errors = {}
      for (const [key, messages] of Object.entries(fields.byField)) next[FIELD_OF[key] ?? key] = [...(next[FIELD_OF[key] ?? key] ?? []), ...messages]
      setErrors(next)
      // A refusal that fits no field (a right the person lacks, a rule of the project) is said on top, in the server's own words.
      const placed = Object.keys(next).length > 0
      setSummary(fields.unplaced.length > 0 ? fields.unplaced : placed ? [] : [explain(reason, 'The Support Project could not be created. Check the form and try again.')])
      setShake((value) => value + 1)
    } finally {
      setSaving(false)
    }
  }

  return (
    <RecordDrawer
      open={open}
      onClose={onClose}
      title="New Support Project"
      dirty={dirty}
      busy={saving}
      width="lg"
      footer={(requestClose) => (
        <>
          <Button type="button" variant="outline" className={CONTROL_TOUCH} onClick={requestClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form={FORM_ID} className={CONTROL_TOUCH} disabled={saving || phase !== 'ready'}>{saving ? 'Creating…' : 'Create Support Project'}</Button>
        </>
      )}
    >
      <div ref={body}>
        {phase === 'loading' && <FormSkeleton />}

        {phase === 'error' && (
          <div role="alert" className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
            <p className="text-foreground">{loadError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => { setPhase('loading'); setAttempt((value) => value + 1) }}>Retry</Button>
          </div>
        )}

        {phase === 'ready' && options && (
          <FormLayout id={FORM_ID} onSubmit={() => void submit()}>
            <FormErrorSummary messages={summary} />

            <Field label="Name" required error={errors.name}>
              {(control) => <Input {...control} name="name" autoComplete="off" value={form.name} onChange={(event) => set('name', event.target.value, 'name')} />}
            </Field>

            <Field label="Organisation" required error={errors.organisation}>
              {(control) => (
                <CustomerPicker
                  id={control.id}
                  value={form.organisationId}
                  valueName={form.organisationName}
                  invalid={control['aria-invalid'] === true}
                  describedBy={control['aria-describedby']}
                  initial={options.customers.map((item) => ({ id: String(item.id), name: item.name }))}
                  initialCapped={options.customers_capped === true}
                  search={searchCustomers}
                  onChange={(id, name) => { setForm((current) => ({ ...current, organisationId: id, organisationName: name })); setErrors((current) => ({ ...current, organisation: [] })) }}
                />
              )}
            </Field>

            <Field
              label="Main project"
              error={errors.main}
              hint={note ? <span className="flex items-start gap-1.5"><Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span>{note}</span></span> : undefined}
            >
              {(control) => (
                <NativeSelect {...control} name="parent_project_id" className={CONTROL_TOUCH} value={form.parentId} onChange={(event) => set('parentId', event.target.value, 'main')}>
                  <option value="">No main project</option>
                  {options.main_projects.map((project) => <option key={project.id} value={String(project.id)}>{project.name}</option>)}
                </NativeSelect>
              )}
            </Field>

            <Field label="Manager" required error={errors.manager}>
              {(control) => (
                <Select
                  id={control.id}
                  aria-label="Manager"
                  value={form.managerId}
                  placeholder="Choose a person"
                  options={users.map((user) => ({ value: String(user.id), label: user.name }))}
                  onChange={(id) => set('managerId', id, 'manager')}
                />
              )}
            </Field>

            {departments.length > 0 && (
              <Group label="Department" error={errors.departments} hint="Leave it empty if you do not work in departments.">
                <div className="flex flex-wrap items-center gap-2">
                  {form.departmentIds.map((id) => (
                    <Chip key={id} label={nameOf(departments, id) || 'This department'} onRemove={() => set('departmentIds', form.departmentIds.filter((existing) => existing !== id), 'departments')} />
                  ))}
                  <AddPicker
                    label="Add department"
                    options={departments.filter((department) => !form.departmentIds.includes(String(department.id))).map((department) => ({ value: String(department.id), label: department.name }))}
                    onPick={(id) => set('departmentIds', [...form.departmentIds, id], 'departments')}
                  />
                </div>
              </Group>
            )}

            <Group label="Team" error={errors.team}>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {form.memberIds.map((id) => (
                    <Chip key={id} person label={nameOf(users, id) || 'This person'} onRemove={() => set('memberIds', form.memberIds.filter((existing) => existing !== id), 'team')} />
                  ))}
                  <AddPicker
                    label="Add people"
                    options={users.filter((user) => !form.memberIds.includes(String(user.id))).map((user) => ({ value: String(user.id), label: user.name }))}
                    onPick={(id) => set('memberIds', [...form.memberIds, id], 'team')}
                  />
                </div>
                {everyone.length > 0 && (
                  <button type="button" className={`${LINK} text-xs`} onClick={() => set('memberIds', [...form.memberIds, ...everyone], 'team')}>
                    Add everyone from {departmentsWord(form.departmentIds, departments)} ({everyone.length})
                  </button>
                )}
              </div>
            </Group>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
              <Field label="Start date" error={errors.dates}>
                {(control) => <Input {...control} type="date" name="start_date" autoComplete="off" className={CONTROL_TOUCH} value={form.start} max={form.due || undefined} onChange={(event) => set('start', event.target.value, 'dates')} />}
              </Field>
              <ArrowRight className="mt-9 hidden size-4 text-muted-foreground sm:block" strokeWidth={1.5} aria-hidden="true" />
              <Field label="End date">
                {(control) => <Input {...control} type="date" name="due_date" autoComplete="off" className={CONTROL_TOUCH} value={form.due} min={form.start || undefined} onChange={(event) => set('due', event.target.value, 'dates')} />}
              </Field>
            </div>
          </FormLayout>
        )}
      </div>
    </RecordDrawer>
  )
}

/**
 * A field that is several controls (chips and an "Add" box), so it has no single control for a label to point at: a labelled group instead. The label names the group for a screen reader, and the
 * hint and the error are read with it.
 */
function Group({ label, hint, error, children }: { label: string; hint?: string; error?: string | readonly string[]; children: ReactNode }) {
  const id = useId()
  const messages = ([] as string[]).concat(error ?? []).filter(Boolean)
  const describedBy = [hint ? `${id}-hint` : null, messages.length > 0 ? `${id}-error` : null].filter(Boolean).join(' ') || undefined
  return (
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={describedBy} className="flex min-w-0 flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
      {messages.length > 0 && <p id={`${id}-error`} className="text-xs text-destructive">{messages.join(' ')}</p>}
    </div>
  )
}

/** A chosen department or person: a small chip with its remove button (24 px, named after what it removes). */
function Chip({ label, onRemove, person = false }: { label: string; onRemove: () => void; person?: boolean }) {
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-muted pl-2 pr-1 text-xs text-foreground">
      {person ? <Person name={label} muted /> : label}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="inline-grid size-6 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <X className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </span>
  )
}

/** "+ Add ...": the product's own searchable select, closed to its label, that hands back the one thing chosen and goes back to its label. */
function AddPicker({ label, options, onPick }: { label: string; options: Array<{ value: string; label: string }>; onPick: (id: string) => void }) {
  if (options.length === 0) return null
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Plus className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <Select value="" aria-label={label} placeholder={label} size="sm" options={options} onChange={(id) => { if (id) onPick(id) }} className="min-w-40" />
    </span>
  )
}

function FormSkeleton() {
  return (
    <div role="status" aria-label="Loading the form" className="space-y-5">
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
    </div>
  )
}
