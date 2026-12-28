'use client'

/**
 * Course automation inside the Capability module's own AI Stack.
 *
 * The person says in plain words what they need ("a course for every skill of the Sales department"). A small request starts by itself
 * the moment it is sent; the engine only stops to ask when it is unsure which records are meant, or when the request would make
 * many courses at once (more than AUTO_START_LIMIT). The same card then shows the automation working - one record after another - and
 * every course it made, with a link to review and publish it. Nothing is ever published by it.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Bot, Loader2, Play } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { LMS_COURSE_BUILDER_ACCESS_LINK } from '@/lib/gtg-navigation'
import { approveCourseAutomation, runEngine, type EngineReport } from '@/lib/intelligence/ai-engine'
import { WorkReport } from '@/components/ai-stack/work-report'
import { getAutopilot, runAutopilotNow, type AutopilotStatus } from '@/lib/intelligence/ai-competency-autopilot'

/** Up to this many courses a request starts at once without a second click; more than this asks first. */
const AUTO_START_LIMIT = 50

const SOURCES = [
  { key: 'skill', label: 'Skills' },
  { key: 'jobrole', label: 'Job roles' },
  { key: 'competency', label: 'Competencies' },
] as const

export function CourseAutomationCard() {
  const [source, setSource] = useState<string>('skill')
  const [s, setS] = useState<AutopilotStatus | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'' | 'send' | 'start' | 'run'>('')
  const [error, setError] = useState('')
  const [report, setReport] = useState<EngineReport | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([])

  const load = useCallback(() => getAutopilot(source).then(setS).catch(() => undefined), [source])

  useEffect(() => {
    let alive = true
    getAutopilot(source).then((r) => alive && setS(r)).catch(() => undefined)
    const t = setInterval(() => void getAutopilot(source).then((r) => alive && setS(r)).catch(() => undefined), s?.running ? 3000 : 15000)

    return () => {
      alive = false
      clearInterval(t)
    }
  }, [source, s?.running])

  async function send(next: { question: string; answer: string }[] = []) {
    setBusy('send')
    setError('')
    try {
      const r = await runEngine({ requirement: text.trim(), answers: next })
      setAnswers(next)
      const plan = r.course_automation
      if (r.status === 'needs_approval' && plan && plan.todo <= AUTO_START_LIMIT) {
        // A small, clearly scoped request: the sending is the yes.
        setBusy('start')
        const done = await approveCourseAutomation(plan)
        setReport(done)
        setSource(plan.source)
        await load()
      } else {
        setReport(r)
        if (plan) setSource(plan.source)
      }
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function start(plan: NonNullable<EngineReport['course_automation']>) {
    setBusy('start')
    setError('')
    try {
      setReport(await approveCourseAutomation(plan))
      setSource(plan.source)
      await load()
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function runNow() {
    setBusy('run')
    setError('')
    try {
      await runAutopilotNow(source)
      await load()
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  const made = s?.created.filter((c) => c.by === 'autopilot') ?? []
  const questions = report?.status === 'need_info' ? (report.questions ?? []) : []

  return (
    <section className="rounded-2xl border border-border bg-card p-5" data-testid="course-automation-card">
      <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Bot className="size-4" /> Course automation
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Say what you need, for example &ldquo;make a course for every skill of the Sales department&rdquo;. The agents then make one draft course for
        each record, one after another, and list them here. Nothing is published until you do it.
      </p>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        placeholder="Skill wise course generate karo ..."
        className="mt-3 w-full rounded-md border border-border bg-background p-2 text-sm"
      />
      <button
        type="button"
        disabled={busy !== '' || text.trim().length < 8}
        onClick={() => void send([])}
        className="mt-2 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {busy === 'send' || busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : null}
        Start
      </button>

      {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800" role="alert">{error}</p>}

      {report && (
        <div className="mt-3 space-y-2 rounded-md border border-border p-3 text-sm">
          <p className="font-medium text-foreground">{report.message}</p>
          {report.course_automation && (
            <p className="text-xs text-muted-foreground">
              {report.course_automation.total} match · {report.course_automation.done} already have a course · {report.course_automation.todo} will get one
              {report.course_automation.filter_labels.length > 0 && ` · ${report.course_automation.filter_labels.map((f) => `${f.name}: ${f.value}`).join(', ')}`}
            </p>
          )}
          {questions.map((q) => (
            <div key={q.question}>
              <p>{q.question}</p>
              <select value={draft[q.question] ?? ''} onChange={(e) => setDraft({ ...draft, [q.question]: e.target.value })} className="mt-1 w-full rounded-md border border-border bg-background p-2">
                <option value="">Choose…</option>
                {(q.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
          ))}
          {questions.length > 0 && (
            <button
              type="button"
              disabled={busy !== ''}
              onClick={() => {
                const fresh = questions.map((q) => ({ question: q.question, answer: draft[q.question] ?? '' })).filter((a) => a.answer !== '')
                if (fresh.length > 0) void send([...answers, ...fresh])
              }}
              className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              Continue
            </button>
          )}
          {report.status === 'needs_approval' && report.course_automation && (
            <div>
              <p className="text-amber-900">{report.permission}</p>
              <button type="button" disabled={busy !== ''} onClick={() => void start(report.course_automation!)} className="mt-2 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50">
                Yes, make these courses
              </button>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {SOURCES.map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => { setS(null); setSource(x.key) }}
            className={`rounded-full border px-3 py-1 text-xs ${source === x.key ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      {s && (
        <div className="mt-3 space-y-2 text-sm" data-testid="course-automation-status">
          {s.needs_requirement ? (
            <p className="text-muted-foreground">Nothing is being made for {s.source_label.toLowerCase()} yet. Describe what you need above.</p>
          ) : (
            <>
              <p className="font-medium text-foreground">
                {s.enabled ? 'ON' : 'OFF'} · {s.progress.with_course} of {s.progress.total} {s.source_label.toLowerCase()} have a course ({s.progress.percent}%)
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${s.progress.percent}%` }} /></div>
              {s.running && (
                <p className="flex items-center gap-2 text-blue-800"><Loader2 className="size-4 animate-spin" /> Making a course for &ldquo;{s.running.competency}&rdquo; · {s.running.step}</p>
              )}
              {s.jobs.map((j) => (
                <p key={j.id} className="text-xs text-muted-foreground">
                  {j.requirement || 'All records'} {j.filters.length > 0 && `(${j.filters.map((f) => `${f.name}: ${f.value}`).join(', ')})`} · {j.done}/{j.total}
                </p>
              ))}
              <button type="button" disabled={busy !== '' || Boolean(s.running)} onClick={() => void runNow()} className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50">
                {busy === 'run' ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Make the next course now
              </button>
            </>
          )}
          <WorkReport s={s} />
          {made.length > 0 && (
            <div>
              <p className="mt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Courses made ({made.length})</p>
              {made.map((c) => (
                <p key={c.course_id} className="border-t py-1 first:border-t-0">
                  <Link className="font-medium text-blue-600 underline" href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${c.course_id}&step=publish`}>{c.title || `Course #${c.course_id}`}</Link>
                  <span className="ml-2 text-xs text-muted-foreground">{c.competencies.join(', ')} · {c.published ? 'Published' : 'Draft - review and publish'}</span>
                </p>
              ))}
            </div>
          )}
          <Link href={`/ai/competency-autopilot${source === 'competency' ? '' : `?source=${source}`}`} className="inline-block text-xs text-primary hover:underline">Full progress screen</Link>
        </div>
      )}
    </section>
  )
}
