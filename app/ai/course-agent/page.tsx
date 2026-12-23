'use client'

/**
 * Build a course by describing it.
 *
 * WHAT THIS SCREEN PROMISES, IN PLAIN WORDS
 *
 * You say what course you want. The AI fills in the same five steps the Course Builder has — basic information, content and
 * modules, assessments, certification, publish settings — and shows you the whole plan first. Nothing is saved until you press
 * "Create draft course". It is saved as a draft, through the same LMS the Course Builder uses, so you open it in the Course
 * Builder, check it, and publish it yourself.
 */

import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Check, Loader2, X } from 'lucide-react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { describeAiError } from '@/lib/intelligence/client'
import { createCourse, planCourse, type CourseStep, type CoursePlan } from '@/lib/intelligence/ai-course-agent'
import { LMS_COURSE_BUILDER_ACCESS_LINK } from '@/lib/gtg-navigation'
import { lmsCatalogService, type CatalogDepartment, type CatalogJobRole } from '@/services/lms'

export default function CourseAgentPage() {
  return (
    <Suspense fallback={null}>
      <CourseAgent />
    </Suspense>
  )
}

function CourseAgent() {
  const { user } = useAuth()
  // Arriving from "Build an agent for any module" with the requirement already typed there.
  const given = useSearchParams().get('requirement')
  const [departments, setDepartments] = useState<CatalogDepartment[]>([])
  const [jobRoles, setJobRoles] = useState<CatalogJobRole[]>([])
  const [languages, setLanguages] = useState<string[]>([])
  const [language, setLanguage] = useState('')
  const [requirement, setRequirement] = useState((given ?? '').slice(0, 2000))
  const [departmentId, setDepartmentId] = useState('')
  const [jobrole, setJobrole] = useState('')
  const [modules, setModules] = useState(3)
  const [lessons, setLessons] = useState(3)
  const [questions, setQuestions] = useState(5)
  const [plan, setPlan] = useState<CoursePlan | null>(null)
  const [busy, setBusy] = useState<'' | 'plan' | 'create'>('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ courseId: number | null; steps: CourseStep[]; message: string; created: boolean } | null>(null)

  useEffect(() => {
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return
    let cancelled = false
    lmsCatalogService
      .getFilterOptions(context)
      .then((res) => {
        if (cancelled) return
        setDepartments(res.data?.departments ?? [])
        setJobRoles(res.data?.job_roles ?? [])
        setLanguages(res.data?.languages ?? [])
      })
      .catch((cause: unknown) => !cancelled && setError(describeAiError(cause, 'Departments could not be loaded.')))
    return () => {
      cancelled = true
    }
  }, [user])

  const roles = useMemo(
    () => jobRoles.filter((r) => departmentId === '' || r.department_id === null || String(r.department_id) === departmentId),
    [jobRoles, departmentId],
  )
  const canPlan = requirement.trim().length >= 10 && departmentId !== '' && busy === ''

  async function onPlan() {
    setBusy('plan')
    setError('')
    setDone(null)
    setPlan(null)
    try {
      const res = await planCourse({ requirement: requirement.trim(), department_id: Number(departmentId), jobrole: jobrole || undefined, language: language || undefined, modules, lessons, questions })
      setPlan(res.plan)
    } catch (cause) {
      setError(describeAiError(cause, 'The course could not be planned.'))
    } finally {
      setBusy('')
    }
  }

  async function onCreate() {
    if (!plan) return
    setBusy('create')
    setError('')
    try {
      const res = await createCourse(plan)
      setDone({ courseId: res.course_id, steps: res.steps, message: res.message, created: res.status === 'created' })
      if (res.status === 'created') setPlan(null)
    } catch (cause) {
      setError(describeAiError(cause, 'The course could not be created.'))
    } finally {
      setBusy('')
    }
  }

  const num = (v: number, set: (n: number) => void, min: number, max: number, label: string) => (
    <label className="block text-xs font-medium text-muted-foreground">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={v}
        onChange={(e) => set(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
        className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground"
      />
    </label>
  )

  return (
    <div className="mx-auto max-w-[900px]">
      <Link href="/ai/agent-engine" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        AI agents
      </Link>

      <h1 className="mt-3 text-2xl font-semibold text-foreground">Build a course by describing it</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Say what course you want. The AI fills in the Course Builder&rsquo;s five steps and shows you the plan first. Nothing is saved until
        you approve, and it is saved as a draft for you to check and publish.
      </p>

      {error && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <section className="mt-6 rounded-lg border border-border bg-card p-4">
        <label className="block text-xs font-medium text-muted-foreground" htmlFor="ca-req">What course do you want?</label>
        <textarea
          id="ca-req"
          value={requirement}
          onChange={(e) => setRequirement(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="For example: a course for new developers on writing secure code"
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-muted-foreground">
            Department
            <select
              value={departmentId}
              onChange={(e) => { setDepartmentId(e.target.value); setJobrole('') }}
              className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground"
            >
              <option value="">Choose a department…</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.department}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted-foreground">
            Job role (optional — its competencies become the course goals)
            <select value={jobrole} onChange={(e) => setJobrole(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground">
              <option value="">Any</option>
              {roles.map((r) => <option key={r.id} value={r.jobrole}>{r.jobrole}</option>)}
            </select>
          </label>
        </div>

        <label className="mt-3 block text-xs font-medium text-muted-foreground">
          Course language (the same choice as in the Course Builder — you can write your requirement in any language)
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 w-full rounded-md border border-border bg-background px-2 py-2 text-sm text-foreground">
            <option value="">Same as my requirement</option>
            {languages.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>

        <div className="mt-3 grid grid-cols-3 gap-3">
          {num(modules, setModules, 1, 6, 'Modules')}
          {num(lessons, setLessons, 1, 6, 'Lessons per module')}
          {num(questions, setQuestions, 0, 10, 'Quiz questions (0 = no quiz)')}
        </div>

        <button
          type="button"
          disabled={!canPlan}
          onClick={() => void onPlan()}
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy === 'plan' && <Loader2 className="size-4 animate-spin" />}
          Plan the course
        </button>
        {busy === 'plan' && <p className="mt-2 text-xs text-muted-foreground">The AI is writing the course. This can take a minute or two.</p>}
      </section>

      {plan && (
        <section className="mt-6 rounded-lg border border-border bg-card p-4" data-testid="course-plan">
          <h2 className="text-sm font-semibold text-card-foreground">The plan — nothing is saved yet</h2>

          <h3 className="mt-3 text-base font-semibold text-foreground">{plan.title}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{plan.summary}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {plan.department_name}
            {plan.jobrole ? ` · ${plan.jobrole}` : ''} · {plan.language}
            {plan.duration_minutes ? ` · about ${plan.duration_minutes} min` : ''}
          </p>
          {plan.learning_goals && plan.learning_goals.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Built to develop: </span>
              {plan.learning_goals.join(', ')}
            </p>
          )}

          <h4 className="mt-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Content and modules</h4>
          <ol className="mt-1 list-decimal space-y-2 pl-5 text-sm">
            {plan.modules.map((m) => (
              <li key={m.title}>
                <span className="font-medium text-foreground">{m.title}</span>
                <ul className="mt-0.5 list-disc pl-5 text-xs text-muted-foreground">
                  {m.lessons.map((l) => <li key={l.title}>{l.title}</li>)}
                </ul>
              </li>
            ))}
          </ol>

          <h4 className="mt-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Assessments</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            {plan.quiz ? `${plan.quiz.name}: ${plan.quiz.questions.length} question(s), pass mark ${plan.quiz.pass_percent}%` : 'No quiz'}
          </p>

          <h4 className="mt-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Certification and publishing</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            {plan.certification.issue ? 'Certificate on' : 'No certificate'}
            {plan.certification.validity_months ? `, valid ${plan.certification.validity_months} months` : ''}. Visible to this department only, open
            enrolment. Saved as a draft; you publish it.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== ''}
              onClick={() => void onCreate()}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {busy === 'create' && <Loader2 className="size-4 animate-spin" />}
              Create draft course
            </button>
            <button type="button" disabled={busy !== ''} onClick={() => setPlan(null)} className="rounded-md border border-border px-4 py-2 text-sm disabled:opacity-50">
              Discard
            </button>
          </div>
        </section>
      )}

      {done && (
        <section className="mt-6 rounded-lg border border-border bg-card p-4" data-testid="course-done">
          <h2 className="text-sm font-semibold text-card-foreground">{done.created ? 'Course created as a draft' : 'The course was not finished'}</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {done.steps.map((s) => (
              <li key={`${s.step}-${s.detail}`} className="flex items-start gap-2">
                {s.ok ? <Check className="mt-0.5 size-4 shrink-0 text-primary" /> : <X className="mt-0.5 size-4 shrink-0 text-destructive" />}
                <span><span className="font-medium text-foreground">{s.step}:</span> <span className="text-muted-foreground">{s.detail}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">{done.message}</p>
          {done.courseId && (
            <Link href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${done.courseId}`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Open in the Course Builder
            </Link>
          )}
        </section>
      )}
    </div>
  )
}
