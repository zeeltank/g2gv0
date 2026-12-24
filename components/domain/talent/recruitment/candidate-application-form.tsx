'use client'

import { useEffect, useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { recruitmentService } from '@/services/talent'
import { ApiError } from '@/services/core'
import {
  CANDIDATE_EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVELS,
  asOptions,
} from '@/lib/recruitment-vocabulary'
import type { JobPostingApi } from '@/types/recruitment'
import { applicationNotice, digitsOnly, toDateKey, type ScreeningState } from './recruitment-format'

interface ApplicationValues {
  job_id: string
  first_name: string
  middle_name: string
  last_name: string
  email: string
  mobile: string
  current_location: string
  employment_type: string
  experience: string
  education: string
  expected_salary: string
  skills: string
  certifications: string
}
type ApplicationErrors = Partial<Record<keyof ApplicationValues | 'resume', string>>

const initialValues: ApplicationValues = {
  job_id: '', first_name: '', middle_name: '', last_name: '', email: '', mobile: '',
  current_location: '', employment_type: '', experience: '', education: '',
  expected_salary: '', skills: '', certifications: '',
}

export function CandidateApplicationForm({
  selectedJob, onClose, onSaved,
}: {
  selectedJob?: JobPostingApi | null
  onClose: () => void
  onSaved: () => Promise<void> | void
}) {
  const [values, setValues] = useState<ApplicationValues>(() => ({
    ...initialValues,
    job_id: selectedJob ? String(selectedJob.id) : '',
  }))
  const [resume, setResume] = useState<File | null>(null)
  const [jobs, setJobs] = useState<JobPostingApi[]>([])
  const [loadingJobs, setLoadingJobs] = useState(true)
  const [jobsError, setJobsError] = useState<string | null>(null)
  const [errors, setErrors] = useState<ApplicationErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  /** Set once the application is saved: the form is then replaced by this answer, and Close is what closes it. */
  const [savedNotice, setSavedNotice] = useState<{ text: string; screening: ScreeningState } | null>(null)

  useEffect(() => {
    let cancelled = false
    recruitmentService.getOpenJobs()
      .then((rows) => {
        if (!cancelled) setJobs(rows)
      })
      .catch((cause) => {
        if (!cancelled) setJobsError(cause instanceof Error ? cause.message : 'Unable to load open job postings.')
      })
      .finally(() => {
        if (!cancelled) setLoadingJobs(false)
      })
    return () => { cancelled = true }
  }, [])

  /*
   * NOTHING IS PRE-FILLED FROM THE SIGNED-IN USER.
   *
   * This form is HR entering SOMEONE ELSE'S application. It used to start with the
   * signed-in user's own name, email and phone, so a recruiter who typed only a
   * resume and a job filed the application under themselves.
   */

  const change = (field: keyof ApplicationValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function validate() {
    const next: ApplicationErrors = {}
    const required: Array<keyof ApplicationValues> = [
      'job_id', 'first_name', 'last_name', 'email', 'mobile', 'current_location',
      'employment_type', 'experience', 'education', 'expected_salary', 'skills',
    ]
    required.forEach((field) => {
      if (!values[field].trim()) {
        next[field] = field === 'job_id'
          ? 'Job Opening is required'
          : `${field.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())} is required`
      }
    })
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) next.email = 'Please enter a valid email address.'
    // The expectation is a yearly amount in rupees: it seeds the salary of an offer, so it has to be one number.
    if (values.expected_salary.trim() && !(Number(values.expected_salary) > 0)) next.expected_salary = 'Enter the yearly amount in rupees, using digits only.'
    if (!resume) next.resume = 'Please upload your resume.'
    else if (!/\.(pdf|doc|docx)$/i.test(resume.name)) next.resume = 'Please upload a valid resume file (PDF, DOC, or DOCX).'
    else if (resume.size > 5 * 1024 * 1024) next.resume = 'Resume file size should be less than 5MB.'
    setErrors(next)
    return !Object.keys(next).length
  }

  async function screenApplication(applicationId: string | number, job: JobPostingApi) {
    const resumeText = [
      `Candidate Name: ${values.first_name} ${values.last_name}`,
      `Email: ${values.email}`, `Mobile: ${values.mobile}`,
      `Location: ${values.current_location}`, `Experience:\n${values.experience}`,
      `Education:\n${values.education}`, `Skills:\n${values.skills}`,
      `Certifications:\n${values.certifications || 'Not provided'}`,
    ].join('\n\n')
    const skills = (job.skills ?? '').split(',').map((skill) => skill.trim()).filter(Boolean)
    const response = await fetch('/api/screenCandidate', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resume: resumeText,
        jdData: {
          core_skills: skills,
        },
        candidateEmail: values.email,
        candidateName: `${values.first_name} ${values.last_name}`,
      }),
    })
    if (!response.ok) throw new Error('Candidate screening failed')
    const result = await response.json() as Record<string, unknown>
    const competencyMatch = Number(result.competency_match)
    const culturalFit = typeof result.cultural_fit === 'string' ? result.cultural_fit : null
    const predictedSuccess = typeof result.predicted_success === 'string' ? result.predicted_success : null
    const recommendation = typeof result.recommendation === 'string' ? result.recommendation : null
    if (!Number.isFinite(competencyMatch) || !culturalFit || !predictedSuccess || !recommendation) {
      throw new Error('The screening provider returned an incomplete result. No screening was recorded.')
    }
    await recruitmentService.storeScreeningResult({
      candidate_id: applicationId,
      competency_match: competencyMatch,
      cultural_fit: culturalFit,
      predicted_success: predictedSuccess,
      overall_fit_score: competencyMatch,
      ranking_score: Math.round(competencyMatch * 0.95),
      skill_gaps: result.skill_gaps ?? [],
      strengths: result.strengths ?? [],
      skill_match_details: result.skill_match_details ?? [],
      recommendation,
      deepseek_analysis: {
        summary: typeof result.summary === 'string' ? result.summary : null,
        reasoning: `Candidate shows ${competencyMatch}% competency match with ${culturalFit} cultural fit.`,
      },
    })
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!validate() || !resume) {
      setMessage('Please fix the errors in the form before submitting.')
      return
    }
    setSubmitting(true)
    setMessage(null)
    try {
      const data = new FormData()
      Object.entries(values).forEach(([key, value]) => data.set(key, value))
      data.set('resume_path', resume)
      // The viewer's own day: toISOString() is the UTC day, which is already yesterday in the morning in India.
      data.set('applied_date', toDateKey(new Date()))
      data.set('status', 'Pending Review')
      const result = await recruitmentService.createApplication(data)
      if ((result.status === 0 || result.status === false) && !result.success) {
        throw new Error(result.message || 'Application submission failed.')
      }
      const application = result.data
      const job = jobs.find((item) => String(item.id) === values.job_id)
        ?? (selectedJob && String(selectedJob.id) === values.job_id ? selectedJob : undefined)
      // The screening runs beside the refresh and does not hold the form: its outcome is added to the answer below when it arrives.
      const ended: { state: ScreeningState | null } = { state: null }
      if (application?.id && job) {
        void screenApplication(application.id, job).then(
          () => 'ran' as const,
          (cause: unknown) => {
            console.warn('Screening failed but application was saved.', cause)
            return 'failed' as const
          },
        ).then((state) => {
          ended.state = state
          setSavedNotice((current) => (current ? { ...current, screening: state } : current))
        })
      } else {
        // No application id or no job to screen it against: nothing was screened, and the person is told so.
        ended.state = 'failed'
      }
      await onSaved()
      setSavedNotice({
        text: result.message || `The application for ${job?.title ?? 'the selected job'} was saved.`,
        screening: ended.state ?? 'running',
      })
    } catch (cause) {
      if (cause instanceof ApiError && cause.errors) {
        const serverErrors: ApplicationErrors = {}
        Object.entries(cause.errors).forEach(([field, messages]) => {
          const key = field === 'resume_path' ? 'resume' : field
          if (key in initialValues || key === 'resume') {
            serverErrors[key as keyof ApplicationErrors] = messages[0] ?? cause.message
          }
        })
        setErrors((current) => ({ ...current, ...serverErrors }))
      }
      setMessage(`Failed to submit application. ${cause instanceof Error ? cause.message : 'Unknown error'}`)
    } finally {
      setSubmitting(false)
    }
  }

  const field = (key: keyof ApplicationValues | 'resume', label: string, node: React.ReactNode, className = '') => (
    <div className={`space-y-2 ${className}`}>
      <label htmlFor={'ca-' + key} className="text-sm font-medium">{label}{key !== 'middle_name' && key !== 'certifications' ? ' *' : ''}</label>
      {node}
      {errors[key] && <p className="text-sm font-medium text-destructive">{errors[key]}</p>}
    </div>
  )

  if (savedNotice) {
    return (
      <div className="space-y-6">
        <p
          role={savedNotice.screening === 'failed' ? 'alert' : 'status'}
          className={savedNotice.screening === 'failed' ? 'rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive' : 'rounded-lg border border-border bg-muted/30 p-3 text-sm text-foreground'}
        >
          {applicationNotice(savedNotice.text, savedNotice.screening)}
        </p>
        <div className="flex justify-center border-t pt-5">
          <Button type="button" onClick={onClose}>Close</Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-6">
      {message && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</div>}
      {field('job_id', 'Job Opening', <div className="space-y-2">
        <Select
          id="ca-job_id"
          value={values.job_id}
          disabled={loadingJobs || Boolean(selectedJob) || (!loadingJobs && jobs.length === 0)}
          onChange={(value) => change('job_id', value)}
          placeholder={loadingJobs ? 'Loading open job openings…' : jobs.length ? 'Select job opening' : 'No open job openings available'}
          options={jobs.map((job) => ({ label: job.title, value: String(job.id) }))}
        />
        {jobsError && <p className="text-sm text-destructive">{jobsError}</p>}
        {!loadingJobs && !jobsError && jobs.length === 0 && <p className="text-sm text-muted-foreground">No open job openings available</p>}
      </div>)}
      <div className="grid gap-4 md:grid-cols-3">
        {field('first_name', 'First Name', <Input id="ca-first_name" value={values.first_name} onChange={(event) => change('first_name', event.target.value)} placeholder="John" />)}
        {field('middle_name', 'Middle Name', <Input id="ca-middle_name" value={values.middle_name} onChange={(event) => change('middle_name', event.target.value)} placeholder="Michael" />)}
        {field('last_name', 'Last Name', <Input id="ca-last_name" value={values.last_name} onChange={(event) => change('last_name', event.target.value)} placeholder="Doe" />)}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {field('email', 'Email', <Input id="ca-email" type="email" value={values.email} onChange={(event) => change('email', event.target.value)} placeholder="john.doe@example.com" />)}
        {field('mobile', 'Mobile', <Input id="ca-mobile" value={values.mobile} onChange={(event) => change('mobile', event.target.value)} placeholder="+1 (555) 123-4567" />)}
      </div>
      {field('current_location', 'Preferred Location', <Input id="ca-current_location" value={values.current_location} onChange={(event) => change('current_location', event.target.value)} placeholder="Surat, Mumbai" />)}
      <div className="grid gap-4 md:grid-cols-2">
        {field('employment_type', 'Employment Type', <Select id="ca-employment_type" value={values.employment_type} onChange={(value) => change('employment_type', value)} placeholder="Select employment type" options={asOptions(EMPLOYMENT_TYPES)} />)}
        {field('experience', 'Experience', <Select id="ca-experience" value={values.experience} onChange={(value) => change('experience', value)} placeholder="Select experience level" options={asOptions(EXPERIENCE_LEVELS)} />)}
      </div>
      {field('education', 'Education', <Select id="ca-education" value={values.education} onChange={(value) => change('education', value)} placeholder="Select education level" options={asOptions(CANDIDATE_EDUCATION_LEVELS)} />)}
      {field('expected_salary', 'Expected salary (₹ per year)', <Input id="ca-expected_salary" inputMode="numeric" autoComplete="off" value={values.expected_salary} onChange={(event) => change('expected_salary', digitsOnly(event.target.value))} placeholder="e.g. 800000" />)}
      {field('skills', 'Skills', <><Input id="ca-skills" value={values.skills} onChange={(event) => change('skills', event.target.value)} placeholder="JavaScript, React, Node.js, Python" /><p className="text-xs text-muted-foreground">List your key skills separated by commas</p></>)}
      {field('certifications', 'Certifications', <><Input id="ca-certifications" value={values.certifications} onChange={(event) => change('certifications', event.target.value)} placeholder="AWS Certified, PMP, Scrum Master" /><p className="text-xs text-muted-foreground">List any relevant certifications</p></>)}
      {field('resume', 'Resume', <><div className="flex items-center gap-2"><Input id="ca-resume" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => { setResume(event.target.files?.[0] ?? null); setErrors((current) => ({ ...current, resume: undefined })) }} /><Upload className="size-4" /></div><p className="text-xs text-muted-foreground">{resume ? `Selected: ${resume.name} (${(resume.size / 1024 / 1024).toFixed(2)} MB)` : 'Upload your resume (PDF, DOC, DOCX, max 5MB) *'}</p></>)}
      <div className="flex justify-center gap-4 border-t pt-5">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit'}</Button>
      </div>
    </form>
  )
}
