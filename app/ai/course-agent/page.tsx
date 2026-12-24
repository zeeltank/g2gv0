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
import { AlertTriangle, ArrowLeft, Bot, Check, Loader2, X } from 'lucide-react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { describeAiError } from '@/lib/intelligence/client'
import { createCourse, planCourse, type CourseStep, type CoursePlan, type TeamMember } from '@/lib/intelligence/ai-course-agent'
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
        {busy === 'plan' && (
          <div className="mt-3" data-testid="team-working">
            <p className="text-xs text-muted-foreground">A small team of agents is working on your course. This can take a minute.</p>
            <ol className="mt-2 space-y-1 text-xs text-muted-foreground">
              <li>1. Course Outline Agent — designs the modules and lessons</li>
              <li>2. Course Lesson Writer Agent — writes each lesson (once per module)</li>
              {Number(questions) > 0 && <li>3. Course Quiz Writer Agent — writes questions that test the lessons</li>}
              <li>{Number(questions) > 0 ? '4' : '3'}. You review the plan; then the Course Builder steps save it as a draft</li>
            </ol>
          </div>
        )}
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

          {plan.notice && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="course-notice">{plan.notice}</p>}
          <p className="mt-2 text-xs text-muted-foreground" data-testid="course-competencies">
            <span className="font-medium text-foreground">Mapped to competencies: </span>
            {plan.competencies && plan.competencies.length > 0
              ? plan.competencies.map((c) => `${c.name} (level ${c.proficiency_level}${c.is_primary ? ', primary' : ''})`).join(', ')
              : 'none matched in this organisation — you can map it in the Course Builder'}
          </p>

          {plan.team && plan.team.length > 0 && <AgentTeam team={plan.team} />}

          <h4 className="mt-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Content and modules</h4>
          <ol className="mt-1 list-decimal space-y-2 pl-5 text-sm">
            {plan.modules.map((m) => (
              <li key={m.title}>
                <span className="font-medium text-foreground">{m.title}</span>
                <ul className="mt-0.5 list-disc pl-5 text-xs text-muted-foreground">
                  {m.lessons.map((l) => (
                    <li key={l.title}>
                      {l.title}
                      {l.body && (
                        <details className="mt-0.5">
                          <summary className="cursor-pointer text-[11px] text-primary">Read the lesson text</summary>
                          <p className="mt-1 whitespace-pre-line text-xs leading-5 text-foreground/80">{l.body}</p>
                        </details>
                      )}
                    </li>
                  ))}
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
            <Link href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${done.courseId}&step=publish`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Review and publish in the Course Builder
            </Link>
          )}
        </section>
      )}
    </div>
  )
}


/** Who worked on the plan: the coordinator and each small agent, with what it did and whether it came from the shared engine. */
function AgentTeam({ team }: { team: TeamMember[] }) {
  const seconds = (ms: number) => (ms > 0 ? `${(ms / 1000).toFixed(1)}s` : '')
  return (
    <div className="mt-4 rounded-md border border-border bg-muted/30 p-3" data-testid="agent-team">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        <Bot className="size-3.5" /> {team.filter((t) => t.key !== 'settings').length} agents worked on this plan
      </h4>
      <ul className="mt-2 space-y-1.5">
        {team.map((t, i) => (
          <li key={`${t.key}-${i}`} className="flex flex-wrap items-start gap-x-2 text-xs">
            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
            <span className="font-medium text-foreground">{t.name}</span>
            <span className="text-muted-foreground">— {t.job}. {t.detail}{seconds(t.ms) ? ` · ${seconds(t.ms)}` : ''}</span>
            {t.key !== 'settings' && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] ${t.reused ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {t.reused ? 'from the shared engine' : 'built for this'}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
