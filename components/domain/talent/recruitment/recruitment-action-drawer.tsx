'use client'

import { useEffect, useRef, useState } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { isOpenJobPosting, recruitmentService } from '@/services/talent'
import { mapProfileNameToRole, readLaravelSession } from '@/lib/laravel-session'
import { Badge } from '@/components/ui/badge'
import { Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { canProgressCandidate, type Candidate, type JobOpening } from './recruitment-data'
import type { InterviewApi, InterviewPanelApi, JobPostingApi, OfferTemplateApi, TalentOfferApi } from '@/types/recruitment'
import { JobPostingForm } from './job-posting-form'
import { CandidateApplicationForm } from './candidate-application-form'
import { isHrAdmin } from '@/types/role'
import { PosterMenu } from './poster-menu'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link'
import { answersNotice } from '@/lib/fields/answers-notice'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { POSTING_STATUS_LABELS, normalisePostingStatus } from '@/lib/recruitment-vocabulary'
import {
  UNKNOWN, digitsOnly, formatAmount, formatDay, resolvePerson, seedSalary, toDateKey, type PeopleById,
} from './recruitment-format'

export type RecruitmentAction = 'job' | 'job-edit' | 'job-view' | 'candidate' | 'interview' | 'interview-edit' | 'offer' | 'offer-view'

interface Props {
  action: RecruitmentAction | null
  jobs: JobOpening[]
  /** The full posting rows, for the one thing JobOpening leaves out: who the job's hire reports to. */
  jobRecords?: JobPostingApi[]
  candidates: Candidate[]
  /** Names by user id, from the screen's own data, so a report manager is shown as a person and never as a number. */
  peopleById?: PeopleById
  selectedJob?: JobPostingApi | null
  selectedInterview?: InterviewApi | null
  selectedOffer?: TalentOfferApi | null
  preselectedCandidate?: Candidate | null
  onClose: () => void
  onSaved: () => Promise<void> | void
  onEditJob?: () => void
}

function DetailField({ label, value }: { label: string; value?: string | number | null }) {
  return <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="whitespace-pre-wrap text-sm font-medium text-foreground">{value == null || value === '' ? '—' : String(value)}</p></div>
}

/** A form field with a label that stays on screen. A placeholder is not a label: it disappears the moment someone types, and says nothing to a screen reader. */
function Field({ id, label, className, hint, children }: { id: string; label: string; className?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function JobOpeningDetails({ job, departmentName, managerName, canEdit, onEdit }: { job: JobPostingApi; departmentName: string; managerName: string; canEdit: boolean; onEdit?: () => void }) {
  const status = isOpenJobPosting(job) ? 'Open' : 'Closed'
  const stored = normalisePostingStatus(job.status)
  const closingDate = job.deadline ?? job.end_date
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-muted/20 p-4">
      <div>
        <h3 className="text-lg font-bold">{job.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{departmentName} · {job.location}</p>
        {/* The grade and the designation the hire is for (finish run D4), in the words of the organisation's own ladder: one plain line each, and nothing at all when the posting has none. */}
        {job.grade_name && <p className="text-sm text-muted-foreground">Grade: {job.grade_name}</p>}
        {job.designation_name && <p className="text-sm text-muted-foreground">Designation: {job.designation_name}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={status === 'Open' ? 'default' : 'secondary'}>{status}</Badge>
        {stored && stored !== 'active' && <Badge variant="secondary">{POSTING_STATUS_LABELS[stored]}</Badge>}
        <Badge variant="outline">{job.employment_type}</Badge>
        {job.priority_level && <Badge variant="outline">{job.priority_level} priority</Badge>}
        {canEdit && onEdit && <Button size="sm" onClick={onEdit}><Pencil className="size-4" />Edit</Button>}
        {/* Beside Edit, because "we just opened this role" and "advertise it"
            are the same moment. Renders nothing when the organisation has no
            careers page to link to. */}
        <PosterMenu ids={[Number(job.id)]} published={status === 'Open'} />
      </div>
    </div>
    <section className="rounded-xl border p-4"><h4 className="mb-4 font-semibold">Job Information</h4><div className="grid gap-5 sm:grid-cols-2"><DetailField label="Department" value={departmentName} /><DetailField label="Location" value={job.location} /><DetailField label="Employment Type" value={job.employment_type} /><DetailField label="Number of Positions" value={job.positions} /><DetailField label="Reporting manager" value={managerName} /><DetailField label="Experience" value={job.experience} /><DetailField label="Education" value={job.education} /></div></section>
    <section className="rounded-xl border p-4"><h4 className="mb-4 font-semibold">Requirements</h4><div className="grid gap-5 sm:grid-cols-2"><DetailField label="Skills" value={job.skills} /><DetailField label="Certifications" value={job.certifications} /><div className="sm:col-span-2"><DetailField label="Job Description" value={job.description} /></div></div></section>
    <section className="rounded-xl border p-4"><h4 className="mb-4 font-semibold">Salary & Benefits</h4><div className="grid gap-5 sm:grid-cols-2"><DetailField label="Minimum Salary" value={job.min_salary} /><DetailField label="Maximum Salary" value={job.max_salary} /><div className="sm:col-span-2"><DetailField label="Benefits" value={job.benefits} /></div></div></section>
    <section className="rounded-xl border p-4"><h4 className="mb-4 font-semibold">Application Details</h4><div className="grid gap-5 sm:grid-cols-2"><DetailField label="Opening Date" value={job.start_date} /><DetailField label="Closing Date" value={closingDate} /><DetailField label="Created On" value={job.created_at} /><DetailField label="Last Updated" value={job.updated_at} /></div></section>
  </div>
}

/**
 * The offer form's starting values, from the candidate the drawer was opened for.
 *
 * ── WHY THIS IS A SEPARATE FUNCTION ─────────────────────────────────────────
 *
 * Every value here came from a field already in memory - the drawer receives the
 * whole `candidates` and `jobs` arrays - and HR was retyping them. The interview
 * branch has seeded from `preselectedCandidate` all along; the offer branch never
 * did.
 *
 * It lives outside the component so it can be asserted against directly. The
 * behaviour worth protecting is not "some fields get filled" but the em-dash
 * guard below, which is invisible in a screenshot and wrong in the database.
 *
 * Everything it returns stays editable. `reportmanager` is deliberately NOT set
 * here: the drawer fills it from the chosen JOB's hiring manager
 * (talent_job_postings.hiring_manager_id, "Reporting manager" on the posting)
 * when HR has not picked one, because only the job - not the candidate - knows
 * who the hire reports to. `created_by` is not that person: it is whoever raised
 * the requisition, and the backend uses it as the offer letter's SIGNER.
 */
export function buildOfferDefaults(
  candidate: Candidate,
  jobs: JobOpening[],
  today: Date = new Date(),
): Record<string, string> {
  // The candidate's own job id when the mapper provided one (kanban does, the
  // plain list does not), else the same title match the interview branch uses.
  const matchingJob = candidate.jobId
    ?? jobs.find((job) => job.title === candidate.jobOpening)?.id

  /*
   * `expectedCtc` is the STRING '—' when the candidate stated no expectation -
   * use-recruitment.ts maps null to that em dash for display. Seeding it blindly
   * would put a dash in the salary field and post it as the offered salary. Older
   * applications also hold free text ("₹80,000 - ₹100,000"): only one plain
   * number is carried over, a range is left for HR to decide.
   */
  const salary = seedSalary(candidate.expectedCtc)

  return {
    application_id: candidate.id,
    job_id: matchingJob ? String(matchingJob) : '',
    salary,
    // A DEFAULT, not a claim: four weeks out is a normal notice period and HR
    // changes it. Editable precisely because it is a guess.
    start_date: toDateKey(new Date(today.getTime() + 28 * 86_400_000)),
  }
}

const DESCRIPTIONS: Partial<Record<RecruitmentAction, string>> = {
  job: 'Describe the role and who it reports to. Only the job title is required.',
  'job-edit': 'Change the posting. Only the job title is required.',
  'job-view': 'The posting as it is published.',
  candidate: 'Enter an applicant on their behalf. The details below are the applicant’s, not yours.',
  interview: 'Pick the candidate, the day and the interview panel.',
  'interview-edit': 'Change the day, time or panel. The interview keeps its current status.',
  offer: 'Offers start as a draft. The candidate sees nothing until you send the link or the offer is approved.',
  'offer-view': 'The offer as it was made.',
}

export function RecruitmentActionDrawer({ action, jobs, jobRecords = [], candidates, peopleById = {}, selectedJob, selectedInterview, selectedOffer, preselectedCandidate, onClose, onSaved, onEditJob }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const valuesRef = useRef<Record<string, string>>({})
  const [panels, setPanels] = useState<InterviewPanelApi[]>([])
  const [templates, setTemplates] = useState<OfferTemplateApi[]>([])
  /**
   * Employees for the Report manager picker.
   *
   * The field used to be a free-text box asking HR to type a raw numeric user id,
   * which is both hard to get right and impossible to verify on screen.
   */
  const [employees, setEmployees] = useState<{ label: string; value: string }[]>([])
  const [canEditJob, setCanEditJob] = useState(false)
  // Said when an interview was made but its custom fields were not kept (the server says so in its reply): the drawer stays open on it rather than closing over the loss.
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  // The organisation's own questions on the interview branch only (Schedule interview / Reschedule interview); the other actions have their own records.
  const isInterview = action === 'interview' || action === 'interview-edit'
  const interviewId = action === 'interview-edit' && selectedInterview ? Number(selectedInterview.id) : null
  const custom = useCustomFields({
    entity: 'talent_interview_schedules',
    surface: action === 'interview-edit' ? 'edit' : 'create',
    recordId: interviewId && Number.isFinite(interviewId) ? interviewId : null,
    enabled: isInterview,
  })

  const set = (key: string, value: string) => {
    const next = { ...valuesRef.current, [key]: value }
    valuesRef.current = next
    setValues(next)
  }
  const replaceValues = (next: Record<string, string>) => {
    valuesRef.current = next
    setValues(next)
  }

  /**
   * WHO THE HIRE REPORTS TO, from the job the offer is for.
   *
   * Used only while HR has not chosen: `values.reportmanager` is undefined until
   * they touch the field, and an explicit "none" is '' (not undefined), so a choice
   * - including choosing nobody - is never overwritten by the job's manager.
   */
  const offerJob = jobRecords.find((job) => String(job.id) === values.job_id)
  const jobManagerId = offerJob?.hiring_manager_id == null ? '' : String(offerJob.hiring_manager_id)
  const reportManager = values.reportmanager ?? jobManagerId
  const managerOptions = reportManager && !employees.some((person) => person.value === reportManager) && peopleById[reportManager]
    ? [{ label: peopleById[reportManager], value: reportManager }, ...employees]
    : employees

  useEffect(() => {
    if (!action) return
    queueMicrotask(() => {
      /*
       * CLEAR FIRST. `values` is shared by all six drawer actions and used to be
       * reset only AFTER a successful save, so opening job-view or job-edit
       * (which stuff the whole job row into it, below) and then opening Create
       * Offer started the offer form with the JOB's start_date and benefits
       * already filled in.
       *
       * That was survivable while the offer form was blank - HR could see the
       * stray values were not theirs. It stops being survivable now that the
       * offer form legitimately pre-fills, because a wrong value inherited from
       * another form is indistinguishable from one we put there on purpose.
       */
      replaceValues({})
      setSavedNotice(null)
      setError(null)

      if (action === 'interview' || action === 'interview-edit') void recruitmentService.getPanels().then(setPanels)
      if (action === 'interview' && preselectedCandidate) {
        const matchingJob = preselectedCandidate.jobId
          ?? jobs.find((job) => job.title === preselectedCandidate.jobOpening)?.id
        replaceValues({
          applicant_id: preselectedCandidate.id,
          job_id: matchingJob ?? '',
        })
      }

      if (action === 'offer') {
        void recruitmentService.getTemplates().then(setTemplates)
        void recruitmentService.getEmployeeOptions().then((res) => {
          setEmployees(
            (res.data ?? []).map((person) => {
              // The endpoint returns either a composed `name` or the parts.
              const name = person.name
                ?? [person.first_name, person.last_name].filter(Boolean).join(' ')
              return {
                label: person.employee_no ? `${name} (${person.employee_no})` : name,
                value: String(person.id),
              }
            }),
          )
        })

        if (preselectedCandidate) {
          replaceValues(buildOfferDefaults(preselectedCandidate, jobs))
        }
      }

      if (action === 'interview-edit' && selectedInterview) {
        replaceValues(Object.fromEntries(Object.entries(selectedInterview).map(([key, value]) => [key, value == null ? '' : String(value)])))
      }
    })
  }, [action, jobs, preselectedCandidate, selectedInterview])

  useEffect(() => {
    const role = mapProfileNameToRole(readLaravelSession()?.user_profile_name)
    queueMicrotask(() => setCanEditJob(isHrAdmin(role)))
  }, [])

  /*
   * ONLY THE TWO FORMS THIS DRAWER OWNS LIVE HERE.
   *
   * The job posting and the candidate application are their own components with
   * their own Save buttons (the footer below is hidden for them); this function
   * used to carry a second, unreachable copy of both, including a payload that
   * hard-coded status 'active'. It is gone so there is one place each is saved.
   */
  async function submit() {
    if (!action) return
    setSaving(true)
    setError(null)
    try {
      if (action === 'interview' || action === 'interview-edit') {
        const formValues = valuesRef.current
        const applicantId = formValues.applicant_id || preselectedCandidate?.id || ''
        const jobId = formValues.job_id
          || preselectedCandidate?.jobId
          || jobs.find((job) => job.title === preselectedCandidate?.jobOpening)?.id
          || ''
        const required = [
          ['Job', jobId],
          ['Candidate', applicantId],
          ['Date', formValues.interview_date],
          ['Time', formValues.time],
          ['Duration', formValues.duration],
          ['Location', formValues.location?.trim()],
          ['Interview panel', formValues.panel_id],
        ] as const
        const missing = required.filter(([, value]) => !value).map(([label]) => label)
        if (missing.length) {
          throw new Error(`Please select or enter: ${missing.join(', ')}.`)
        }
        if (!(Number(formValues.duration) > 0)) throw new Error('Duration must be a number of minutes, above zero.')
        if ((formValues.meeting_link ?? '').trim() !== '' && !/^https?:\/\/\S+$/i.test((formValues.meeting_link ?? '').trim())) throw new Error('The meeting link must be a web address that starts with http:// or https://.')
        const candidate = candidates.find((item) => item.id === applicantId)
        if (candidate && !canProgressCandidate(candidate)) {
          throw new Error('An interview cannot be scheduled after an offer has been sent or the candidate has been hired.')
        }
        const selectedPanel = panels.find((panel) => String(panel.id) === formValues.panel_id)
        const rawInterviewers = selectedPanel?.available_interviewers
        let interviewerIds: Array<string | number> = []
        if (Array.isArray(rawInterviewers)) interviewerIds = rawInterviewers
        else if (rawInterviewers) {
          try {
            const parsed = JSON.parse(rawInterviewers)
            interviewerIds = Array.isArray(parsed) ? parsed : []
          } catch {
            interviewerIds = rawInterviewers.split(',').map((id) => id.trim()).filter(Boolean)
          }
        }
        if (!interviewerIds.length) throw new Error('The selected interview panel has no interviewers assigned.')
        if (!custom.validate()) throw new Error('Some additional details need attention.')
        const payload = {
          applicant_id: applicantId,
          job_id: jobId,
          interview_date: toDateKey(formValues.interview_date),
          time: formValues.time,
          duration: formValues.duration,
          location: formValues.location,
          // wave 2: how it is held, where to join (a web address) and what the panel is told. An empty one clears it; a server that does not know them ignores them.
          mode: formValues.mode ?? '',
          meeting_link: (formValues.meeting_link ?? '').trim(),
          instructions: (formValues.instructions ?? '').trim(),
          panel_id: formValues.panel_id,
          interviewer_id: interviewerIds,
          // A new interview starts Scheduled. Rescheduling one must NOT reset it: a completed or cancelled interview moved to a new day stays what it was.
          status: action === 'interview-edit' && selectedInterview?.status ? selectedInterview.status : 'Scheduled',
          additional_notes: formValues.notes ?? formValues.additional_notes,
          ...(Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}),
        }
        let notice = ''
        if (action === 'interview-edit' && selectedInterview) {
          notice = answersNotice(await recruitmentService.updateInterview(selectedInterview.id, payload))
        } else {
          notice = answersNotice(await recruitmentService.createInterview(payload))
          await recruitmentService.updateApplication(applicantId, { status: 'Interview Scheduled' })
        }
        if (notice) {
          // The interview exists, so refresh the list, but do not close: the person has to read that its answers were lost, and a second press of the button would schedule it twice.
          await onSaved()
          setSavedNotice(`The interview was saved.${notice}`)
          return
        }
      } else if (action === 'offer') {
        if (!values.application_id || !values.job_id || !values.salary || !values.start_date) {
          throw new Error('Candidate, job, salary, and joining date are required.')
        }
        if (!(Number(values.salary) > 0)) throw new Error('Salary must be a number above zero, in rupees per year.')
        const candidate = candidates.find((item) => item.id === values.application_id)
        const job = jobs.find((item) => item.id === values.job_id)
        await recruitmentService.createOffer({
          application_id: values.application_id,
          job_id: values.job_id,
          position: job?.title ?? '',
          candidateEmail: candidate?.email ?? '',
          salary: values.salary,
          start_date: toDateKey(values.start_date),
          template_id: values.template_id || null,
          reportmanager: reportManager,
          punchintime: values.punchintime,
          punchouttime: values.punchouttime,
          offerDetails: { responsibilities: values.responsibilities, benefits: values.benefits },
          notes: values.notes,
          status: 'draft',
        })
      }
      await onSaved()
      onClose()
      replaceValues({})
    } catch (cause) {
      if (isInterview) custom.applyServerErrors(cause instanceof Error ? cause : null)
      setError(cause instanceof Error ? cause.message : 'The operation could not be completed.')
    } finally {
      setSaving(false)
    }
  }

  const title = action === 'job' ? 'Create New Job Posting' : action === 'job-edit' ? `Edit Job Posting${selectedJob?.title ? `: ${selectedJob.title}` : ''}` : action === 'job-view' ? 'Job opening details' : action === 'candidate' ? `Candidate Apply${selectedJob?.title ? `: ${selectedJob.title}` : ''}` : action === 'interview' ? 'Schedule interview' : action === 'interview-edit' ? 'Reschedule interview' : action === 'offer-view' ? 'Offer details' : 'Create offer'
  const readOnly = action === 'job-view' || action === 'offer-view'

  // The names behind an offer's ids: the offer row may carry them, otherwise the lists this screen already holds do.
  const offerCandidateName = selectedOffer
    ? selectedOffer.candidate_name || candidates.find((item) => item.id === String(selectedOffer.application_id))?.name || UNKNOWN
    : UNKNOWN
  const offerJobTitle = selectedOffer
    ? selectedOffer.position || jobs.find((item) => item.id === String(selectedOffer.job_id))?.title || UNKNOWN
    : UNKNOWN
  const viewedJobDepartment = selectedJob
    ? selectedJob.department_name || jobs.find((item) => item.id === String(selectedJob.id))?.department || UNKNOWN
    : UNKNOWN

  return (
    <Sheet open={Boolean(action)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex h-full w-full flex-col overflow-hidden p-0 sm:max-w-2xl">
        <SheetHeader className="border-b p-6 pr-12">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{(action && DESCRIPTIONS[action]) ?? ''}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6">

        {(action === 'job' || action === 'job-edit') && (
          <JobPostingForm editingJob={selectedJob} onClose={onClose} onSaved={onSaved} />
        )}
        {action === 'job-view' && selectedJob && (
          <JobOpeningDetails
            job={selectedJob}
            departmentName={viewedJobDepartment}
            managerName={resolvePerson(selectedJob.hiring_manager_id, peopleById)}
            canEdit={canEditJob}
            onEdit={onEditJob}
          />
        )}

        {action === 'candidate' && <CandidateApplicationForm selectedJob={selectedJob} onClose={onClose} onSaved={onSaved} />}

        {(action === 'interview' || action === 'interview-edit') && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="iv-job" label="Job">
              <Select id="iv-job" value={values.job_id ?? ''} onChange={(value) => set('job_id', value)} options={[
                { label: 'Select job', value: '' }, ...jobs.map((job) => ({ label: job.title, value: job.id })),
              ]} />
            </Field>
            <Field id="iv-candidate" label="Candidate">
              <Select id="iv-candidate" value={values.applicant_id ?? ''} onChange={(value) => set('applicant_id', value)} options={[
                { label: 'Select candidate', value: '' }, ...candidates.filter(canProgressCandidate).map((candidate) => ({ label: candidate.name, value: candidate.id })),
              ]} />
            </Field>
            <Field id="iv-date" label="Date">
              <DatePicker id="iv-date" value={toDateKey(values.interview_date) || undefined} onChange={(date) => set('interview_date', toDateKey(date as Date | string | undefined))} placeholder="Pick a date" />
            </Field>
            <Field id="iv-time" label="Time">
              <Input id="iv-time" type="time" value={values.time ?? ''} onChange={(event) => set('time', event.target.value)} />
            </Field>
            <Field id="iv-duration" label="Duration (minutes)">
              <Input id="iv-duration" inputMode="numeric" autoComplete="off" placeholder="e.g. 45" value={values.duration ?? ''} onChange={(event) => set('duration', digitsOnly(event.target.value))} />
            </Field>
            <Field id="iv-panel" label="Interview panel">
              <Select id="iv-panel" value={values.panel_id ?? ''} onChange={(value) => set('panel_id', value)} options={[
                { label: 'Select panel', value: '' }, ...panels.filter((panel) => ['available', 'active'].includes(panel.status.toLowerCase())).map((panel) => ({ label: panel.panel_name, value: String(panel.id) })),
              ]} />
            </Field>
            <Field id="iv-location" label="Location" className="sm:col-span-2">
              <Input id="iv-location" maxLength={50} placeholder="Room or address" value={values.location ?? ''} onChange={(event) => set('location', event.target.value)} />
            </Field>
            <Field id="iv-mode" label="Mode">
              <Select id="iv-mode" value={values.mode ?? ''} onChange={(value) => set('mode', value)} options={[
                { label: 'Not set', value: '' }, { label: 'In person', value: 'in_person' }, { label: 'Video call', value: 'video' }, { label: 'Phone call', value: 'phone' },
              ]} />
            </Field>
            <Field id="iv-link" label="Meeting link">
              <Input id="iv-link" inputMode="url" autoComplete="off" placeholder="https://" value={values.meeting_link ?? ''} onChange={(event) => set('meeting_link', event.target.value)} />
            </Field>
            <Field id="iv-instructions" label="Instructions for the panel (shown to interviewers)" className="sm:col-span-2">
              <Textarea id="iv-instructions" rows={3} value={values.instructions ?? ''} onChange={(event) => set('instructions', event.target.value)} />
            </Field>
            <Field id="iv-notes" label="Notes (private to HR)" className="sm:col-span-2">
              <Textarea id="iv-notes" value={values.notes ?? values.additional_notes ?? ''} onChange={(event) => set('notes', event.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <CustomFieldsSection
                entity="talent_interview_schedules"
                surface={action === 'interview-edit' ? 'edit' : 'create'}
                recordId={interviewId && Number.isFinite(interviewId) ? interviewId : null}
                fields={custom.fields}
                values={custom.values}
                onChange={custom.setValues}
                errors={custom.errors}
              />
              {custom.canManage ? <ManageFieldsLink entity="talent_interview_schedules" surface={action === 'interview-edit' ? 'edit' : 'create'} className="mt-2" /> : null}
            </div>
          </div>
        )}

        {action === 'offer' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="of-candidate" label="Candidate">
              <Select id="of-candidate" value={values.application_id ?? ''} onChange={(value) => set('application_id', value)} options={[
                { label: 'Select candidate', value: '' }, ...candidates.filter((candidate) => candidate.stage !== 'Rejected').map((candidate) => ({ label: candidate.name, value: candidate.id })),
              ]} />
            </Field>
            <Field id="of-job" label="Job">
              <Select id="of-job" value={values.job_id ?? ''} onChange={(value) => set('job_id', value)} options={[
                { label: 'Select job', value: '' }, ...jobs.map((job) => ({ label: job.title, value: job.id })),
              ]} />
            </Field>
            <Field id="of-salary" label="Salary / CTC (₹ per year)" hint="Digits only.">
              <Input id="of-salary" inputMode="numeric" autoComplete="off" placeholder="e.g. 800000" value={values.salary ?? ''} onChange={(event) => set('salary', digitsOnly(event.target.value))} />
            </Field>
            <Field id="of-start" label="Joining date">
              <DatePicker id="of-start" value={toDateKey(values.start_date) || undefined} onChange={(date) => set('start_date', toDateKey(date as Date | string | undefined))} placeholder="Pick a date" />
            </Field>
            <Field id="of-template" label="Offer template">
              <Select id="of-template" value={values.template_id ?? ''} onChange={(value) => set('template_id', value)} options={[
                { label: 'Select template', value: '' }, ...templates.map((template) => ({ label: template.title, value: String(template.id) })),
              ]} />
            </Field>
            {/* Starts as the chosen JOB's reporting manager (set on the posting), and
                stays HR's to change - including to nobody. It is NOT the posting's
                creator: whoever raised the requisition is not necessarily who the hire
                reports to, and the backend uses created_by as the letter's signer. */}
            <Field id="of-manager" label="Report manager" hint={!values.reportmanager && jobManagerId ? 'Taken from the job. Change it if this hire reports to someone else.' : undefined}>
              <Select
                id="of-manager"
                value={reportManager}
                onChange={(value: string) => set('reportmanager', value)}
                options={[{ label: 'None selected', value: '' }, ...managerOptions]}
              />
            </Field>
            <Field id="of-punch-in" label="Work start time">
              <Input id="of-punch-in" type="time" value={values.punchintime ?? ''} onChange={(event) => set('punchintime', event.target.value)} />
            </Field>
            <Field id="of-punch-out" label="Work end time">
              <Input id="of-punch-out" type="time" value={values.punchouttime ?? ''} onChange={(event) => set('punchouttime', event.target.value)} />
            </Field>
            <Field id="of-responsibilities" label="Responsibilities" className="sm:col-span-2">
              <Textarea id="of-responsibilities" value={values.responsibilities ?? ''} onChange={(event) => set('responsibilities', event.target.value)} />
            </Field>
            <Field id="of-benefits" label="Benefits" className="sm:col-span-2">
              <Textarea id="of-benefits" value={values.benefits ?? ''} onChange={(event) => set('benefits', event.target.value)} />
            </Field>
            <Field id="of-notes" label="Offer notes" className="sm:col-span-2">
              <Textarea id="of-notes" value={values.notes ?? ''} onChange={(event) => set('notes', event.target.value)} />
            </Field>
          </div>
        )}

        {action === 'offer-view' && selectedOffer && (
          <div className="space-y-3">
            {[
              ['Candidate', offerCandidateName], ['Job title', offerJobTitle],
              ['Candidate email', selectedOffer.candidateEmail], ['Salary (₹ per year)', formatAmount(selectedOffer.salary)],
              ['Joining date', formatDay(selectedOffer.start_date)], ['Report manager', resolvePerson(selectedOffer.reportmanager, peopleById)],
              ['Status', selectedOffer.status],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex items-center justify-between gap-4 border-b py-2">
                <span className="text-sm font-medium text-muted-foreground">{label}</span>
                <span className="text-sm font-semibold text-right">{value == null || value === '' ? '—' : String(value)}</span>
              </div>
            ))}
            <Button variant="outline" className="w-full" onClick={() => window.open(recruitmentService.offerLetterUrl(selectedOffer.id), '_blank', 'noopener,noreferrer')}>Open offer letter</Button>
          </div>
        )}

        {error && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{error}</p>}
        {savedNotice && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{savedNotice}</p>}
        </div>
        {!['job', 'job-edit', 'job-view', 'candidate'].includes(action ?? '') && <SheetFooter className="border-t p-6">
          <Button variant="outline" onClick={onClose}>{savedNotice ? 'Close' : 'Cancel'}</Button>
          {!readOnly && !savedNotice && <Button disabled={saving || (isInterview && custom.loading)} onClick={() => void submit()}>{saving ? 'Saving…' : title}</Button>}
        </SheetFooter>}
      </SheetContent>
    </Sheet>
  )
}
