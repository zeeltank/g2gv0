'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Briefcase, Building, Calendar as CalendarIcon, CheckCircle2, DollarSign, FileText, ShieldCheck, Target, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { taskService } from '@/services/task'
import { isMissingRoute, projectLinksService } from '@/services/task/project-links'
import { toDateOnly } from '@/lib/date-only'
import type { SupportProjectOptions } from '@/types/project-links'
import type { ProjectOptions, ProjectPayload, ProjectRecord, ProjectStatus } from '@/types/task-management'
import type { CustomerSearch } from './customer-picker'
import { ImplementationFields, type OptionsPhase } from './implementation-fields'
import { MemberPicker } from './member-picker'
import { PriorityBadge } from './priority-badge'
import { basicsProblem, datesProblem, implementationFields, implementationFor, isPrimaryDepartment, NO_IMPLEMENTATION, submitProblem, type ImplementationState } from './project-form-model'
import { explain } from './project-words'

interface Props {
  isOpen: boolean
  onClose: () => void
  options: ProjectOptions
  project?: ProjectRecord | null
  onSaved: (message: string) => void
  /** Started from a main project's page: the new project is a customer implementation, already part of that project. */
  startAsImplementationOf?: { id: string; name: string } | null
}
type WizardStep = 1 | 2 | 3 | 4

const EMPTY: ProjectPayload = {
  name: '', category: '', description: '', department_id: '', department_ids: [], sponsor_id: '', manager_id: '',
  team_size: '1-5', member_ids: [], priority: 'Medium', status: 'PLANNING',
  start_date: '', due_date: '', budget_estimate: '', client_name: '', regulatory_flags: [],
}
const complianceFlags = [
  { id: 'HIPAA', label: 'HIPAA (Healthcare)' }, { id: 'SOC2', label: 'SOC2 / ISO27001 (IT)' },
  { id: 'SEC', label: 'SEC / FINRA (Finance)' }, { id: 'GDPR', label: 'GDPR / CCPA (Data)' },
  { id: 'OSHA', label: 'OSHA (Real Estate/Const.)' }, { id: 'INTERNAL', label: 'Internal Only (No external risk)' },
]

export function CreateProjectModal({ isOpen, onClose, options, project, onSaved, startAsImplementationOf }: Props) {
  const [step, setStep] = useState<WizardStep>(1)
  const [form, setForm] = useState<ProjectPayload>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // The "Customer implementation" switch and its two pickers. The choices are asked of the server the first time the switch is on, not with the form.
  const [implementation, setImplementation] = useState<ImplementationState>(NO_IMPLEMENTATION)
  const [implOptions, setImplOptions] = useState<SupportProjectOptions | null>(null)
  const [implPhase, setImplPhase] = useState<OptionsPhase>('idle')
  const [implError, setImplError] = useState('')
  const [implAttempt, setImplAttempt] = useState(0)

  // Seeded during render, keyed on open + which project is being edited:
  // re-opening (or switching projects) re-seeds, while the user's in-progress
  // edits are never overwritten by a re-render.
  const seedKey = isOpen ? (project?.id ?? 'new') : null
  const [lastSeedKey, setLastSeedKey] = useState<string | null>(null)

  if (seedKey !== lastSeedKey) {
    setLastSeedKey(seedKey)
    if (seedKey !== null) seedForm()
  }

  function seedForm() {
    setStep(1); setError('')
    setImplementation(implementationFor(project, { parentId: startAsImplementationOf?.id, parentName: startAsImplementationOf?.name }))
    setImplOptions(null); setImplPhase('idle'); setImplError('')
    setForm(project ? {
      name: project.name, category: project.category ?? '', description: project.description,
      department_id: project.department_id ?? '',
      // Seed the extras from the resolved list, excluding the primary so it is
      // not offered twice.
      department_ids: (project.departments ?? []).filter((d) => !isPrimaryDepartment(d)).map((d) => String(d.id)),
      sponsor_id: project.sponsor_id ?? '',
      manager_id: project.manager_id ?? '', team_size: project.team_size ?? '1-5',
      member_ids: project.members?.map((member) => String(member.id)) ?? [], priority: project.priority,
      status: project.status, start_date: project.start_date ?? '', due_date: project.due_date ?? '',
      budget_estimate: project.budget_estimate ?? '', client_name: project.client_name ?? '',
      regulatory_flags: project.regulatory_flags,
    } : { ...EMPTY, member_ids: [], regulatory_flags: [] })
  }

  const set = <K extends keyof ProjectPayload>(key: K, value: ProjectPayload[K]) => setForm((current) => ({ ...current, [key]: value }))
  const close = () => { setStep(1); setError(''); onClose() }
  // The customer implementation's choices, asked of the server once the switch is on (and again after "Try again"). A server without the route answers 404: the section says so and the switch goes off.
  const wantsChoices = isOpen && implementation.on
  useEffect(() => {
    if (!wantsChoices) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const context = getLaravelContext()
      if (!isLaravelContextReady(context)) { setImplError('Your sign-in has run out. Sign in again to choose a customer.'); setImplPhase('error'); return }
      setImplPhase((current) => (current === 'ready' ? current : 'loading'))
      projectLinksService.getImplementationOptions(context)
        .then((response) => { if (active) { setImplOptions(response.data); setImplPhase('ready') } })
        .catch((reason: unknown) => {
          if (!active) return
          if (isMissingRoute(reason)) { setImplPhase('unavailable'); setImplementation(NO_IMPLEMENTATION); return }
          setImplError(explain(reason, 'The customers could not be loaded.')); setImplPhase('error')
        })
    })
    return () => { active = false }
  }, [wantsChoices, implAttempt])
  const searchCustomers = useCallback(async (text: string): Promise<CustomerSearch> => {
    const response = await projectLinksService.getImplementationOptions(getLaravelContext(), { search: text })
    return { customers: response.data.customers.map((customer) => ({ id: String(customer.id), name: customer.name })), capped: response.data.customers_capped === true }
  }, [])

  const next = () => {
    if (step === 1) { const problem = basicsProblem(form, implementation); if (problem) { setError(problem); return } }
    if (step === 2 && !form.manager_id) { setError('Select a project manager before continuing.'); return }
    if (step === 3) { const problem = datesProblem(form, implementation); if (problem) { setError(problem); return } }
    setError(''); if (step < 4) setStep((step + 1) as WizardStep)
  }
  async function submit() {
    const problem = submitProblem(form, implementation)
    if (problem) { setError(problem); return }
    // An ordinary project sends no customer or main-project key, so saving it cannot clear what it already has; a customer implementation says what it is (on create) and names them.
    const body: ProjectPayload = { ...form, ...implementationFields(implementation, !!project) }
    setSaving(true); setError('')
    try {
      const response = project
        ? await taskService.updateProjectRecord(getLaravelContext(), project.id, body)
        : await taskService.createProjectRecord(getLaravelContext(), body)
      onSaved(response.message); close()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save project.') }
    finally { setSaving(false) }
  }

  return <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
    <DialogContent className="flex h-[min(90vh,760px)] max-h-[90vh] flex-col overflow-hidden rounded-2xl border-primary/20 bg-card/95 p-0 shadow-2xl backdrop-blur-3xl sm:max-w-[700px]">
      <div className="shrink-0 border-b border-primary/10 bg-gradient-to-r from-primary/10 via-background to-background p-5 sm:p-6">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-2xl font-bold"><Briefcase className="size-6 text-primary" />{project ? 'Edit Project' : 'Initiate New Project'}</DialogTitle><DialogDescription>Define cross-functional parameters, governance, and scope for your initiative.</DialogDescription></DialogHeader>
        <div className="mt-6 flex items-center gap-2">{[
          { num: 1, label: 'Basics', icon: FileText }, { num: 2, label: 'Governance', icon: Users },
          { num: 3, label: 'Timeline & Scope', icon: Target }, { num: 4, label: 'Compliance', icon: ShieldCheck },
        ].map((item) => <div key={item.num} className="contents"><button type="button" onClick={() => item.num < step && setStep(item.num as WizardStep)} className={cn('flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold transition', step === item.num ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20' : step > item.num ? 'bg-primary/20 text-primary' : 'text-muted-foreground')}><item.icon className="size-4" /><span className="hidden md:inline">{item.label}</span></button>{item.num < 4 && <div className={cn('h-0.5 flex-1 rounded-full', step > item.num ? 'bg-primary/40' : 'bg-primary/10')} />}</div>)}</div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
        {error && <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
        <div className="min-h-[310px] animate-in fade-in slide-in-from-right-4">
          {step === 1 && <div className="space-y-5">
            <Field label="Project Name *"><Input autoFocus value={form.name} onChange={(value) => set('name', value)} placeholder="e.g., Q3 Enterprise Deployment" /></Field>
            <Field label="Domain / Category"><Select value={form.category ?? ''} onChange={(value) => set('category', value)} options={options.categories.map((value) => ({ value, label: categoryLabel(value) }))} placeholder="Select category" className="h-11 rounded-xl" /></Field>
            <Field label={implementation.on ? 'Executive Summary' : 'Executive Summary *'}><textarea value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="Briefly describe the business case and core objectives..." className="h-24 w-full resize-none rounded-xl border border-input bg-background/50 p-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" /></Field>
            {/* A new project can be made a customer implementation here; a customer implementation being edited shows its two fields; an ordinary project being edited shows nothing, because its kind never changes. */}
            {(!project || implementation.on) && <ImplementationFields
              state={implementation} onChange={setImplementation} canSwitch={!project}
              phase={implPhase} options={implOptions} error={implError}
              onRetry={() => { setImplPhase('loading'); setImplAttempt((value) => value + 1) }}
              search={searchCustomers} start={form.start_date} due={form.due_date}
              selfId={project ? String(project.id) : undefined}
            />}
          </div>}

          {step === 2 && <div className="space-y-5">
            {/* PRIMARY + OTHERS. `department_id` stays the primary — it is what
                the project list, the Home dashboard and every existing report
                read — and `department_ids` carries the full set into the new
                join table. Chips follow the team-members pattern below rather
                than inventing a second multi-select idiom. */}
            <Field label={<><Building className="size-4" />Primary Department</>}><Select value={form.department_id ?? ''} onChange={(value) => set('department_id', value)} options={uniqueDepartments(options.departments, form.department_id ?? '').map((item) => ({ value: String(item.id), label: item.name }))} placeholder="Select department" className="h-11 rounded-xl" /></Field>
            <Field label="Other Departments Involved">
              <Select
                value=""
                onChange={(value) => {
                  if (!value) return
                  // The primary is already counted; adding it again would make
                  // one department appear twice in the chip list.
                  if (value === form.department_id) return
                  if ((form.department_ids ?? []).includes(value)) return
                  set('department_ids', [...(form.department_ids ?? []), value])
                }}
                options={[{ value: '', label: 'Add a department...' }, ...uniqueDepartments(options.departments, '')
                  .filter((item) => String(item.id) !== form.department_id && !(form.department_ids ?? []).includes(String(item.id)))
                  .map((item) => ({ value: String(item.id), label: item.name }))]}
                className="h-11 rounded-xl"
              />
              {!!(form.department_ids ?? []).length && <div className="mt-3 flex flex-wrap gap-2">{(form.department_ids ?? []).map((id) => <span key={id} className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">{options.departments.find((item) => String(item.id) === id)?.name ?? id}<button type="button" onClick={() => set('department_ids', (form.department_ids ?? []).filter((value) => value !== id))} className="rounded-full p-0.5 hover:bg-primary/20"><X className="size-3.5" /></button></span>)}</div>}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Project Manager (Lead) *"><Select value={form.manager_id} onChange={(value) => set('manager_id', value)} options={options.users.map((item) => ({ value: String(item.id), label: item.name }))} placeholder="Select manager" className="h-11 rounded-xl" /></Field><Field label="Executive Sponsor"><Select value={form.sponsor_id ?? ''} onChange={(value) => set('sponsor_id', value)} options={options.users.map((item) => ({ value: String(item.id), label: item.name }))} placeholder="Select sponsor" className="h-11 rounded-xl" /></Field></div>
            <Field label="Expected Team Size"><div className="flex flex-wrap gap-2">{['1-5','6-10','11-25','26-50','50+'].map((size) => <Button type="button" variant="ghost" key={size} onClick={() => set('team_size', size)} className={cn('rounded-xl border px-4 py-2 text-sm', form.team_size === size ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-background/50 text-muted-foreground')}>{size}</Button>)}</div></Field>
            <Field label="Assign Core Team Members">
              <MemberPicker value={form.member_ids} options={options.users} onChange={(nextIds) => set('member_ids', nextIds)} />
            </Field>
          </div>}

          {step === 3 && <div className="space-y-5">
            <Field label="Strategic Priority"><div className="grid grid-cols-3 gap-3">{(['High','Medium','Low'] as const).map((priority) => <Button type="button" variant="ghost" key={priority} onClick={() => set('priority', priority)} className={cn('rounded-xl border-2 px-4 py-3 text-sm font-bold', form.priority === priority ? 'border-primary bg-primary/10 text-primary shadow-sm' : 'border-transparent bg-background/50 text-muted-foreground hover:bg-muted')}><PriorityBadge priority={priority} /></Button>)}</div></Field>
            {/* toDateOnly() FORMATS FROM LOCAL PARTS. The previous
                `value?.toISOString().slice(0, 10)` converted a local-midnight
                Date to UTC first, so picking 2 January in IST stored
                "2026-01-01" — and because the backend writes the string
                straight into a DATE column, the day was lost permanently. */}
            <div className="grid gap-4 sm:grid-cols-2"><Field label={<><CalendarIcon className="size-4" />{implementation.on ? 'Start Date' : 'Start Date *'}</>}><DatePicker value={form.start_date} onChange={(value) => set('start_date', toDateOnly(value))} placeholder="Select start date" /></Field><Field label={<><CalendarIcon className="size-4" />{implementation.on ? 'Target End Date' : 'Target End Date *'}</>}><DatePicker value={form.due_date} onChange={(value) => set('due_date', toDateOnly(value))} placeholder="Select target date" /></Field></div>
            <Field label={<><DollarSign className="size-4" />Budget Estimate (Optional)</>}><Input type="number" value={form.budget_estimate ?? ''} onChange={(value) => set('budget_estimate', value)} placeholder="0.00" /></Field>
          </div>}

          {step === 4 && <div className="space-y-5">
            <Field label="External Stakeholder / Client (Optional)"><Input value={form.client_name ?? ''} onChange={(value) => set('client_name', value)} placeholder="e.g., Acme Corp or State Health Dept" /></Field>
            {project && <Field label="Project Status"><div className="flex items-center gap-3"><div className="flex-1"><Select value={form.status ?? 'PLANNING'} onChange={(value) => set('status', value as ProjectStatus)} options={options.statuses.filter((value) => value !== 'ARCHIVED').map((value) => ({ value, label: value }))} className="h-11 rounded-xl" /></div><StatusBadge status={form.status ?? 'PLANNING'} /></div></Field>}
            <Field label="Compliance & Regulatory Constraints"><div className="grid gap-3 sm:grid-cols-2">{complianceFlags.map((flag) => { const selected = form.regulatory_flags.includes(flag.id); return <button type="button" key={flag.id} onClick={() => set('regulatory_flags', selected ? form.regulatory_flags.filter((value) => value !== flag.id) : [...form.regulatory_flags, flag.id])} className={cn('flex items-center gap-2 rounded-xl border p-3 text-left text-sm font-medium', selected ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-background/50 text-muted-foreground hover:bg-muted')}><span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full border', selected ? 'border-primary bg-primary' : 'border-muted-foreground')}>{selected && <CheckCircle2 className="size-3 text-primary-foreground" />}</span>{flag.label}</button> })}</div></Field>
            <div className="rounded-xl border border-border/50 bg-muted/50 p-4 text-sm text-muted-foreground">Project workspaces and governance settings will be provisioned using the selected domain and compliance flags.</div>
          </div>}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border/50 bg-card/95 p-4 sm:p-5"><Button variant="ghost" onClick={close} className="text-muted-foreground">Cancel</Button><div className="flex gap-2 sm:gap-3">{step > 1 && <Button variant="outline" onClick={() => { setError(''); setStep((step - 1) as WizardStep) }} className="rounded-xl px-4 sm:px-6">Back</Button>}{step < 4 ? <Button onClick={next} className="rounded-xl px-4 shadow-lg shadow-primary/20 sm:px-6">Continue<ArrowRight className="ml-2 size-4" /></Button> : <Button onClick={() => void submit()} disabled={saving} className="rounded-xl px-4 shadow-lg shadow-primary/20 sm:px-6"><CheckCircle2 className="mr-2 size-4" />{saving ? 'Saving…' : project ? 'Save Changes' : 'Finalize Project'}</Button>}</div></div>
    </DialogContent>
  </Dialog>
}

function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 flex items-center gap-2 text-sm font-semibold">{label}</span>{children}</label>
}
function Input({ value, onChange, type = 'text', placeholder, autoFocus }: { value: string; onChange: (value: string) => void; type?: string; placeholder?: string; autoFocus?: boolean }) {
  return <input autoFocus={autoFocus} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="h-11 w-full rounded-xl border border-input bg-background/50 px-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
}
function categoryLabel(value: string) { return value.replace('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) }
function uniqueDepartments(departments: ProjectOptions['departments'], selectedId: string) {
  const selected = departments.find((item) => String(item.id) === selectedId)
  const byName = new Map<string, ProjectOptions['departments'][number]>()
  for (const department of departments) {
    const key = department.name.trim().toLocaleLowerCase()
    if (!byName.has(key) || String(department.id) === selectedId) byName.set(key, department)
  }
  if (selected) byName.set(selected.name.trim().toLocaleLowerCase(), selected)
  return Array.from(byName.values())
}
