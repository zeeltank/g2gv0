'use client'

/**
 * Competency course autopilot.
 *
 * Switch it on once and the Course Builder agent team keeps preparing a DRAFT course for every competency that no course
 * develops yet — including competencies added later. Nobody has to type a requirement. It never publishes: a person reviews
 * each draft in the Course Builder and publishes it. Everything shown here is read from the real competency and course
 * data; nothing is invented.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Bot, Loader2, Play, ShieldCheck } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { LMS_COURSE_BUILDER_ACCESS_LINK } from '@/lib/gtg-navigation'
import {
  getAutopilot,
  runAutopilotNow,
  saveAutopilot,
  type AutopilotRun,
  type AutopilotStatus,
} from '@/lib/intelligence/ai-competency-autopilot'

export default function CompetencyAutopilotPage() {
  const [s, setS] = useState<AutopilotStatus | null>(null)
  const [busy, setBusy] = useState<'' | 'load' | 'save' | 'run'>('load')
  const [error, setError] = useState('')
  const [run, setRun] = useState<AutopilotRun | null>(null)
  const [department, setDepartment] = useState('')
  const [batch, setBatch] = useState(1)
  const [note, setNote] = useState('')
  const running = Boolean(s?.running)

  const apply = useCallback((res: AutopilotStatus) => {
    setS(res)
    setDepartment(res.department_id ? String(res.department_id) : '')
    setBatch(res.batch)
  }, [])

  useEffect(() => {
    let alive = true
    getAutopilot()
      .then((res) => alive && apply(res))
      .catch((e) => alive && setError(describeAiError(e)))
      .finally(() => alive && setBusy(''))

    return () => {
      alive = false
    }
  }, [apply])

  // While a cycle runs in the background, ask for its progress every 3 seconds.
  useEffect(() => {
    if (!running) return
    let alive = true
    const timer = setInterval(() => {
      getAutopilot()
        .then((res) => alive && setS(res))
        .catch(() => undefined)
    }, 3000)

    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [running])

  async function save(enabled?: boolean) {
    setBusy('save')
    setError('')
    try {
      const res = await saveAutopilot({ department_id: department ? Number(department) : 0, batch, ...(enabled === undefined ? {} : { enabled }) })
      setS(res)
      setNote(enabled === true ? 'Switched ON. It checks every 15 minutes.' : enabled === false ? 'Switched OFF.' : 'Settings saved.')
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function runNow() {
    setBusy('run')
    setError('')
    setRun(null)
    setNote('')
    try {
      // Save the chosen department first, so "Run now" works without a separate Save click.
      if (department) await saveAutopilot({ department_id: Number(department), batch })
      const res = await runAutopilotNow()
      setRun(res)
      setS(await getAutopilot())
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <Link href="/ai/engine" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" /> Ask the AI engine
      </Link>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Bot className="size-6" /> Competency course autopilot
        </h1>
        <p className="text-sm text-muted-foreground">
          One draft course for every competency that has none, prepared by the Course Builder agent team — no requirement to type. A new
          competency is picked up on the next cycle. It never publishes: you review each draft and publish it.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {busy === 'load' && !s && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</div>
      )}

      {s && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Competencies" value={s.competencies} />
            <Stat label="Pending" value={s.counts.pending} />
            <Stat label="Courses made" value={s.counts.created} tone="good" />
            <Stat label="Failed" value={s.counts.failed} />
            <Stat label="Needs a person" value={s.counts.needs_person} />
            <Stat label="Autopilot" value={s.enabled ? 'ON' : 'OFF'} tone={s.enabled ? 'good' : 'muted'} />
          </div>

          {s.running && (
            <div className="rounded-xl border border-blue-300 bg-blue-50 p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold text-blue-900">
                <Loader2 className="size-4 animate-spin" /> Working now ({s.running.position} of {s.running.of}) · {s.running.seconds}s
              </p>
              <p className="mt-1">Competency: <strong>{s.running.competency}</strong></p>
              <p>Step: {s.running.step}</p>
              <p className="mt-1 text-xs text-muted-foreground">{s.counts.pending} still waiting after this one. This page updates by itself.</p>
            </div>
          )}
          {note && <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{note}</div>}

          <div className="rounded-xl border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">How it works</h2>
            <ol className="list-decimal space-y-1 pl-5">
              <li><strong>Choose the department</strong> the new courses belong to, then press <strong>Save settings</strong>. This only saves your choice; no course is made.</li>
              <li><strong>Run one cycle now</strong> is a test: it prepares ONE course for the first competency in the waiting list, right now, then stops.</li>
              <li><strong>Yes, switch it on</strong> makes it automatic: every 15 minutes it prepares the next course, one competency at a time, until none are waiting. A competency added later joins the list.</li>
              <li>Each finished course appears under <strong>Courses prepared</strong>. Open it with &ldquo;review and publish&rdquo;, check it and press Publish. The autopilot never publishes.</li>
            </ol>
          </div>

          <div className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" /> Settings (administrators)</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Department the new courses belong to</span>
                <select className="w-full rounded-md border bg-background p-2" value={department} onChange={(e) => setDepartment(e.target.value)}>
                  <option value="">Choose…</option>
                  {s.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Courses prepared per cycle (1–3)</span>
                <input type="number" min={1} max={3} className="w-full rounded-md border bg-background p-2" value={batch} onChange={(e) => setBatch(Math.max(1, Math.min(3, Number(e.target.value) || 1)))} />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Each course: {s.modules} module, {s.lessons} lessons, {s.questions} quiz questions. Courses are created as you (the administrator who switches
              this on), using a short-lived sign-in that is deleted after every cycle. {s.schedule}
            </p>
            <div className="flex flex-wrap gap-2">
              <button className="rounded-md border px-3 py-2 text-sm" disabled={busy !== ''} onClick={() => void save()}>Save settings</button>
              {s.enabled ? (
                <button className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm" disabled={busy !== ''} onClick={() => void save(false)}>Switch off</button>
              ) : (
                <button className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground" disabled={busy !== '' || !department} onClick={() => void save(true)}>
                  Yes, switch it on
                </button>
              )}
              <button className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm" disabled={busy !== '' || !department || running} onClick={() => void runNow()}>
                {busy === 'run' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run one cycle now
              </button>
            </div>
            {!s.enabled && <p className="text-xs text-muted-foreground">Switching on starts creating DRAFT courses in your real LMS. Nothing is published.</p>}
          </div>

          {run && (
            <div className="rounded-xl border bg-card p-4 text-sm">
              {run.started ? (
                <p>Started. Progress appears above and the lists below update when each course is ready.</p>
              ) : run.reason ? (
                <p className="text-amber-800">{run.reason}</p>
              ) : (
                <p className="font-medium">{run.created?.length ?? 0} course(s) prepared. {run.without_course_left} competencies still have none.</p>
              )}
              {run.stopped && <p className="mt-1 text-amber-700">{run.stopped}</p>}
            </div>
          )}

          {s.last_run && (
            <p className="text-xs text-muted-foreground">
              Last cycle: {new Date(s.last_run.at).toLocaleString()} · {s.last_run.created} created
              {s.last_run.stopped ? ` · ${s.last_run.stopped}` : ''}
            </p>
          )}

          <Section title={`Courses prepared (${s.created.length})`}>
            {s.created.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
            {s.created.map((c) => (
              <p key={c.course_id} className="text-sm">
                {c.name} → <Link className="text-blue-600 underline" href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${c.course_id}&step=publish`}>review and publish (#{c.course_id})</Link>
              </p>
            ))}
          </Section>

          <Section title={`Competencies still without a course (${s.waiting.length})`}>
            {s.waiting.length === 0 && <p className="text-sm text-muted-foreground">Every competency has a course.</p>}
            {s.waiting.map((w) => (
              <p key={w.id} className="text-sm">
                {w.name} <span className="text-xs text-muted-foreground">· {w.state === 'failed' ? `failed ${w.attempts}×: ${w.reason ?? ''}` : w.state === 'partial' ? `needs a person: ${w.reason ?? ''}` : 'waiting for its turn'}</span>
              </p>
            ))}
          </Section>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'good' | 'muted' }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold ${tone === 'good' ? 'text-emerald-600' : tone === 'muted' ? 'text-muted-foreground' : ''}`}>{value}</div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </div>
  )
}
