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

  async function save(enabled?: boolean) {
    setBusy('save')
    setError('')
    try {
      const res = await saveAutopilot({ department_id: department ? Number(department) : 0, batch, ...(enabled === undefined ? {} : { enabled }) })
      setS(res)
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
    try {
      setRun(await runAutopilotNow())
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
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Competencies" value={s.competencies} />
            <Stat label="Without a course" value={s.without_course} />
            <Stat label="Autopilot" value={s.enabled ? 'ON' : 'OFF'} tone={s.enabled ? 'good' : 'muted'} />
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
              <button className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm" disabled={busy !== '' || !s.department_id} onClick={() => void runNow()}>
                {busy === 'run' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run one cycle now
              </button>
            </div>
            {!s.enabled && <p className="text-xs text-muted-foreground">Switching on starts creating DRAFT courses in your real LMS. Nothing is published.</p>}
          </div>

          {run && (
            <div className="rounded-xl border bg-card p-4 text-sm">
              {!run.ran ? (
                <p>{run.reason}</p>
              ) : (
                <>
                  <p className="font-medium">{run.created.length} course(s) prepared this cycle. {run.without_course_left} competencies still have none.</p>
                  {run.created.map((c) => (
                    <p key={c.course_id}>
                      {c.competency} → <Link className="text-blue-600 underline" href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${c.course_id}&step=publish`}>{c.title} (#{c.course_id})</Link>
                    </p>
                  ))}
                  {run.stopped && <p className="mt-1 text-amber-700">{run.stopped}</p>}
                </>
              )}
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
