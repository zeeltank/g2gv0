'use client'

/**
 * Course autopilot — one screen for every module whose records can each become a course (competencies, skills).
 *
 * Competencies: switch it on once and the Course Builder agent team keeps preparing a DRAFT course for every competency that no
 * course develops yet — including competencies added later. Skills (and any other module): the autopilot works only on what a
 * requirement asks for, which is given on the AI engine page in plain words ("a course for every skill of the Sales department").
 * It never publishes: a person reviews each draft in the Course Builder and publishes it. Everything shown here is read from the
 * real module and course data; nothing is invented.
 */

import { WorkReport } from '@/components/ai-stack/work-report'
import { Suspense, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Bot, Loader2, Play, ShieldCheck } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { LMS_COURSE_BUILDER_ACCESS_LINK } from '@/lib/gtg-navigation'
import {
  getAutopilot,
  getCourseSources,
  runAutopilotNow,
  saveAutopilot,
  type AutopilotRun,
  type AutopilotStatus,
  type CourseSourceSummary,
} from '@/lib/intelligence/ai-competency-autopilot'

export default function CompetencyAutopilotPage() {
  return (
    <Suspense fallback={null}>
      <CourseAutopilot />
    </Suspense>
  )
}

function CourseAutopilot() {
  const [s, setS] = useState<AutopilotStatus | null>(null)
  const [busy, setBusy] = useState<'' | 'load' | 'save' | 'run'>('load')
  const [error, setError] = useState('')
  const [run, setRun] = useState<AutopilotRun | null>(null)
  const [note, setNote] = useState('')
  // The module comes from the address (?source=skill) so a link can open the right one; without it, it is the competencies.
  const router = useRouter()
  const source = useSearchParams().get('source') || 'competency'
  const [sources, setSources] = useState<CourseSourceSummary[]>([])
  const running = Boolean(s?.running)

  useEffect(() => {
    getCourseSources().then((r) => setSources(r.sources)).catch(() => undefined)
  }, [])

  function pick(next: string) {
    setS(null)
    setRun(null)
    setNote('')
    setError('')
    setBusy('load')
    router.replace(next === 'competency' ? '/ai/competency-autopilot' : `/ai/competency-autopilot?source=${encodeURIComponent(next)}`)
  }

  const apply = useCallback((res: AutopilotStatus) => {
    setS(res)
  }, [])

  useEffect(() => {
    let alive = true
    getAutopilot(source)
      .then((res) => alive && apply(res))
      .catch((e) => alive && setError(describeAiError(e)))
      .finally(() => alive && setBusy(''))

    return () => {
      alive = false
    }
  }, [apply, source])

  // Keep the picture current: every 3 seconds while a course is being made, otherwise every 15 seconds (a competency added in
  // the Competency module by anyone shows up here by itself).
  useEffect(() => {
    let alive = true
    const timer = setInterval(() => {
      getAutopilot(source)
        .then((res) => alive && setS(res))
        .catch(() => undefined)
    }, running ? 3000 : 15000)

    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [running, source])

  async function save(enabled?: boolean) {
    setBusy('save')
    setError('')
    try {
      const res = await saveAutopilot({ enabled }, source)
      setS(res)
      setNote(enabled === true ? 'Switched ON. It checks every 5 minutes.' : enabled === false ? 'Switched OFF.' : 'Saved.')
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function retryFailed() {
    setBusy('save')
    setError('')
    try {
      setS(await saveAutopilot({ retry_failed: true }, source))
      setNote('The failed ones will be tried again now, one after another.')
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function removeRequirement(id: string) {
    setBusy('save')
    setError('')
    try {
      setS(await saveAutopilot({ remove_job: id }, source))
      setNote('That requirement was removed. Courses already made stay as they are.')
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  /** One yes: save what was chosen as the requirement, switch on, and make the first course straight away. */
  async function start(requirement: string, filters: Record<string, string>) {
    setBusy('save')
    setError('')
    setRun(null)
    try {
      setS(await saveAutopilot({ job: { requirement, filters }, enabled: true }, source))
      setRun(await runAutopilotNow(source))
      setS(await getAutopilot(source))
      setNote('Started. Draft courses are made one after another; nothing is published.')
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
      const res = await runAutopilotNow(source)
      setRun(res)
      setS(await getAutopilot(source))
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
          <Bot className="size-6" /> Course autopilot
        </h1>
        <p className="text-sm text-muted-foreground">
          One draft course for each record of a module — one after another, by the Course Builder agent team, using only what your organisation recorded. It
          never publishes: you review each draft and publish it.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Make courses from">
        {(sources.length > 0 ? sources : [{ source: 'competency', label: 'Competencies' }, { source: 'skill', label: 'Skills' }] as Partial<CourseSourceSummary>[]).map((x) => (
          <button
            key={x.source}
            type="button"
            role="tab"
            aria-selected={source === x.source}
            onClick={() => pick(x.source as string)}
            className={`rounded-full border px-4 py-1.5 text-sm ${source === x.source ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            {x.label}
            {x.records !== undefined && <span className="ml-1.5 text-xs opacity-80">{x.records}{x.enabled ? ' · ON' : ''}</span>}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {busy === 'load' && !s && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</div>
      )}

      {s && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label={s.source_label} value={s.competencies} />
            <Stat label="Pending" value={s.counts.pending} />
            <Stat label="Courses made" value={s.counts.created} tone="good" />
            <Stat label="Failed" value={s.counts.failed} />
            <Stat label="Needs a person" value={s.counts.needs_person} />
            <Stat label="Autopilot" value={s.enabled ? (s.needs_requirement ? 'Waiting for you' : 'ON') : 'OFF'} tone={s.enabled && !s.needs_requirement ? 'good' : 'muted'} />
          </div>

          {s.needs_requirement && <StartBox key={s.source} s={s} busy={busy !== ''} onStart={start} />}

          {s.enabled && s.scheduler_ok === false && (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Autopilot is ON; the next check is due.</p>
              <p className="mt-1">
                No check has run {s.last_check ? `since ${new Date(s.last_check).toLocaleString()}` : 'yet'}. You do not need to start anything: the server wakes the autopilot by itself while the system is in use
                (this page being open counts), within about a minute. If this message stays for more than 2 minutes while this page is open, press <strong>Run one cycle now</strong> and tell your admin.
              </p>
            </div>
          )}

          <div className="rounded-xl border bg-card p-4">
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="font-medium">{s.source_label} with a course: {s.progress.with_course} of {s.progress.total}</span>
              <span className="text-muted-foreground">{s.progress.percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${s.progress.percent}%` }} />
            </div>
            <p className="mt-4 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">How the work moves</p>
            <div className="grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
              <FlowBox n={s.flow.waiting} title="1 · Waiting" note={`${s.source_label.toLowerCase()} without a course`} />
              <Arrow />
              <FlowBox n={s.flow.making} title="2 · Making now" note={s.running ? s.running.competency : 'nothing right now'} active={s.flow.making > 0} />
              <Arrow />
              <FlowBox n={s.flow.ready} title="3 · Ready to publish" note="drafts waiting for you" tone="amber" />
              <Arrow />
              <FlowBox n={s.flow.published} title="4 · Published" note="autopilot courses you published" tone="green" />
            </div>
            {s.flow.needs_person > 0 && <p className="mt-2 text-xs text-amber-800">{s.flow.needs_person} {s.flow.needs_person === 1 ? s.noun : s.source_label.toLowerCase()} need{s.flow.needs_person === 1 ? 's' : ''} a person (see the list below).</p>}
            <p className="mt-3 text-xs text-muted-foreground">
              {s.needs_requirement ? (
                `Nothing is being made: first choose which ${s.source_label.toLowerCase()} you want courses for.`
              ) : s.enabled ? (
                <>
                  Autopilot is ON. Next check in about {Math.max(1, Math.ceil((s.next_check?.seconds ?? 0) / 60))} min. 
                  {s.last_check ? `Last check ${new Date(s.last_check).toLocaleTimeString()}. ` : 'No check has happened yet. '}
                  {s.scheduler_ok === false && <strong className="text-red-700">The next check is due and will start by itself within about a minute.</strong>}
                </>
              ) : (
                'Autopilot is OFF: nothing happens by itself.'
              )}
            </p>
          </div>

          {s.running && (
            <div className="rounded-xl border border-blue-300 bg-blue-50 p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold text-blue-900">
                <Loader2 className="size-4 animate-spin" /> Working now ({s.running.position} of {s.running.of}) · {s.running.seconds}s
              </p>
              <p className="mt-1 capitalize">{s.noun}: <strong>{s.running.competency}</strong></p>
              <p>Step: {s.running.step}</p>
              <p className="mt-1 text-xs text-muted-foreground">{s.counts.pending} still waiting after this one. This page updates by itself.</p>
            </div>
          )}
          {note && <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{note}</div>}

          <div className="space-y-2 rounded-xl border bg-card p-4 text-sm" data-testid="autopilot-requirements">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">What you asked for</h2>
              <Link
                href={`/ai/engine?requirement=${encodeURIComponent(`Make a course for every ${s.noun}`)}`}
                className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted"
              >
                Describe what you need
              </Link>
            </div>
            {s.jobs.length === 0 && s.needs_requirement && (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
                Nothing is made for your {s.source_label.toLowerCase()} until you say which ones. Choose them above, or press <strong>Describe what you need</strong> and write it in your own words
                (for example &ldquo;a course for every {s.noun} of the Sales department&rdquo;). The engine shows how many courses that means and asks your permission first.
              </p>
            )}
            {s.jobs.length === 0 && !s.needs_requirement && (
              <p className="text-muted-foreground">Every {s.noun} without a course gets one. To limit it, or to give the courses a special request, describe what you need.</p>
            )}
            {s.jobs.map((j) => (
              <div key={j.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">{j.requirement || `All ${s.source_label.toLowerCase()}`}</p>
                  <button type="button" disabled={busy !== ''} onClick={() => void removeRequirement(j.id)} className="text-xs text-red-700 hover:underline disabled:opacity-50">Remove</button>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {j.filters.length === 0 ? <span className="rounded bg-muted px-1.5 py-0.5">all {s.source_label.toLowerCase()}</span> : j.filters.map((f) => <span key={f.key} className="rounded bg-muted px-1.5 py-0.5">{f.name}: {f.value}</span>)}
                  {j.language && <span className="rounded bg-muted px-1.5 py-0.5">in {j.language}</span>}
                  <span>{j.done} of {j.total} have a course</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">How it works</h2>
            <ol className="list-decimal space-y-1 pl-5">
              {s.source === 'jobrole' ? (
              <>
                <li>You say <strong>which job role</strong> (or department) you want a course for. The engine finds it in your Job Roles, shows how many that is, and waits for your yes.</li>
                <li>For each role, one after another, the agent reads the role&apos;s description, its critical work functions and every task under them, and the competencies mapped to it. The course teaches a person to do those tasks and goes to the role&apos;s department.</li>
                <li>When a course is made, the <strong>Work report</strong> says how many of the role&apos;s tasks the course teaches and which it does not clearly cover (an estimate from matching words), and lists any role that could not be done, with the reason.</li>
                <li>Each finished course is a DRAFT: open &ldquo;review and publish&rdquo;, check it, press Publish.</li>
              </>
            ) : s.source === 'skill' ? (
              <>
                <li>You describe <strong>in words</strong> which skills you want courses for. The engine finds them in your own skill library, shows how many that is, and waits for your yes.</li>
                <li>For each skill, one after another, the agent reads what is recorded about it: description, category, importance, the level-wise knowledge and abilities, and the job roles of your organisation that use it. The course goes to <strong>the skill&apos;s department</strong>.</li>
                <li><strong>Run one cycle now</strong> prepares ONE course and stops. Switched on, one is prepared every 5 minutes until none are left. A skill with no department is set aside for a person; the rest carry on.</li>
                <li>Each finished course appears under <strong>Courses prepared</strong> as a DRAFT: open &ldquo;review and publish&rdquo;, check it, press Publish.</li>
              </>
            ) : (
              <>
              <li>You give <strong>no data</strong>. For each competency without a course, the agent reads what your organisation recorded about it: description, category, criticality, framework, proficiency levels and the job roles that need it.</li>
              <li>The course goes to the <strong>department and job role of the role that needs the competency</strong>, at the proficiency level that role requires, and is mapped to the competency.</li>
              <li><strong>Run one cycle now</strong> prepares ONE course (the first waiting competency) and stops. <strong>Yes, switch it on</strong> does one every 5 minutes, until none are waiting; a competency added later joins the list.</li>
              <li>Each finished course appears under <strong>Courses prepared</strong>: open &ldquo;review and publish&rdquo;, check it, press Publish. A competency no role needs cannot be placed, and one that fails is set aside with its reason (shown in the list and in Recent activity); the autopilot goes straight on to the next competency.</li>
              </>
            )}
            </ol>
          </div>

          <div className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" /> Control (administrators)</h2>
            <p className="text-xs text-muted-foreground">
              Each course: {s.modules} module, {s.lessons} lessons, {s.questions} quiz questions. Courses are created as you (the administrator who presses a button), using a short-lived sign-in
              that is deleted after every cycle. {s.schedule}
            </p>
            <div className="flex flex-wrap gap-2">
              {s.enabled ? (
                <button className="rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm" disabled={busy !== ''} onClick={() => void save(false)}>Switch off</button>
              ) : (
                <button className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground" disabled={busy !== ''} onClick={() => void save(true)}>
                  Yes, switch it on
                </button>
              )}
              <button className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm" disabled={busy !== '' || running} onClick={() => void runNow()}>
                {busy === 'run' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run one cycle now
              </button>
              {s.counts.failed > 0 && (
                <button className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800" disabled={busy !== ''} onClick={() => void retryFailed()}>
                  Retry the {s.counts.failed} failed now
                </button>
              )}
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
                <p className="font-medium">{run.created?.length ?? 0} course(s) prepared. {run.without_course_left} {s.source_label.toLowerCase()} still have none.</p>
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

          <WorkReport s={s} />

          <Section title="Recent activity">
            {s.log.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet. When a course is started, finished or fails, it is written here.</p>}
            {s.log.slice(0, 12).map((l, idx) => (
              <p key={`${l.at}-${idx}`} className="text-sm">
                <span className="mr-2 text-xs text-muted-foreground">{new Date(l.at).toLocaleString()}</span>
                <span className={l.type === 'failed' ? 'text-red-700' : l.type === 'partial' ? 'text-amber-700' : l.type === 'created' ? 'text-emerald-700' : l.type === 'checked' ? 'text-slate-600' : ''}>{l.text}</span>
              </p>
            ))}
          </Section>

          <Section title={`Courses prepared (${s.created.length})`}>
            {s.created.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
            {s.created.map((c) => (
              <div key={c.course_id} className="flex flex-wrap items-center gap-2 border-t py-1.5 text-sm first:border-t-0">
                <Link className="font-medium text-blue-600 underline" href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${c.course_id}&step=publish`}>
                  {c.title || `Course #${c.course_id}`}
                </Link>
                <span className="text-xs text-muted-foreground">#{c.course_id} · {s.source === 'skill' ? 'teaches' : 'develops'} {c.competencies.join(', ')}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${c.by === 'autopilot' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                  {c.by === 'autopilot' ? (c.published ? 'Made by the autopilot · Published' : 'Made by the autopilot — review and publish') : 'Already existed'}
                </span>
              </div>
            ))}
          </Section>

          <Section title={`Still to be made (${s.items.filter((i) => i.course_id === null).length})`}>
            <p className="mb-1 text-xs text-muted-foreground">Only {s.source_label.toLowerCase()} that still have no course. One added to its module appears here within seconds, marked NEW, and gets its course in a coming cycle; when its course is ready it moves up to Courses prepared.{s.items_total > s.items.length ? ` Showing the first ${s.items.length} of ${s.items_total}.` : ''}</p>
            {s.items.every((i) => i.course_id !== null) && <p className="text-sm text-muted-foreground">{s.needs_requirement ? `Nothing has been asked for yet.` : `Every ${s.noun} asked for has a course.`}</p>}
            {s.items.filter((i) => i.course_id === null).map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-2 border-t py-1.5 text-sm first:border-t-0">
                <span className="font-medium">{i.name}</span>
                {i.new && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">NEW</span>}
                <StateBadge state={i.state} />
                <span className="text-xs text-muted-foreground">
                  {i.course_id ? (
                    <Link className="text-blue-600 underline" href={`${LMS_COURSE_BUILDER_ACCESS_LINK}?course_id=${i.course_id}&step=publish`}>course #{i.course_id}</Link>
                  ) : i.state === 'blocked' || i.state === 'partial' || i.state === 'failed' ? (
                    i.reason ?? ''
                  ) : (
                    `→ ${i.department ?? ''} · ${i.jobrole ?? ''}`
                  )}
                </span>
              </div>
            ))}
          </Section>
        </>
      )}
    </div>
  )
}

/** Choose which records get a course, see how many that is, and say yes. */
function StartBox({ s, busy, onStart }: { s: AutopilotStatus; busy: boolean; onStart: (requirement: string, filters: Record<string, string>) => void }) {
  const [choice, setChoice] = useState('')
  const what = s.source_label.toLowerCase()
  const choices = [
    { value: '', label: `All ${what}`, todo: s.uncovered_all ?? 0, filters: {} as Record<string, string> },
    ...Object.entries(s.filter_options).flatMap(([key, f]) =>
      f.options.filter((o) => (o.todo ?? 0) > 0).map((o) => ({ value: `${key}:${o.id}`, label: `${f.label}: ${o.label}`, todo: o.todo ?? 0, filters: { [key]: String(o.id) } as Record<string, string> })),
    ),
  ]
  const chosen = choices.find((c) => c.value === choice) ?? choices[0]

  return (
    <div className="space-y-2 rounded-xl border-2 border-primary bg-card p-4 text-sm" data-testid="autopilot-start">
      <p className="font-semibold">Which {what} should get a course?</p>
      <select className="w-full rounded-md border bg-background px-3 py-2" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label={`Which ${what}`}>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>{c.label} ({c.todo})</option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">
        This means <strong>{chosen.todo}</strong> draft course(s), one after another, about one every 5 minutes while the system is in use. Each uses your AI allowance. Nothing is published.
      </p>
      <button type="button" className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50" disabled={busy || chosen.todo === 0} onClick={() => onStart(`Courses for ${chosen.label}`, chosen.filters)}>
        Yes, make {chosen.todo} course(s)
      </button>
    </div>
  )
}

const STATE_LABEL: Record<string, { text: string; cls: string }> = {
  generating: { text: 'Making the course now…', cls: 'bg-blue-100 text-blue-800' },
  waiting: { text: 'Waiting for its turn', cls: 'bg-slate-100 text-slate-700' },
  failed: { text: 'Failed, will retry', cls: 'bg-red-100 text-red-800' },
  partial: { text: 'Needs a person', cls: 'bg-amber-100 text-amber-800' },
  blocked: { text: 'Needs a person', cls: 'bg-amber-100 text-amber-800' },
  autopilot: { text: 'Course made by the autopilot', cls: 'bg-emerald-100 text-emerald-800' },
  existing: { text: 'Already had a course', cls: 'bg-emerald-50 text-emerald-700' },
}

function StateBadge({ state }: { state: string }) {
  const x = STATE_LABEL[state] ?? { text: state, cls: 'bg-slate-100 text-slate-700' }

  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${x.cls}`}>{x.text}</span>
}

function Arrow() {
  return <div className="hidden items-center justify-center text-muted-foreground sm:flex">→</div>
}

function FlowBox({ n, title, note, active, tone }: { n: number; title: string; note: string; active?: boolean; tone?: 'amber' | 'green' }) {
  const ring = active ? 'border-blue-400 bg-blue-50' : tone === 'amber' ? 'border-amber-300 bg-amber-50' : tone === 'green' ? 'border-emerald-300 bg-emerald-50' : 'bg-muted/30'

  return (
    <div className={`rounded-lg border p-3 ${ring}`}>
      <div className="text-xs font-semibold">{title}</div>
      <div className="flex items-center gap-1 text-2xl font-bold">{active && <Loader2 className="size-5 animate-spin" />}{n}</div>
      <div className="text-[11px] text-muted-foreground">{note}</div>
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
