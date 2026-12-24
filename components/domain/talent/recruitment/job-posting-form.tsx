'use client'

import { useEffect, useRef, useState } from 'react'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { CAPABILITY_LIBRARY_ACCESS_LINK } from '@/lib/gtg-navigation'

import { X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVELS,
  POSTING_STATUS_LABELS,
  POSTING_STATUS_OPTIONS,
  PRIORITY_LEVELS,
  WORK_MODES,
  asOptions,
  normalisePostingStatus,
  normalisePriority,
} from '@/lib/recruitment-vocabulary'
import { Textarea } from '@/components/ui/textarea'
import { readLaravelSession } from '@/lib/laravel-session'
import { getLaravelContext } from '@/lib/laravel-context'
import { fetchJobRoleSkills } from '@/lib/talent/job-role-skills-request'
import { recruitmentService } from '@/services/talent'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import type { GradeLadderStep, JobPostingApi } from '@/types/recruitment'
import { personDisplayName, toDateKey } from './recruitment-format'

interface Department { id: string; department: string }
interface JobRole { id: string; jobrole: string; department: string; description?: string }
interface JobRoleSkill { id: string; SkillName: string }
interface FormValues {
  title: string; department: string; location: string; employmentType: string; workMode: string
  experienceRequired: string; skillsRequired: string; educationRequirement: string
  certifications: string; jobDescription: string; salaryRangeMin: string
  salaryRangeMax: string; numberOfPositions: string; openingDate: string; applicationDeadline: string
  urgency: string; benefits: string; status: string; reportingManager: string
  /** The CODE of a step of the organisation's ladder (a string, never a number); '' is none. */
  gradeId: string; designationId: string
}
type Errors = Partial<Record<keyof FormValues, string>>

const emptyForm: FormValues = {
  title: '', department: '', location: '', employmentType: '', workMode: '', experienceRequired: '',
  skillsRequired: '', educationRequirement: '', certifications: '', jobDescription: '',
  salaryRangeMin: '', salaryRangeMax: '', numberOfPositions: '1', openingDate: '', applicationDeadline: '',
  urgency: '', benefits: '', status: 'active', reportingManager: '', gradeId: '', designationId: '',
}

const CUSTOM_LOCATION = '__custom_location__'

/**
 * A new posting can be saved as a draft (kept off the careers page), Active or Inactive: the create route's status rule is `in:active,inactive,draft`. Editing offers all four.
 * The vocabulary's own word for a draft is the short "Draft" the badges use; here it says what it does.
 */
export const CREATE_STATUS_OPTIONS = POSTING_STATUS_OPTIONS
  .filter((option) => option.value === 'draft' || option.value === 'active' || option.value === 'inactive')
  .map((option) => (option.value === 'draft' ? { ...option, label: 'Draft, not published' } : option))

function flattenResponse(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flat().filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
}

export function JobPostingForm({
  editingJob, readOnly, onClose, onSaved,
}: {
  editingJob?: JobPostingApi | null
  readOnly?: boolean
  onClose: () => void
  onSaved: () => Promise<void> | void
}) {
  const { resolveAccessLink } = useSidebarNavigation()
  // The two values that decide whether this person may ask for the organisation's lists. They are what the effect below depends on: the context object itself is a
  // shared snapshot that other callers replace (a session with no user id made it a new object on every render, and the lists were asked for again each time).
  const { token, subInstituteId } = getLaravelContext()
  const [form, setForm] = useState<FormValues>(emptyForm)
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [departments, setDepartments] = useState<Department[]>([])
  const [roles, setRoles] = useState<JobRole[]>([])
  const [roleSkills, setRoleSkills] = useState<JobRoleSkill[]>([])
  const [locations, setLocations] = useState<{ id: number; name: string }[]>([])
  const [managers, setManagers] = useState<{ label: string; value: string }[]>([])
  /**
   * The organisation's ladder of grades and designations (Master setup > Designations and grades), asked for once when the form opens. EMPTY until the organisation has saved one, and
   * until the answer arrives: with no ladder the Grade and Designation boxes are not drawn and the form behaves exactly as it did before they existed.
   */
  const [ladder, setLadder] = useState<GradeLadderStep[]>([])
  const [locationChoice, setLocationChoice] = useState('')
  /*
   * EVERY SKILL THIS ORGANISATION HAS, not only the ones already mapped to the
   * chosen role.
   *
   * The dropdown read s_user_skill_jobrole - the skill-to-ROLE mapping - so a
   * skill added to the library but never mapped simply was not there. 116 of
   * tenant 6's 268 roles have no mapping at all, so for 43% of roles the
   * dropdown was empty and looked broken. Reported exactly that way: "I added
   * the skill for that role but it is not showing".
   */
  const [librarySkills, setLibrarySkills] = useState<JobRoleSkill[]>([])
  const [selectedSkills, setSelectedSkills] = useState<string[]>([])
  const [loadingDepartments, setLoadingDepartments] = useState(false)
  const [loadingRoles, setLoadingRoles] = useState(false)
  const [loadingSkills, setLoadingSkills] = useState(false)
  const [saving, setSaving] = useState(false)
  /**
   * The text this form itself put in the description from a role, and the role it
   * did that for. A description is only ever replaced while it is still exactly
   * what the form wrote (or empty): once a person has typed in it, picking another
   * role leaves their words alone. The role's skills are likewise offered ONCE per
   * role and merged into the skills already chosen, never swapped for them.
   */
  const autoDescription = useRef('')
  const autoFilledRole = useRef<string | null>(null)
  /** The description as it is right now, readable inside the async role effect without making it a dependency of it. */
  const descriptionNow = useRef('')
  useEffect(() => { descriptionNow.current = form.jobDescription }, [form.jobDescription])

  const change = (field: keyof FormValues, value: string) => {
    setForm((current) => {
      const next = { ...current, [field]: value }
      /*
       * A different DEPARTMENT means the chosen role (a row of the old
       * department's list) no longer applies, so it is cleared - otherwise the
       * Select showed its placeholder while the stale role id was still what got
       * posted as the title. Skills and the description are NOT touched: they
       * were wiped on every department or role pick, which threw away work.
       * A title that was typed free-hand (not a role id) is kept.
       */
      if (field === 'department' && roles.some((role) => role.id === current.title)) next.title = ''
      return next
    })
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  /*
   * GRADE AND DESIGNATION ARE TWO WAYS OF NAMING ONE STEP OF THE LADDER (finish run D4, 24 Dec 2026).
   *
   * Choosing a step in either box puts that step's code in BOTH, because a step has one grade and, usually, one designation; a step with no designation can only be a grade, so the
   * designation is left empty then. Choosing "No grade" or "No designation" clears that box alone, which is how a person keeps only a grade (or only a designation). The server
   * keeps the two fields apart and checks each against the organisation's own ladder.
   */
  const chooseGrade = (code: string) => {
    setForm((current) => ({ ...current, gradeId: code, ...(code ? { designationId: ladder.find((step) => step.code === code)?.designation ? code : '' } : {}) }))
    setErrors((current) => ({ ...current, gradeId: undefined, designationId: undefined }))
  }
  const chooseDesignation = (code: string) => {
    setForm((current) => ({ ...current, designationId: code, ...(code ? { gradeId: code } : {}) }))
    setErrors((current) => ({ ...current, gradeId: undefined, designationId: undefined }))
  }

  useEffect(() => {
    queueMicrotask(() => {
      autoDescription.current = ''
      autoFilledRole.current = null
      if (!editingJob) {
        setForm(emptyForm)
        setSelectedSkills([])
        setLocationChoice('')
        return
      }
      const skills = (editingJob.skills ?? '').split(',').map((item) => item.trim()).filter(Boolean)
      setSelectedSkills(skills)
      setForm({
        title: editingJob.title ?? '', department: String(editingJob.department_id ?? ''),
        location: editingJob.location ?? '', employmentType: editingJob.employment_type ?? '',
        workMode: editingJob.work_mode ?? '',
        experienceRequired: editingJob.experience ?? '', skillsRequired: skills.join(', '),
        educationRequirement: editingJob.education ?? '', certifications: editingJob.certifications ?? '',
        jobDescription: editingJob.description ?? '', salaryRangeMin: String(editingJob.min_salary ?? ''),
        salaryRangeMax: String(editingJob.max_salary ?? ''), numberOfPositions: String(editingJob.positions ?? '1'),
        openingDate: toDateKey(editingJob.start_date),
        applicationDeadline: toDateKey(editingJob.deadline ?? editingJob.end_date),
        // The server stores 'Critical', 'High'... and 'Active' capitalised; the options are compared case-insensitively.
        urgency: normalisePriority(editingJob.priority_level), benefits: editingJob.benefits ?? '',
        status: normalisePostingStatus(editingJob.status) || 'active',
        reportingManager: editingJob.hiring_manager_id == null ? '' : String(editingJob.hiring_manager_id),
        // The saved codes, as the server holds them (strings): the boxes show the step each one names.
        gradeId: editingJob.grade_id ?? '', designationId: editingJob.designation_id ?? '',
      })
      setLocationChoice('')
    })
  }, [editingJob])

  // The ladder comes with the list of postings (the only place the server answers it). A failed call is no ladder: the boxes stay out and the posting is saved as before.
  useEffect(() => {
    if (!token || !subInstituteId) return
    let cancelled = false
    recruitmentService.getGradeLadder()
      .then((steps) => { if (!cancelled) setLadder(steps) })
      .catch(() => { if (!cancelled) setLadder([]) })
    return () => { cancelled = true }
  }, [token, subInstituteId])

  // The tenant's own skill library. Same table_data call the departments and
  // roles above use, so there is one way this form reads reference data.
  useEffect(() => {
    const session = readLaravelSession()
    if (!session?.APP_URL) return
    const params = new URLSearchParams({
      table: 's_users_skills',
      'filters[sub_institute_id]': String(session.sub_institute_id),
      'order_by[column]': 'title',
      'order_by[direction]': 'asc',
    })
    fetch(`${session.APP_URL}/table_data?${params}`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Failed to fetch the skill library: ${response.status}`)
        const items = flattenResponse(await response.json())
        setLibrarySkills(
          items
            .map((item, index) => ({ id: String(item.id ?? index), SkillName: String(item.title ?? '') }))
            .filter((item) => item.SkillName),
        )
      })
      // A missing library must not block the form; the role's own skills still show.
      .catch(() => setLibrarySkills([]))
  }, [])

  useEffect(() => {
    if (!token || !subInstituteId) return
    queueMicrotask(() => setLoadingDepartments(true))
    employeeDirectoryService.referenceData(getLaravelContext())
      .then((response) => {
        const reference = response?.data
        setDepartments((reference?.departments ?? []).map((item) => ({
          id: String(item.id),
          department: item.name,
        })).filter((item) => item.department))
        setLocations((reference?.locations ?? []).map((item) => ({ id: item.id, name: item.name })))
        // The reporting manager comes from the organisation's own people, never typed as an id.
        setManagers((reference?.managers ?? []).map((person) => {
          const name = personDisplayName(person)
          return { label: person.employee_no ? `${name} (${person.employee_no})` : name, value: String(person.id) }
        }).filter((item) => item.label.trim()))
      })
      .catch((cause) => setMessage(cause instanceof Error ? cause.message : 'Failed to fetch organisation reference data.'))
      .finally(() => setLoadingDepartments(false))
  }, [token, subInstituteId])

  useEffect(() => {
    if (!editingJob || !locations.length) return
    const match = locations.find((item) => item.name === editingJob.location)
    queueMicrotask(() => setLocationChoice(match ? String(match.id) : CUSTOM_LOCATION))
  }, [editingJob, locations])

  useEffect(() => {
    const session = readLaravelSession()
    const department = departments.find((item) => item.id === form.department)
    if (!session?.APP_URL || !department) return
    queueMicrotask(() => setLoadingRoles(true))
    // Same scope as the department lookup above, and omitted rather than sent
    // blank for the same reason: an empty value matches the empty string and
    // returns nothing at all.
    const params = new URLSearchParams({
      table: 's_user_jobrole',
      'filters[sub_institute_id]': String(session.sub_institute_id),
      'filters[department]': department.department,
      group_by: 'jobrole',
      'order_by[column]': 'jobrole',
      'order_by[direction]': 'asc',
    })
    if (session.org_type) params.set('filters[industries]', session.org_type)
    fetch(`${session.APP_URL}/table_data?${params}`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Failed to fetch job roles: ${response.status}`)
        const items = flattenResponse(await response.json())
        const next = items.map((item, index) => ({
          id: String(item.id ?? index + 1), jobrole: String(item.jobrole ?? ''),
          department: String(item.department ?? department.department),
          description: String(item.description ?? ''),
        })).filter((item) => item.jobrole)
        setRoles(next)
        if (editingJob) {
          const match = next.find((item) => item.jobrole === editingJob.title)
          if (match) setForm((current) => ({ ...current, title: match.id }))
        }
      })
      .catch((cause) => setMessage(cause instanceof Error ? cause.message : 'Failed to fetch job roles.'))
      .finally(() => setLoadingRoles(false))
  }, [departments, editingJob, form.department])

  useEffect(() => {
    const session = readLaravelSession()
    const role = roles.find((item) => item.id === form.title)
    if (!session?.APP_URL || !role) return
    // Offered once per role, and never while editing an existing posting: its skills and description are already what the person wrote.
    if (editingJob || autoFilledRole.current === role.id) return
    let cancelled = false
    queueMicrotask(() => {
      // The description is replaced only while it is still empty or exactly what this form wrote from the previous role.
      const untouched = !descriptionNow.current.trim() || descriptionNow.current === autoDescription.current
      if (untouched && role.description) {
        autoDescription.current = role.description
        setForm((current) => ({ ...current, jobDescription: role.description ?? '' }))
      }
      setLoadingSkills(true)
    })
    // The token goes in the Authorization header (D14, 24 Dec 2026: an address is written into server logs). A back end that does not read the bearer yet answers 401 and the call is
    // retried once in the old form, with the token in the address; see lib/talent/job-role-skills-request.ts.
    fetchJobRoleSkills(session, role.jobrole)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Failed to fetch job role skills: ${response.status}`)
        const data = await response.json() as { userskillData?: Array<Record<string, unknown>> }
        const next = (data.userskillData ?? []).map((item, index) => {
          const raw = item.skillTitle
          const name = raw && typeof raw === 'object'
            ? String((raw as Record<string, unknown>).title ?? (raw as Record<string, unknown>).name ?? '')
            : String(raw ?? '')
          return { id: String(item.id ?? index), SkillName: name }
        }).filter((item) => item.SkillName)
        if (cancelled) return
        setRoleSkills(next)
        autoFilledRole.current = role.id
        if (next.length) {
          const names = next.map((item) => item.SkillName)
          // Merged INTO the skills already chosen: picking a role adds its skills, it does not replace the ones HR picked.
          setSelectedSkills((current) => Array.from(new Set([...current, ...names])))
        }
      })
      .catch((cause) => { if (!cancelled) setMessage(cause instanceof Error ? cause.message : 'Failed to fetch skills.') })
      .finally(() => { if (!cancelled) setLoadingSkills(false) })
    return () => { cancelled = true }
  }, [editingJob, form.title, roles])

  /*
   * ONLY THE JOB TITLE IS REQUIRED.
   *
   * Every other field was mandatory - department, location, employment type,
   * experience, at least one skill, education, a 50-character description, both
   * salary bounds, positions, a future deadline and a priority. Eleven gates on
   * a form whose own table allows NULL on all of them, so none of it was
   * protecting the database; it was protecting nothing and stopping HR from
   * saving a posting they had not finished writing.
   *
   * `title` stays because the column is NOT NULL with no default - MySQL
   * rejects the row - and a posting nobody can name cannot be advertised.
   *
   * What remains below are CONSISTENCY checks, not presence checks: a value
   * that is there must make sense. Nothing fires on an empty field.
   */
  function validate() {
    const next: Errors = {}

    if (!form.title) next.title = 'Job title is required'
    else {
      const title = roles.find((item) => item.id === form.title)?.jobrole ?? form.title
      if (title.length < 3) next.title = 'Job title must be at least 3 characters'
      else if (title.length > 100) next.title = 'Job title must be less than 100 characters'
    }

    if (form.jobDescription.trim() && form.jobDescription.length > 5000) {
      next.jobDescription = 'Job description must be less than 5000 characters'
    }

    if (form.salaryRangeMin.trim() && (Number.isNaN(Number(form.salaryRangeMin)) || Number(form.salaryRangeMin) < 0)) {
      next.salaryRangeMin = 'Minimum salary must be a valid number'
    }
    if (form.salaryRangeMax.trim() && (Number.isNaN(Number(form.salaryRangeMax)) || Number(form.salaryRangeMax) < 0)) {
      next.salaryRangeMax = 'Maximum salary must be a valid number'
    }
    if (form.salaryRangeMin.trim() && form.salaryRangeMax.trim()
      && Number(form.salaryRangeMin) > Number(form.salaryRangeMax)) {
      next.salaryRangeMax = 'Maximum salary must be greater than minimum salary'
    }

    if (form.numberOfPositions.trim()
      && (Number.isNaN(Number(form.numberOfPositions)) || Number(form.numberOfPositions) < 1)) {
      next.numberOfPositions = 'Number of positions must be at least 1'
    }

    // The window still has to run forwards if both ends are given.
    if (form.openingDate && form.applicationDeadline
      && new Date(`${toDateKey(form.openingDate)}T00:00:00`) > new Date(`${toDateKey(form.applicationDeadline)}T00:00:00`)) {
      next.openingDate = 'Applications cannot open after they close'
    }

    /*
     * A deadline already past is still refused for a NEW date - not because the
     * field is required, but because a posting that closed yesterday cannot be
     * applied to, and saving one silently is worse than saying so.
     *
     * Only when the deadline was CHANGED, though. The rule also fired on an
     * unchanged, already-passed deadline, so a closed posting could not be edited
     * at all (not even to fix its title or reopen it) without first inventing a
     * new closing date.
     */
    const storedDeadline = toDateKey(editingJob?.deadline ?? editingJob?.end_date)
    const deadlineChanged = !editingJob || toDateKey(form.applicationDeadline) !== storedDeadline
    if (form.applicationDeadline && deadlineChanged) {
      const today = new Date(); today.setHours(0, 0, 0, 0)
      if (new Date(`${toDateKey(form.applicationDeadline)}T00:00:00`) < today) {
        next.applicationDeadline = 'Application deadline must be in the future'
      }
    }
    // Benefits are OPTIONAL. Plenty of openings are posted before the package is
    // settled, and blocking the whole posting on a field the backend already
    // accepts as nullable helped nobody.
    if (form.benefits.trim() && form.benefits.trim().length < 10) {
      next.benefits = 'Either leave benefits blank or write at least 10 characters'
    }
    setErrors(next)
    return !Object.keys(next).length
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!validate()) {
      setMessage('Please fix the errors in the form before submitting.')
      return
    }
    const session = readLaravelSession()
    if (!session) {
      setMessage('Session data not found. Please log in again.')
      return
    }
    setSaving(true)
    setMessage(null)
    try {
      const data = new FormData()
      const role = roles.find((item) => item.id === form.title)
      const entries: Record<string, string> = {
        department_id: form.department, user_id: String(session.user_id), location: form.location,
        employment_type: form.employmentType, work_mode: form.workMode,
        title: role?.jobrole ?? form.title,
        /*
         * SEND THE ROLE ID, NOT ONLY ITS NAME.
         *
         * `form.title` already holds the s_user_jobrole row id - the dropdown
         * above is built from that table - and this threw it away, sending
         * only the name and leaving the backend to guess which role was meant.
         * It guessed against the global catalogue, so a role authored in the
         * Capability Library resolved to nothing and the posting was stored
         * with jobrole_id NULL, which is what stops it being assessable.
         *
         * Empty string when the title was typed free-hand rather than picked;
         * the controller uses filled(), so '' falls back to resolving by name.
         */
        jobrole_id: role ? String(role.id) : '',
        // A blank clears the manager; an id must be a person of this organisation (the server answers 422 otherwise).
        hiring_manager_id: form.reportingManager,
        experience: form.experienceRequired, education: form.educationRequirement,
        priority_level: form.urgency, positions: form.numberOfPositions,
        min_salary: form.salaryRangeMin, max_salary: form.salaryRangeMax,
        // Empty string, not null: this becomes FormData, which takes no nulls.
        // The controller uses $request->filled(), so '' is stored as NULL.
        start_date: toDateKey(form.openingDate),
        deadline: toDateKey(form.applicationDeadline), skills: selectedSkills.join(', '),
        certifications: form.certifications, benefits: form.benefits,
        description: form.jobDescription,
      }
      // 'Requested' is set only by the approval chain: a client never sends it, and it is not sent back unchanged either.
      if (form.status !== 'requested') entries.status = form.status
      /*
       * The grade and the designation (finish run D4): codes, only where the form drew the boxes (an organisation with no ladder saves a posting exactly as before), and only when
       * they say something new. A NEW posting sends the ones that were chosen; an EDIT sends one only when it changed, and an empty string when the person cleared it, which is how the
       * server is told to clear it. A saved code the person did not touch is not sent back: the server leaves what a request does not mention alone.
       */
      if (ladder.length > 0) {
        if (form.gradeId !== (editingJob?.grade_id ?? '')) entries.grade_id = form.gradeId
        if (form.designationId !== (editingJob?.designation_id ?? '')) entries.designation_id = form.designationId
      }
      Object.entries(entries).forEach(([key, value]) => data.set(key, value))
      if (editingJob) await recruitmentService.updateJobForm(editingJob.id, data)
      else await recruitmentService.createJobForm(data)
      await onSaved()
      onClose()
    } catch (cause) {
      const raw = cause instanceof Error ? cause.message : `Failed to ${editingJob ? 'update' : 'create'} job posting`
      if (/reporting manager/i.test(raw)) setErrors((current) => ({ ...current, reportingManager: raw }))
      // The server's sentences for a code that is not in this organisation's ladder: "Grade not found in this organisation." and "Designation not found in this organisation."
      if (/^grade not found/i.test(raw)) setErrors((current) => ({ ...current, gradeId: raw }))
      if (/^designation not found/i.test(raw)) setErrors((current) => ({ ...current, designationId: raw }))
      setMessage(raw.includes('No talent records found for this department')
        ? "Department validation failed. The selected department doesn't have any talent records. Please contact support."
        : raw)
    } finally {
      setSaving(false)
    }
  }

  /*
   * OPTIONAL IS THE DEFAULT.
   *
   * Every field rendered through here used to carry a red asterisk, and after
   * validate() was relaxed that asterisk would have been a lie on sixteen of
   * seventeen fields. Flipping the default is one change that cannot miss a
   * call site, where editing each one could - only `title` now opts back in,
   * and it is the single field the database itself insists on.
   */
  /** The one field the column itself requires - NOT NULL, no default. */
  const fieldRequired = (key: keyof FormValues, label: string, node: React.ReactNode, full = false) =>
    field(key, label, node, full, false)

  const field = (
    key: keyof FormValues,
    label: string,
    node: React.ReactNode,
    full = false,
    optional: boolean | null = true,
  ) => (
    <div className={`space-y-2 ${full ? 'sm:col-span-2' : ''}`}>
      <label htmlFor={`jp-${key}`} className="text-sm font-medium">
        {label}
        {optional === null ? null : optional
          ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
          : <span className="ml-1 text-destructive">*</span>}
      </label>
      {node}
      {errors[key] && <p className="text-sm font-medium text-destructive">{errors[key]}</p>}
    </div>
  )

  const statusRequested = form.status === 'requested'

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      {message && <div role="alert" className="rounded-lg border border-destructive/30 bg-card p-3 text-sm text-foreground">{message}</div>}
      <fieldset disabled={readOnly || saving} className="grid gap-4 sm:grid-cols-2">
        {field('department', 'Department', <Select id="jp-department" value={form.department} onChange={(value) => change('department', value)} placeholder={loadingDepartments ? 'Loading departments...' : 'Select department'} options={departments.map((item) => ({ label: item.department, value: item.id }))} />)}
        {fieldRequired('title', 'Job Title', <Select id="jp-title" value={form.title} onChange={(value) => change('title', value)} disabled={!form.department} placeholder={loadingRoles ? 'Loading job roles...' : 'Select job title'} options={roles.map((item) => ({ label: item.jobrole, value: item.id }))} />)}
        {/*
          * ADDS A ROLE WITHOUT DESTROYING THIS FORM.
          *
          * It used to call onClose() and push `/content/Jobrole-library` - a
          * leftover Laravel-blade path with no Next route, so it 404'd. And it
          * sits between Job Title and Location, so a user fourteen fields in
          * lost all of them to reach a broken page.
          *
          * A new tab is the honest interaction for "I need something that isn't
          * in this dropdown": the half-written posting is still here when they
          * come back. Re-picking the department reloads the role list.
          */}
        <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.open(resolveAccessLink(CAPABILITY_LIBRARY_ACCESS_LINK), '_blank', 'noopener')}
          >
            Add New Job Role
          </Button>
          <span className="text-xs text-muted-foreground">
            Opens in a new tab — this posting is kept. Re-select the department to pick up a new role.
          </span>
        </div>
        {field('location', 'Location', locations.length > 0 ? (
          <div className="space-y-2">
            <Select
              id="jp-location"
              value={locationChoice}
              onChange={(value) => {
                setLocationChoice(value)
                if (value === CUSTOM_LOCATION) change('location', '')
                else change('location', locations.find((item) => String(item.id) === value)?.name ?? '')
              }}
              placeholder="Select a centre or custom location"
              options={[
                ...locations.map((item) => ({ label: item.name, value: String(item.id) })),
                { label: 'Custom location', value: CUSTOM_LOCATION },
              ]}
            />
            {locationChoice === CUSTOM_LOCATION && (
              <Input aria-label="Custom location" value={form.location} onChange={(e) => change('location', e.target.value)} placeholder="Enter location or remote arrangement" />
            )}
          </div>
        ) : (
          <Input id="jp-location" value={form.location} onChange={(e) => change('location', e.target.value)} placeholder="Enter location or remote arrangement" />
        ))}
        {field('employmentType', 'Employment Type', <Select id="jp-employmentType" value={form.employmentType} onChange={(v) => change('employmentType', v)} placeholder="Select employment type" options={asOptions(EMPLOYMENT_TYPES)} />)}
        {/* WHERE the work happens, which the contract type does not say. Kept a
            separate field so "Remote internship" is expressible - folding it
            into Employment Type would have made one of the two unaskable. */}
        {field('workMode', 'Work Mode', <Select id="jp-workMode" value={form.workMode} onChange={(v) => change('workMode', v)} placeholder="Select work mode" options={asOptions(WORK_MODES)} />, false, true)}
        {field('experienceRequired', 'Experience Required', <Select id="jp-experienceRequired" value={form.experienceRequired} onChange={(v) => change('experienceRequired', v)} placeholder="Select experience level" options={asOptions(EXPERIENCE_LEVELS)} />)}
        {field('educationRequirement', 'Education Requirement', <Select id="jp-educationRequirement" value={form.educationRequirement} onChange={(v) => change('educationRequirement', v)} placeholder="Select education level" options={asOptions(EDUCATION_LEVELS)} />)}
        {/* All four words the requisition list can show, including Critical. */}
        {field('urgency', 'Priority Level', <Select id="jp-urgency" value={form.urgency} onChange={(v) => change('urgency', v)} placeholder="Select priority" options={PRIORITY_LEVELS.map((v) => ({ label: v, value: v }))} />)}
        {/* The grade and the designation the hire is for, from the organisation's own ladder (finish run D4). Both optional and empty by default; not drawn at all while the
            organisation has no ladder, so the form is then exactly what it was. A designation is offered only for a step that has one. */}
        {ladder.length > 0 && field('gradeId', 'Grade', <Select id="jp-gradeId" value={form.gradeId} onChange={chooseGrade} placeholder="Select grade" options={[{ label: 'No grade', value: '' }, ...ladder.map((step) => ({ label: step.grade, value: step.code }))]} />)}
        {ladder.length > 0 && field('designationId', 'Designation', <Select id="jp-designationId" value={form.designationId} onChange={chooseDesignation} placeholder="Select designation" options={[{ label: 'No designation', value: '' }, ...ladder.flatMap((step) => (step.designation ? [{ label: step.designation, value: step.code }] : []))]} />)}
        {/* WHO THE HIRE WILL REPORT TO. Chosen from the organisation's people, saved
            as hiring_manager_id, and used as the default Report manager when an offer
            is made against this posting. */}
        {field('reportingManager', 'Reporting manager', <Select id="jp-reportingManager" value={form.reportingManager} onChange={(v) => change('reportingManager', v)} placeholder={loadingDepartments ? 'Loading people...' : 'Select reporting manager'} options={[{ label: 'No reporting manager', value: '' }, ...managers]} />)}
        {field('numberOfPositions', 'Number of Positions', <Input id="jp-numberOfPositions" type="number" min={1} value={form.numberOfPositions} onChange={(e) => change('numberOfPositions', e.target.value)} />)}
        {field('salaryRangeMin', 'Minimum Salary', <Input id="jp-salaryRangeMin" type="number" min={0} placeholder="e.g., 80000" value={form.salaryRangeMin} onChange={(e) => change('salaryRangeMin', e.target.value)} />)}
        {field('salaryRangeMax', 'Maximum Salary', <Input id="jp-salaryRangeMax" type="number" min={0} placeholder="e.g., 120000" value={form.salaryRangeMax} onChange={(e) => change('salaryRangeMax', e.target.value)} />)}
        {/* The application WINDOW. The detail sheet has rendered an "Opening
            Date" against a column that did not exist for as long as it has
            existed, so the field was permanently blank and neither form could
            offer it. Left blank the role is open as soon as it is published;
            dated in the future it stays off the public careers page until then,
            while HR still sees it here. */}
        {field('openingDate', 'Applications Open', <DatePicker id="jp-openingDate" value={toDateKey(form.openingDate) || undefined} onChange={(date) => change('openingDate', toDateKey(date as Date | string | undefined))} placeholder="Pick a date" />, false, true)}
        {field('applicationDeadline', 'Application Deadline', <DatePicker id="jp-applicationDeadline" value={toDateKey(form.applicationDeadline) || undefined} onChange={(date) => change('applicationDeadline', toDateKey(date as Date | string | undefined))} placeholder="Pick a date" />)}
        {/* Draft, Active, Inactive and Closed. A stored 'Requested' means the approval
            chain still holds the posting: it is shown, and it cannot be changed here. */}
        {field('status', 'Publication status', statusRequested ? (
          <div id="jp-status" className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{POSTING_STATUS_LABELS.requested}</Badge>
            <span className="text-xs text-muted-foreground">Set by the approval process. It changes when the approvers decide.</span>
          </div>
        ) : (
          <Select id="jp-status" value={form.status} onChange={(v) => change('status', v)} options={editingJob ? POSTING_STATUS_OPTIONS : CREATE_STATUS_OPTIONS} />
        ), false, null)}
        {field('skillsRequired', 'Required Skills', <div className="space-y-3">
          {!!selectedSkills.length && <div className="flex flex-wrap gap-2 rounded-md border bg-muted/30 p-3">{selectedSkills.map((skill) => <Badge key={skill} variant="secondary">{skill}<button type="button" aria-label={`Remove ${skill}`} onClick={() => { const next = selectedSkills.filter((item) => item !== skill); setSelectedSkills(next); setForm((current) => ({ ...current, skillsRequired: next.join(', ') })) }}><X className="ml-1 size-3" /></button></Badge>)}</div>}
          {/* The role's own skills are offered first because they are the
              likely answer, then everything else this organisation has - so a
              skill added to the library is reachable even before anyone has
              mapped it to a role. Duplicates are removed by name. */}
          <Select
            id="jp-skillsRequired"
            placeholder={loadingSkills ? 'Loading skills...' : 'Select a skill to add'}
            options={(() => {
              const taken = new Set(selectedSkills.map((skill) => skill.toLowerCase()))
              const seen = new Set<string>()
              const options: { label: string; value: string }[] = []

              for (const group of [roleSkills, librarySkills]) {
                for (const item of group) {
                  const key = item.SkillName.toLowerCase()
                  if (taken.has(key) || seen.has(key)) continue
                  seen.add(key)
                  options.push({ label: item.SkillName, value: item.SkillName })
                }
              }

              return options
            })()}
            onChange={(skill) => { const next = [...selectedSkills, skill]; setSelectedSkills(next); change('skillsRequired', next.join(', ')) }}
          />
          {!loadingSkills && roleSkills.length === 0 && librarySkills.length > 0 && (
            <p className="text-xs text-muted-foreground">
              This role has no skills mapped to it yet, so the list shows your organisation&rsquo;s
              whole skill library.
            </p>
          )}
        </div>, true)}
        <div className="space-y-2 sm:col-span-2"><label htmlFor="jp-certifications" className="text-sm font-medium">Certifications</label><Input id="jp-certifications" value={form.certifications} onChange={(e) => change('certifications', e.target.value)} placeholder="Enter required certifications" /></div>
        {field('jobDescription', 'Job Description', <div><Textarea id="jp-jobDescription" rows={8} maxLength={5000} value={form.jobDescription} onChange={(e) => change('jobDescription', e.target.value)} placeholder="Describe responsibilities and requirements" /><p className="mt-1 text-right text-xs text-muted-foreground">{form.jobDescription.length}/5000 characters</p></div>, true)}
        {field('benefits', 'Benefits', <Textarea id="jp-benefits" rows={4} value={form.benefits} onChange={(e) => change('benefits', e.target.value)} placeholder="Describe compensation and benefits, or leave blank" />, true, true)}
      </fieldset>
      <div className="flex justify-end gap-3 border-t pt-5">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        {!readOnly && <Button type="submit" disabled={saving}>{saving ? 'Saving…' : editingJob ? 'Update Job Posting' : 'Create Job Posting'}</Button>}
      </div>
    </form>
  )
}
