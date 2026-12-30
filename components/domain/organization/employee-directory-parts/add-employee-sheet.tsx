'use client'

import { useEffect, useMemo, useState } from 'react'
import { Building2, CheckCircle2, Clock, Loader2, MapPin, User, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { RadioGroup, Radio } from '@/components/ui/radio-group'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  employeeDirectoryService,
  type ReferenceData,
  type ScheduleEntry,
} from '@/services/organization/employee-directory'
import { AttendanceGrid, emptySchedule } from './attendance-grid'
import { Segmented } from '@/domain/hrms/hrit/attendance-management/manage-employee-attendance/segmented'
import { WeekStrip } from '@/domain/hrms/hrit/attendance-management/manage-employee-attendance/week-strip'
import {
  briefWeek,
  entriesToWeek,
  initialRosterChoice,
  normaliseWeek,
  rosterFieldsForCreate,
  type RosterChoice,
} from '@/lib/hrms/shift-schedule'
import { CenterDepartmentFields } from '../center-department-fields'
import { EMPLOYEE_NO_HELP_NEW, EXPERIENCE_HELP, experienceError, joinedDateHint, normalizeExperience } from '@/lib/organization/employee-record-fields'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link'
import { formatAnswer, NOT_SET_WORD } from '@/lib/fields/display'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { answersNotice } from '@/lib/fields/answers-notice'
import { isAnswerable, validateAnswers } from '@/lib/fields/validate'

/**
 * Create an employee.
 *
 * WHAT THIS REPLACES. The previous sheet had nineteen inputs and one piece of
 * state - the step counter. Nothing was bound, there was no <form>, and
 * "Finish Onboarding" was `onClick={() => onOpenChange(false)}`: it closed the
 * drawer and threw away everything typed. Every dropdown carried invented
 * options ('eng', 'prod', 'Alex Mercer (CTO)') that matched no row in any
 * table, and because Select was controlled-only they never even displayed a
 * selection when clicked.
 *
 * NO PASSWORD FIELD. tbluser.password is NOT NULL, so creating an employee
 * necessarily mints a credential, but the admin never chooses it: the server
 * generates one and issues a password-reset token so the person sets their
 * own. plain_password - which holds cleartext for 296 of 298 live rows - is
 * never written by this path.
 */

type FormState = {
  first_name: string
  middle_name: string
  last_name: string
  name_suffix: string
  email: string
  mobile: string
  gender: string
  birthdate: string
  location_id: string
  department_id: string
  allocated_standards: string
  user_profile_id: string
  subject_ids: string
  /** The code of a step of the organisation's grade ladder; '' sends nothing. */
  grade: string
  employee_no: string
  joined_date: string
  total_experience: string
  address: string
  address_2: string
  city: string
  state: string
  pincode: string
  reporting_manager_id: string
  bank_name: string
  branch_name: string
}

const EMPTY_FORM: FormState = {
  first_name: '', middle_name: '', last_name: '', name_suffix: '',
  email: '', mobile: '', gender: '', birthdate: '',
  location_id: '', department_id: '', allocated_standards: '', user_profile_id: '', subject_ids: '', grade: '',
  employee_no: '', joined_date: '', total_experience: '',
  address: '', address_2: '', city: '', state: '', pincode: '',
  reporting_manager_id: '', bank_name: '', branch_name: '',
}

const STEPS = [
  { id: 1, title: 'Personal Details', icon: User },
  { id: 2, title: 'Employment', icon: Building2 },
  { id: 3, title: 'Address', icon: MapPin },
  { id: 4, title: 'Reporting & Bank', icon: Users },
  { id: 5, title: 'Attendance', icon: Clock },
  { id: 6, title: 'Review', icon: CheckCircle2 },
] as const

/** Which step each field lives on, so a server error can jump to it. */
const FIELD_STEP: Record<string, number> = {
  first_name: 1, middle_name: 1, last_name: 1, name_suffix: 1,
  email: 1, mobile: 1, gender: 1, birthdate: 1,
  location_id: 2, department_id: 2, allocated_standards: 2, user_profile_id: 2, subject_ids: 2, grade: 2,
  employee_no: 2, joined_date: 2, total_experience: 2,
  address: 3, address_2: 3, city: 3, state: 3, pincode: 3,
  reporting_manager_id: 4, bank_name: 4, branch_name: 4,
  schedule: 5,
}

/**
 * Which sections of the form (`config/fields.php` > tbluser > sections) each step shows the organisation's own fields for. A field that has no section of its own lands in
 * 'additional', which is shown at the end of the last step before Review, under its own heading. The server's registry and this map name the same six keys.
 */
const STEP_SECTIONS: Record<number, string[]> = {
  1: ['personal'],
  2: ['employment'],
  3: ['address'],
  4: ['reporting_bank'],
  5: ['attendance', 'additional'],
}

/** The step a custom field's section is shown on (an unknown section reads as 'additional'). */
function stepOfSection(section: string | null | undefined): number {
  for (const [step, keys] of Object.entries(STEP_SECTIONS)) if (keys.includes(section ?? 'additional')) return Number(step)
  return 5
}

export function AddEmployeeSheet({
  open,
  onOpenChange,
  context,
  referenceData,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: LaravelContext
  referenceData: ReferenceData | null
  onCreated: (message: string) => void | Promise<void>
}) {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [schedule, setSchedule] = useState<ScheduleEntry[]>(emptySchedule())
  // How the new person's week is set: on a shift, hours of their own, or later. The department's default shift is offered, never forced.
  const [rosterMode, setRosterMode] = useState<RosterChoice>('later')
  const [shiftId, setShiftId] = useState('')
  const [shiftChosenByHand, setShiftChosenByHand] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  // The organisation's own fields for this form (Platform Services > Field settings), loaded when the sheet opens and sent with the create request, where the server checks every one.
  const custom = useCustomFields({ entity: 'tbluser', surface: 'create', enabled: open })
  const [customStepErrors, setCustomStepErrors] = useState<Record<number, string>>({})
  const customErrors = { ...custom.errors, ...customStepErrors }
  // Whether to offer "Add or change custom fields": the answers' own reply says whether this person may change the fields of an employee, so there is no second request.
  const canManageFields = custom.canManage

  // Open on the organisation's real working week and next employee number
  // rather than a hardcoded Mon-Fri 09:00-18:00.
  useEffect(() => {
    if (!open) return
    setStep(1)
    setErrors({})
    setSubmitError('')
    setForm({ ...EMPTY_FORM, employee_no: referenceData?.next_employee_no ?? '' })
    custom.setValues({})
    setCustomStepErrors({})
    setSchedule(
      referenceData?.default_schedule?.length ? referenceData.default_schedule : emptySchedule(),
    )
    // No department is chosen yet, so no default shift either: the organisation's own working week if it has one, else the week is left for later.
    setShiftId('')
    setShiftChosenByHand(false)
    setRosterMode(initialRosterChoice({ defaultWeek: entriesToWeek(referenceData?.default_schedule) }))
    // `custom` is rebuilt every render; the form resets when the sheet opens or its reference data changes, nothing else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, referenceData])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev))
  }

  /** Job roles belong to a department; offering all 2,800 would be useless. */
  const jobRoles = useMemo(() => {
    const all = referenceData?.job_roles ?? []
    if (!form.department_id) return all
    return all.filter((role) => String(role.department_id ?? '') === form.department_id)
  }, [referenceData, form.department_id])

  function validateStep(target: number): boolean {
    const next: Record<string, string> = {}

    if (target === 1) {
      if (!form.first_name.trim()) next.first_name = 'First name is required.'
      if (!form.last_name.trim()) next.last_name = 'Last name is required.'
      if (!form.email.trim()) next.email = 'Email is required.'
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'That does not look like an email address.'
      if (form.birthdate && new Date(form.birthdate) >= new Date()) next.birthdate = 'Date of birth must be in the past.'
    }

    if (target === 2) {
      // user_profile_id is NOT NULL with no default - the row cannot exist
      // without it, so this is a real requirement rather than a nicety.
      if (!form.user_profile_id) next.user_profile_id = 'Choose a user profile - it decides what they can see.'
      // Once the institute has centers a new person belongs to one (the server refuses otherwise).
      if (referenceData?.centers_required && !form.location_id) next.location_id = 'Choose a center.'
      // Optional, but when something is typed it must be a plain number of years (the server's own rule).
      const experience = experienceError(form.total_experience)
      if (experience) next.total_experience = experience
    }

    if (target === 5) {
      if (rosterMode === 'shift' && !shiftId) next.schedule = 'Choose a shift, or pick Set later.'
      if (rosterMode === 'custom' && !schedule.some((entry) => entry.working)) next.schedule = 'Select at least one working day.'
    }

    // The organisation's own fields that sit on this step: the same rules the server applies (type, choices, limits, formats, and "required" on an Add).
    let customOk = true
    if (target >= 1 && target <= 5) {
      const onThisStep = custom.fields.filter((field) => stepOfSection(field.section) === target)
      const check = validateAnswers(onThisStep, custom.values as Record<string, unknown>, 'create')
      customOk = Object.keys(check.errors).length === 0
      setCustomStepErrors((prev) => {
        const kept = { ...prev }
        for (const field of onThisStep) delete kept[field.id]
        return { ...kept, ...check.errors }
      })
    }

    setErrors((prev) => ({ ...prev, ...next }))
    return Object.keys(next).length === 0 && customOk
  }

  function goNext() {
    if (!validateStep(step)) return
    setStep((current) => Math.min(STEPS.length, current + 1))
  }

  async function submit() {
    // Re-check every gated step, not just the one on screen: a field can be
    // cleared after its step was passed.
    for (const target of [1, 2, 3, 4, 5]) {
      if (!validateStep(target)) {
        setStep(target)
        return
      }
    }

    setIsSaving(true)
    setSubmitError('')

    try {
      // The week goes as a shift OR as hours of their own OR not at all. Never both, and never hours nobody chose.
      const payload: Record<string, unknown> = {
        ...rosterFieldsForCreate({ mode: rosterMode, shiftId, week: entriesToWeek(schedule) }),
      }
      for (const [key, value] of Object.entries(form)) {
        if (String(value).trim() !== '') payload[key] = key === 'total_experience' ? normalizeExperience(String(value)) : value
      }

      // The answers go WITH the request: the server checks them before the employee is made (a refused answer means no employee) and stores them with it.
      if (Object.keys(custom.payload).length > 0) payload.custom_fields = custom.payload

      const response = await employeeDirectoryService.create(context, payload)
      const result = response?.data

      /*
        * Three outcomes, not a boolean. `invite_sent` was previously TRUE ALWAYS,
        * because the backend returned it whenever a token row inserted - which
        * is how "An invite was sent to ..." came to be shown for an email that
        * was never sent.
        */
      const name = `${form.first_name} ${form.last_name}`.trim()

      // When the person was made but their answers to the organisation's own questions could not be stored, the server says so in the reply: it is added to what the person is told.
      const answers = answersNotice(response)
      // The same for the grade: the person exists either way, and the grade can be given again from their profile.
      const gradeNotice = result?.grade_saved === false ? ' Their grade could not be saved: choose it again from their profile.' : ''

      await onCreated(
        result?.invite === 'email'
          ? `${name} created, and a link to set their password was emailed to ${result.email}.${answers}${gradeNotice}`
          : result?.invite === 'link' && result?.invite_link
            ? `${name} created. Email is not set up for your organisation, so copy this link and send it to them — it works once and expires in ${result.invite_expires_hours ?? 24} hours:
${result.invite_link}${answers}${gradeNotice}`
            : `${name} created, but no set-password link could be made${result?.invite_error ? `: ${result.invite_error}` : ''}. They cannot sign in until you resend the invite from their profile.${answers}${gradeNotice}`,
      )
      onOpenChange(false)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The employee could not be created.'
      setSubmitError(message)

      // A 422 arrives as an ApiError carrying Laravel's per-field messages.
      // Map them onto the fields and land the user on the earliest step that
      // has one, rather than leaving them on Review reading a single sentence.
      const fieldErrors = (cause as any)?.errors
      if (fieldErrors && typeof fieldErrors === 'object') {
        const mapped: Record<string, string> = {}
        for (const [field, messages] of Object.entries(fieldErrors)) {
          if (field.startsWith('custom_fields.')) continue // the organisation's own fields: shown beside each field below
          mapped[field] = Array.isArray(messages) ? String(messages[0]) : String(messages)
        }
        setErrors(mapped)
        const applied = custom.applyServerErrors(fieldErrors as Record<string, readonly string[] | string>)
        const earliest = Math.min(
          ...Object.keys(mapped).map((f) => FIELD_STEP[f] ?? 6),
          ...applied.sections.map((section) => stepOfSection(section)),
        )
        if (Number.isFinite(earliest)) setStep(earliest)
      }
    } finally {
      setIsSaving(false)
    }
  }

  const field = (key: keyof FormState, label: string, extra?: { type?: string; placeholder?: string; required?: boolean; help?: string | null; inputMode?: 'decimal' | 'numeric' }) => (
    <div className="space-y-2">
      <Label htmlFor={`add-${key}`}>
        {label} {extra?.required && <span className="text-destructive">*</span>}
      </Label>
      <Input
        id={`add-${key}`}
        type={extra?.type ?? 'text'}
        value={form[key]}
        placeholder={extra?.placeholder}
        inputMode={extra?.inputMode}
        onChange={(event) => set(key, event.target.value)}
        aria-invalid={Boolean(errors[key])}
        className={cn(errors[key] && 'border-destructive')}
      />
      {errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : extra?.help ? <p className="text-xs text-muted-foreground">{extra.help}</p> : null}
    </div>
  )

  const reference = referenceData

  /** What the organisation's own fields hold, as the Review step reads it (a sensitive answer the person cannot see is not listed). */
  const customReview: [string, string][] = custom.fields
    .filter((field) => isAnswerable(field))
    .map((field) => [field.label, formatAnswer(field, custom.values[field.id]) ?? NOT_SET_WORD])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <div className="border-b border-border px-6 py-4">
          <SheetTitle>Add Employee</SheetTitle>
          <SheetDescription>
            Creates a login for this person and a one-time link for them to set their own
            password.
          </SheetDescription>
          {canManageFields ? <ManageFieldsLink entity="tbluser" surface="create" className="mt-2" /> : null}

          <ol className="mt-4 flex flex-wrap gap-1">
            {STEPS.map((entry) => (
              <li key={entry.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => entry.id < step && setStep(entry.id)}
                  disabled={entry.id > step}
                  className={cn(
                    'rounded-md px-2 py-1 text-xs font-medium transition-colors',
                    entry.id === step && 'bg-primary text-primary-foreground',
                    entry.id < step && 'cursor-pointer text-primary hover:bg-primary/10',
                    entry.id > step && 'text-muted-foreground',
                  )}
                >
                  {entry.id}. {entry.title}
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5" aria-busy={custom.loading}>
          {/* Until the organisation's own questions are here the sheet does not know what it must ask, and "Next" would check a list that is still empty. Spoken, not drawn: they arrive in a moment. */}
          <p role="status" className="sr-only">
            {custom.loading ? 'Loading this organisation’s own fields' : ''}
          </p>

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {field('first_name', 'First Name', { placeholder: 'e.g. Sarah', required: true })}
              {field('last_name', 'Last Name', { placeholder: 'e.g. Jenkins', required: true })}
              {field('middle_name', 'Middle Name')}
              {field('name_suffix', 'Suffix', { placeholder: 'e.g. Jr.' })}
              {field('email', 'Corporate Email', { type: 'email', placeholder: 'sarah.j@company.com', required: true })}
              {field('mobile', 'Phone Number', { type: 'tel', placeholder: '+91 98765 43210' })}
              <div className="space-y-2">
                <Label>Gender</Label>
                <RadioGroup
                  className="flex h-10 flex-row items-center gap-4"
                  value={form.gender}
                  onValueChange={(value) => set('gender', value)}
                >
                  <Radio value="M" label="Male" />
                  <Radio value="F" label="Female" />
                  <Radio value="O" label="Other" />
                </RadioGroup>
              </div>
              {field('birthdate', 'Date of Birth', { type: 'date' })}
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <CenterDepartmentFields
                locations={reference?.locations ?? []}
                departments={reference?.departments ?? []}
                center={form.location_id}
                department={form.department_id}
                onCenterChange={(value) => set('location_id', value)}
                onDepartmentChange={(value) => {
                  set('department_id', value)
                  // The department's default shift is picked for them unless they have already chosen one themselves.
                  const preset = referenceData?.department_default_shifts?.[String(value)]
                  if (preset && !shiftChosenByHand) {
                    setShiftId(String(preset))
                    setRosterMode('shift')
                  }
                  // The old role may not belong to the new department, and
                  // the server refuses that pairing outright.
                  set('allocated_standards', '')
                }}
                centerRequired={Boolean(reference?.centers_required)}
                centerError={errors.location_id}
                departmentError={errors.department_id}
              />

              <div className="space-y-2">
                <Label>Job Role</Label>
                <Select
                  value={form.allocated_standards}
                  onChange={(value) => set('allocated_standards', value)}
                  placeholder={form.department_id ? 'Select job role...' : 'Select a department first'}
                  options={jobRoles.map((r) => ({ label: r.name, value: String(r.id) }))}
                />
                {form.department_id && jobRoles.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    This department has no job roles yet. They are created in Capability Library.
                  </p>
                )}
                {errors.allocated_standards && <p className="text-xs text-destructive">{errors.allocated_standards}</p>}
              </div>

              <div className="space-y-2">
                <Label>User Profile <span className="text-destructive">*</span></Label>
                <Select
                  value={form.user_profile_id}
                  onChange={(value) => set('user_profile_id', value)}
                  placeholder="Select profile..."
                  options={(reference?.user_profiles ?? []).map((p) => ({ label: p.name, value: String(p.id) }))}
                />
                {errors.user_profile_id && <p className="text-xs text-destructive">{errors.user_profile_id}</p>}
              </div>

              <div className="space-y-2">
                <Label>Level of Responsibility</Label>
                <Select
                  value={form.subject_ids}
                  onChange={(value) => set('subject_ids', value)}
                  placeholder="Select level..."
                  options={(reference?.levels_of_responsibility ?? []).map((l) => ({
                    label: `Level ${l.level}${l.guiding_phrase ? ` — ${l.guiding_phrase}` : ''}`,
                    value: String(l.id),
                  }))}
                />
              </div>

              {(reference?.grades ?? []).length > 0 && (
                <div className="space-y-2">
                  <Label>Grade</Label>
                  <Select
                    value={form.grade}
                    onChange={(value) => set('grade', value)}
                    placeholder="No grade"
                    options={[
                      { label: 'No grade', value: '' },
                      ...(reference?.grades ?? []).map((step) => ({ label: step.designation ? `${step.grade} · ${step.designation}` : step.grade, value: step.code })),
                    ]}
                  />
                  {errors.grade && <p className="text-xs text-destructive">{errors.grade}</p>}
                </div>
              )}

              {field('employee_no', 'Employee Number', { help: EMPLOYEE_NO_HELP_NEW })}
              {field('joined_date', 'Joined Date', { type: 'date', help: joinedDateHint(form.joined_date) })}
              {field('total_experience', 'Experience (years)', { placeholder: 'e.g. 5 or 2.5', inputMode: 'decimal', help: EXPERIENCE_HELP })}
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">{field('address', 'Street Address')}</div>
              <div className="sm:col-span-2">{field('address_2', 'Address Line 2')}</div>
              {field('city', 'City')}
              {field('state', 'State / Province')}
              {field('pincode', 'Pincode / Postal Code')}
            </div>
          )}

          {step === 4 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Reporting Manager</Label>
                <Select
                  value={form.reporting_manager_id}
                  onChange={(value) => set('reporting_manager_id', value)}
                  placeholder="Select manager..."
                  options={(reference?.managers ?? []).map((m) => ({
                    label: [m.first_name, m.last_name].filter(Boolean).join(' ') + (m.employee_no ? ` (${m.employee_no})` : ''),
                    value: String(m.id),
                  }))}
                />
              </div>
              {field('bank_name', 'Bank Name')}
              {field('branch_name', 'Branch')}
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Account and identity numbers are managed separately and are never shown back in the
                directory.
              </p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <Segmented
                label="How their week is set"
                value={rosterMode}
                onChange={setRosterMode}
                options={[
                  { id: 'shift', label: 'A shift' },
                  { id: 'custom', label: 'Custom hours' },
                  { id: 'later', label: 'Set later' },
                ]}
              />

              {rosterMode === 'shift' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="add-shift">Shift</Label>
                    <Select
                      id="add-shift"
                      value={shiftId}
                      onChange={(value) => { setShiftId(value); setShiftChosenByHand(true) }}
                      placeholder={(reference?.shifts ?? []).length === 0 ? 'No active shifts yet' : 'Choose a shift'}
                      options={(reference?.shifts ?? []).map((entry) => ({ label: entry.name, value: String(entry.id) }))}
                    />
                    {form.department_id && reference?.department_default_shifts?.[form.department_id] && !shiftChosenByHand && (
                      <p className="text-xs text-muted-foreground">The default shift of this department.</p>
                    )}
                  </div>
                  {(() => {
                    const chosen = (reference?.shifts ?? []).find((entry) => String(entry.id) === shiftId)
                    if (!chosen) return null
                    const week = normaliseWeek(chosen.days)
                    const hasDays = Boolean(chosen.days && chosen.days.length > 0)
                    return (
                      <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                        <WeekStrip week={week} color={chosen.color} size="sm" />
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {hasDays ? briefWeek(week) : chosen.start_time + '–' + chosen.end_time}
                        </span>
                      </div>
                    )
                  })()}
                </div>
              )}

              {rosterMode === 'custom' && <AttendanceGrid value={schedule} onChange={setSchedule} />}

              {rosterMode === 'later' && (
                <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
                  No hours are set. They show as &ldquo;Not set&rdquo; until someone sets them.
                </p>
              )}

              {errors.schedule && <p className="text-xs text-destructive">{errors.schedule}</p>}
            </div>
          )}

          {step >= 1 && step <= 5 && (
            <div className="mt-6 space-y-6">
              {step === 1 && custom.error ? (
                <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                  This organisation&rsquo;s own fields could not be loaded, so they are left out. You can still add the employee and fill them in from their profile.
                </p>
              ) : null}
              {STEP_SECTIONS[step].map((sectionKey) => (
                <CustomFieldsSection
                  key={sectionKey}
                  entity="tbluser"
                  surface="create"
                  sectionKey={sectionKey}
                  fields={custom.fields}
                  values={custom.values}
                  onChange={(next) => {
                    custom.setValues(next)
                    setCustomStepErrors({})
                  }}
                  errors={customErrors}
                  title={sectionKey === 'additional' ? 'Additional details' : null}
                />
              ))}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <ReviewBlock
                title="Personal"
                rows={[
                  ['Name', [form.first_name, form.middle_name, form.last_name, form.name_suffix].filter(Boolean).join(' ')],
                  ['Email', form.email],
                  ['Mobile', form.mobile],
                  ['Gender', genderLabel(form.gender)],
                  ['Date of birth', form.birthdate],
                ]}
              />
              <ReviewBlock
                title="Employment"
                rows={[
                  ...((reference?.locations?.length ?? 0) > 0
                    ? ([['Center', reference?.locations?.find((l) => String(l.id) === form.location_id)?.name ?? '—']] as [string, string][])
                    : []),
                  ['Department', reference?.departments.find((d) => String(d.id) === form.department_id)?.name ?? '—'],
                  ['Job role', jobRoles.find((r) => String(r.id) === form.allocated_standards)?.name ?? '—'],
                  ['User profile', reference?.user_profiles.find((p) => String(p.id) === form.user_profile_id)?.name ?? '—'],
                  ['Level of responsibility', (() => {
                    const level = reference?.levels_of_responsibility.find((l) => String(l.id) === form.subject_ids)
                    return level ? `Level ${level.level}` : '—'
                  })()],
                  ...((reference?.grades ?? []).length > 0
                    ? ([['Grade', (reference?.grades ?? []).find((step) => step.code === form.grade)?.grade ?? 'No grade']] as [string, string][])
                    : []),
                  ['Employee number', form.employee_no],
                  ['Joined', form.joined_date],
                  ['Experience (years)', form.total_experience],
                ]}
              />
              <ReviewBlock
                title="Attendance"
                rows={
                  rosterMode === 'shift'
                    ? [['Shift', reference?.shifts.find((entry) => String(entry.id) === shiftId)?.name ?? '—']]
                    : rosterMode === 'later'
                      ? [['Schedule', 'Not set']]
                      : schedule.map((entry) => [
                          entry.day.charAt(0).toUpperCase() + entry.day.slice(1),
                          entry.working ? `${entry.in_time ?? '—'} to ${entry.out_time ?? '—'}` : 'Not worked',
                        ])
                }
              />
              {customReview.length > 0 ? <ReviewBlock title="Additional details" rows={customReview} /> : null}
              {/*
                * This used to promise "an email is sent". Nothing was sent -
                * issueInvite() wrote a token row and returned success with no
                * mail call in it - so every person created here was told to
                * expect an email that never came, holding a password made of
                * random bytes that nobody knew.
                *
                * It now describes what actually happens, which depends on
                * whether this organisation has email configured. The result is
                * shown after the save rather than predicted here.
                */}
              <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                On create, a login is made for {form.email || 'this address'} and a one-time link
                is generated so they can set their own password. If your organisation has email
                set up it is sent to them; otherwise you will be given the link to pass on. No
                password is stored in readable form.
              </p>
            </div>
          )}

          {submitError && (
            <p className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {submitError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border px-6 py-4">
          <Button
            type="button"
            variant="ghost"
            disabled={step === 1 || isSaving}
            onClick={() => setStep((current) => Math.max(1, current - 1))}
          >
            Previous
          </Button>

          {step < STEPS.length ? (
            <Button type="button" onClick={goNext} disabled={custom.loading}>
              Next Step
            </Button>
          ) : (
            <Button type="button" onClick={() => void submit()} disabled={isSaving || custom.loading} className="bg-primary hover:bg-primary/90">
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" /> Creating...
                </>
              ) : (
                <>
                  <CheckCircle2 className="mr-2 size-4" /> Create Employee
                </>
              )}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * The word the Review step prints for the gender field. Nothing chosen is "Not stated", never "Male": the sheet starts with no gender ticked, an empty one is left
 * out of the request (the server stores nothing), and a person nobody asked must not be recorded as male.
 */
function genderLabel(value: string): string {
  if (value === 'M') return 'Male'
  if (value === 'F') return 'Female'
  if (value === 'O') return 'Other'
  return 'Not stated'
}

function ReviewBlock({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="rounded-md border border-border">
      <p className="border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <dl className="divide-y divide-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 px-3 py-1.5 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium text-foreground">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
