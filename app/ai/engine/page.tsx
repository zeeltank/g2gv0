'use client'

/**
 * Ask the AI engine — one place for any requirement, in any words, for any module.
 *
 * The engine looks for an agent that already does it (and uses it), asks for what is missing, or designs a new read-only agent
 * from the module's real tables and tries it on this organisation's real data. Nothing is switched on without a click here.
 * Every answer comes with a run report: the steps, the agents used (existing or new), the model asked, and — when it cannot be
 * done — the exact reason and what to do next.
 */

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { TaskPanel } from './task-panel'
import { JobRoleTasks } from './job-role-tasks'
import { listTaskAgents, startTask, type TaskAgent } from '@/lib/intelligence/ai-task'
import { AlertTriangle, ArrowLeft, Bot, Check, Cpu, Loader2, ShieldCheck, X } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { getCourseSources, type CourseSourceSummary } from '@/lib/intelligence/ai-competency-autopilot'
import { stepChange } from '@/lib/intelligence/ai-automation'
import { approveCourseAutomation, approveEngine, fileBugs, runEngine, type CourseAutomationPlan, type EngineQuestion, type EngineReport, type PendingChange, type QaReport } from '@/lib/intelligence/ai-engine'

const EXAMPLES = [
  'Show pending leave requests by status',
  'Create a short course on workplace safety for new employees',
  'Make a course for every skill of the Sales department',
  'Generate courses for all my competencies',
  'Which employees have missing details in their profile?',
  'Test the application and report bugs to the development team',
]

export default function EnginePage() {
  return (
    <Suspense fallback={null}>
      <Engine />
    </Suspense>
  )
}

function Engine() {
  // A link from another screen can bring a starting sentence (?requirement=...); the person still reads it and presses the button.
  const preset = useSearchParams().get('requirement')
  const [requirement, setRequirement] = useState((preset ?? '').slice(0, 600))
  const [busy, setBusy] = useState<'' | 'run' | 'approve'>('')
  const [error, setError] = useState('')
  const [report, setReport] = useState<EngineReport | null>(null)
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [asked, setAsked] = useState('')
  const [agents, setAgents] = useState<TaskAgent[]>([])

  // Agents saved by earlier tasks, refreshed after each run. Without the list the page still works.
  useEffect(() => {
    listTaskAgents().then((r) => setAgents(r.agents)).catch(() => setAgents([]))
  }, [report])

  /** Starts the task agent directly, with a saved agent's tools or with a job role's tasks. */
  async function runTask(text: string, agentId?: string) {
    setBusy('run')
    setError('')
    setReport(null)
    try {
      const task = await startTask(text, agentId)
      setReport({ status: 'task', message: '', module: '', steps: [], agents: [], agent_summary: { existing: agentId ? 1 : 0, new: agentId ? 0 : 1 }, model: { calls: 0, used: [] }, seconds: 0, task })
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }
  const [mine, setMine] = useState<CourseSourceSummary[]>([])

  // The automations already working for this organisation, so the person sees them before asking for another.
  useEffect(() => {
    let alive = true
    getCourseSources().then((r) => alive && setMine(r.sources.filter((x) => x.enabled || x.requirements > 0))).catch(() => undefined)

    return () => {
      alive = false
    }
  }, [report])

  async function go(next?: { question: string; answer: string }[], text?: string, module?: string) {
    const req = (text ?? asked ?? requirement).trim() || requirement.trim()
    setBusy('run')
    setError('')
    try {
      const res = await runEngine({ requirement: req, module, answers: next ?? [] })
      setReport(res)
      setAsked(req)
      setAnswers(next ?? [])
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  const start = () => {
    setAnswers([])
    setDraft({})
    setReport(null)
    void go([], requirement, '')
  }

  async function sendAnswers(qs: EngineQuestion[]) {
    const fresh = qs.map((q) => ({ question: q.question, answer: (draft[q.question] ?? '').trim() })).filter((a) => a.answer !== '')
    if (fresh.length === 0) return
    setDraft({})
    await go([...answers, ...fresh], asked, report?.module || '')
  }

  async function approveCourses(plan: CourseAutomationPlan) {
    setBusy('approve')
    setError('')
    try {
      setReport(await approveCourseAutomation(plan))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function reportBugs(id: string) {
    setBusy('approve')
    setError('')
    try {
      setReport(await fileBugs(id))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  async function approve(id: string) {
    setBusy('approve')
    setError('')
    try {
      setReport(await approveEngine(id))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <Link href="/ai" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> AI agents
      </Link>
      <h1 className="text-xl font-semibold text-foreground">Ask the AI engine</h1>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Say what you need, in any words and any language. The engine uses an agent that already exists if there is one; otherwise it designs a new
        one from this organisation&rsquo;s real data, tries it, and asks your permission before switching it on. It never invents data.
      </p>

      <section className="mt-5 rounded-lg border border-border bg-card p-4">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="req">What do you need?</label>
        <textarea
          id="req"
          value={requirement}
          onChange={(e) => setRequirement(e.target.value)}
          rows={3}
          placeholder="For example: show pending leave requests by status"
          className="mt-1 w-full rounded-md border border-border bg-background p-2 text-sm"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          {EXAMPLES.map((x) => (
            <button key={x} type="button" onClick={() => setRequirement(x)} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted">
              {x}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={busy !== '' || requirement.trim().length < 3}
          onClick={start}
          className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy === 'run' && <Loader2 className="size-4 animate-spin" />}
          Do it
        </button>
        {busy === 'run' && <p className="mt-2 text-xs text-muted-foreground">The engine is checking the agents and your data. This can take a minute or two.</p>}
      </section>

      {mine.length > 0 && (
        <section className="mt-5 rounded-lg border border-border bg-card p-4" data-testid="my-automations">
          <h2 className="text-sm font-semibold text-foreground">Already working for you</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">A new record that fits one of these is picked up by itself; you do not need to ask again.</p>
          <ul className="mt-2 space-y-2">
            {mine.map((m) => (
              <li key={m.source} className="text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">Courses from your {m.label.toLowerCase()} <span className={`ml-1 rounded px-1.5 py-0.5 text-[10px] ${m.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{m.enabled ? 'ON' : 'OFF'}</span></span>
                  <Link href={`/ai/competency-autopilot${m.source === 'competency' ? '' : `?source=${m.source}`}`} className="text-xs text-primary hover:underline">Open progress</Link>
                </div>
                {(m.jobs ?? []).map((j) => (
                  <p key={j.id} className="text-xs text-muted-foreground">
                    {j.requirement || `All ${m.label.toLowerCase()}`}{j.filters.length > 0 ? ` (${j.filters.map((f) => `${f.name}: ${f.value}`).join(', ')})` : ''} · {j.done} of {j.total} have a course
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <div className="mt-4 flex gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      )}

      <JobRoleTasks disabled={busy !== ''} onStart={(text) => void runTask(text)} />

      {agents.length > 0 && (
        <div className="mt-4 rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Your agents</h2>
          <ul className="mt-2 space-y-2">
            {agents.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
                <span><span className="font-medium text-foreground">{a.name}</span><br /><span className="text-xs text-muted-foreground">{a.requirement}</span></span>
                <button type="button" disabled={busy !== ''} onClick={() => void runTask(requirement.trim() || a.requirement, a.id)} className="shrink-0 rounded-md border border-border px-3 py-1 text-xs hover:bg-muted">Use again</button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Write new details in the box above before pressing Use again, or leave it empty to repeat.</p>
        </div>
      )}

      {report?.task && <div className="mt-5"><TaskPanel key={report.task.id} initial={report.task} /></div>}

      {report && !report.task && <Run report={report} draft={draft} setDraft={setDraft} busy={busy} onAnswer={sendAnswers} onApprove={approve} onFileBugs={reportBugs} onApproveCourses={approveCourses} onPick={(t) => { setRequirement(t); setAnswers([]); void go([], t, report.module) }} />}
    </main>
  )
}

function Run({
  report, draft, setDraft, busy, onAnswer, onApprove, onFileBugs, onApproveCourses, onPick,
}: {
  report: EngineReport
  draft: Record<string, string>
  setDraft: (d: Record<string, string>) => void
  busy: string
  onAnswer: (qs: EngineQuestion[]) => void
  onApprove: (id: string) => void
  onFileBugs: (id: string) => void
  onApproveCourses: (plan: CourseAutomationPlan) => void
  onPick: (text: string) => void
}) {
  const tone = report.status === 'failed' || report.status === 'cannot' ? 'border-red-200 bg-red-50 text-red-900' : report.status === 'answered' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-border bg-card text-foreground'
  return (
    <section className="mt-5 space-y-4" data-testid="engine-report">
      {report.answer && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4" data-testid="engine-answer">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Answer</p>
          <p className="mt-1 text-base leading-7 font-medium text-foreground">{report.answer}</p>
          <p className="mt-1 text-xs text-muted-foreground">From the figures below, read from your own data. Nothing was made up.</p>
        </div>
      )}

      <div className={`rounded-lg border p-4 ${tone}`}>
        <p className="text-sm font-medium">{report.message}</p>
        {report.next && <p className="mt-1 text-xs opacity-80">What to do next: {report.next}</p>}
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <Bot className="size-3.5" /> What the engine did{report.module ? ` · ${report.module}` : ''}
        </h2>
        <ol className="mt-2 space-y-1.5">
          {report.steps.map((s, i) => (
            <li key={i} className="flex gap-2 text-sm">
              {s.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" />}
              <span><span className="font-medium text-foreground">{s.label}.</span> <span className="text-muted-foreground">{s.detail}</span></span>
            </li>
          ))}
        </ol>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-md bg-muted/40 p-3 text-xs" data-testid="engine-agents">
            <p className="font-medium text-foreground">
              Agents: {report.agent_summary.existing} existing · {report.agent_summary.new} new
            </p>
            {report.agents.length === 0 ? <p className="mt-1 text-muted-foreground">No agent was needed for this step.</p> : (
              <ul className="mt-1 space-y-1">
                {report.agents.map((a, i) => (
                  <li key={i} className="text-muted-foreground">
                    <span className="font-medium text-foreground">{a.name}</span>{' '}
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${a.origin === 'existing' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {a.origin === 'existing' ? 'already in the engine' : 'new — saved to the engine when switched on'}
                    </span>
                    {a.job ? <span> — {a.job}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-md bg-muted/40 p-3 text-xs" data-testid="engine-model">
            <p className="flex items-center gap-1 font-medium text-foreground"><Cpu className="size-3.5" /> Model</p>
            <p className="mt-1 text-muted-foreground">
              {report.model.calls === 0 ? 'No AI call was needed.' : `${report.model.calls} call(s) to ${report.model.used.join(', ') || 'the AI model'}`} · {report.seconds}s in total{report.model.calls > 0 && report.model.waited_seconds !== undefined ? ` (${report.model.waited_seconds}s waiting for the model)` : ''}
            </p>
          </div>
        </div>
      </div>

      {report.status === 'need_info' && report.questions && (
        <div className="rounded-lg border border-border bg-card p-4" data-testid="engine-questions">
          <h2 className="text-sm font-semibold text-foreground">I need this to continue</h2>
          <div className="mt-2 space-y-3">
            {report.questions.map((q) => (
              <div key={q.question}>
                <p className="text-sm text-foreground">{q.question}</p>
                {q.why && <p className="text-xs text-muted-foreground">{q.why}</p>}
                {q.options ? (
                  <select value={draft[q.question] ?? ''} onChange={(e) => setDraft({ ...draft, [q.question]: e.target.value })} className="mt-1 w-full rounded-md border border-border bg-background p-2 text-sm">
                    <option value="">Choose…</option>
                    {q.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                ) : (
                  <input value={draft[q.question] ?? ''} onChange={(e) => setDraft({ ...draft, [q.question]: e.target.value })} className="mt-1 w-full rounded-md border border-border bg-background p-2 text-sm" />
                )}
              </div>
            ))}
          </div>
          <button type="button" disabled={busy !== ''} onClick={() => onAnswer(report.questions ?? [])} className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'run' && <Loader2 className="size-4 animate-spin" />} Send and continue
          </button>
        </div>
      )}

      {report.status === 'suggest' && report.suggestions && (
        <div className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Pick one</h2>
          <ul className="mt-2 space-y-2">
            {report.suggestions.map((s) => (
              <li key={s.title} className="flex items-start justify-between gap-3 text-sm">
                <span><span className="font-medium text-foreground">{s.title}</span><br /><span className="text-xs text-muted-foreground">{s.description}</span></span>
                <button type="button" onClick={() => onPick(s.title + '. ' + s.description)} className="shrink-0 rounded-md border border-border px-3 py-1 text-xs hover:bg-muted">Do this</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.result && <Result r={report.result} />}

      {report.qa && <QaResult qa={report.qa} />}

      {report.status === 'needs_approval' && report.qa && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="engine-qa-permission">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900"><ShieldCheck className="size-4" /> Permission needed</p>
          <p className="mt-1 text-sm text-amber-900">{report.permission}</p>
          <button type="button" disabled={busy !== ''} onClick={() => onFileBugs(report.qa!.id)} className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'approve' && <Loader2 className="size-4 animate-spin" />} Yes, report them to the development team
          </button>
        </div>
      )}

      {report.change && <ChangeApproval key={report.change.change_id} change={report.change} permission={report.permission} />}

      {report.status === 'needs_approval' && report.automation_id && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="engine-permission">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900"><ShieldCheck className="size-4" /> Permission needed</p>
          <p className="mt-1 text-sm text-amber-900">{report.permission}</p>
          <button type="button" disabled={busy !== ''} onClick={() => onApprove(report.automation_id as string)} className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'approve' && <Loader2 className="size-4 animate-spin" />} Yes, switch it on and run it
          </button>
        </div>
      )}

      {report.course_automation && <CoursePlan plan={report.course_automation} />}

      {report.status === 'needs_approval' && report.course_automation && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="engine-course-permission">
          <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900"><ShieldCheck className="size-4" /> Permission needed</p>
          <p className="mt-1 text-sm text-amber-900">{report.permission}</p>
          <button type="button" disabled={busy !== ''} onClick={() => onApproveCourses(report.course_automation as CourseAutomationPlan)} className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'approve' && <Loader2 className="size-4 animate-spin" />} Yes, make these courses
          </button>
        </div>
      )}

      {report.status === 'answered' && report.action && (
        <Link href={report.action.href} className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{report.action.label}</Link>
      )}

      {report.status === 'open_screen' && report.action && (
        <Link href={report.action.href} className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{report.action.label}</Link>
      )}
    </section>
  )
}

function ChangeApproval({ change, permission }: { change: PendingChange; permission?: string }) {
  const [state, setState] = useState<'waiting' | 'writing' | 'written' | 'undone'>('waiting')
  const [error, setError] = useState('')

  async function run(steps: ('approve' | 'apply' | 'undo')[], done: 'written' | 'undone') {
    const before = state
    setState('writing')
    setError('')
    try {
      for (const step of steps) await stepChange(change.automation_id, change.change_id, step)
      setState(done)
    } catch (e) {
      setError(describeAiError(e))
      setState(before)
    }
  }

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="engine-change">
      <p className="flex items-center gap-1.5 font-medium"><ShieldCheck className="size-4" /> {change.table}.{change.column} → “{change.value}” on {change.count} record(s)</p>
      <p className="mt-1 text-xs">Record ids include: {change.sample_ids.join(', ')}</p>
      {state === 'waiting' && <p className="mt-2">{permission}</p>}
      {state === 'written' && <p className="mt-2 font-medium">Written. The old values are saved.</p>}
      {state === 'undone' && <p className="mt-2 font-medium">Undone: the old values are back (records edited since were left as they are).</p>}
      {error && <p className="mt-2 text-red-700" role="alert">{error}</p>}
      {(state === 'waiting' || state === 'writing') && (
        <button type="button" disabled={state === 'writing'} onClick={() => run(['approve', 'apply'], 'written')} className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50">
          {state === 'writing' && <Loader2 className="size-4 animate-spin" />} Yes, change {change.count} record(s)
        </button>
      )}
      {state === 'written' && (
        <button type="button" onClick={() => run(['undo'], 'undone')} className="mt-3 rounded-md border border-amber-400 px-4 py-2 font-medium">Undo</button>
      )}
    </div>
  )
}

function QaResult({ qa }: { qa: QaReport }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4" data-testid="engine-qa">
      <h2 className="text-sm font-semibold text-foreground">Test result</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {qa.tested} of {qa.available} screen APIs tested · {qa.passed} passed · {qa.bugs.length} failed · {qa.slow.length} slow · {qa.not_tested.length} need a filter or a permission
      </p>
      {[{ title: 'Bugs', list: qa.bugs }, { title: 'Slow (over 5 seconds)', list: qa.slow }].map((g) => g.list.length > 0 && (
        <div key={g.title} className="mt-3">
          <p className="text-sm font-medium text-foreground">{g.title}</p>
          <ul className="mt-1 space-y-1 text-xs text-muted-foreground">
            {g.list.map((b) => (
              <li key={b.uri}><span className="font-medium text-foreground">/{b.uri}</span> · HTTP {b.status} · {b.ms} ms{b.detail ? <span className="block break-words">{b.detail}</span> : null}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function CoursePlan({ plan }: { plan: CourseAutomationPlan }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4" data-testid="engine-course-plan">
      <h2 className="text-sm font-semibold text-foreground">Courses from your {plan.source_label.toLowerCase()}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {plan.filter_labels.length === 0 ? `Every one of your ${plan.source_label.toLowerCase()}` : plan.filter_labels.map((f) => `${f.name}: ${f.value}`).join(' · ')}
        {plan.language ? ` · in ${plan.language}` : ''}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-muted/40 p-2"><div className="text-xl font-bold">{plan.total}</div><div className="text-[11px] text-muted-foreground">match</div></div>
        <div className="rounded-md bg-muted/40 p-2"><div className="text-xl font-bold text-emerald-600">{plan.done}</div><div className="text-[11px] text-muted-foreground">already have a course</div></div>
        <div className="rounded-md bg-muted/40 p-2"><div className="text-xl font-bold text-amber-600">{plan.todo}</div><div className="text-[11px] text-muted-foreground">will get one</div></div>
      </div>
      {plan.sample.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground"><span className="font-medium text-foreground">First in line: </span>{plan.sample.join(', ')}{plan.todo > plan.sample.length ? ' …' : ''}</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{plan.pace}</p>
    </div>
  )
}

function Result({ r }: { r: NonNullable<EngineReport['result']> }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4" data-testid="engine-result">
      <h2 className="text-sm font-semibold text-foreground">From your real data</h2>
      <p className="mt-1 text-sm text-muted-foreground">{r.summary}</p>
      {r.tables.map((t) => (
        <div key={t.name} className="mt-3 text-sm">
          <p className="font-medium text-foreground">{t.name} <span className="text-xs font-normal text-muted-foreground">· {t.total.toLocaleString()} record(s)</span></p>
          {t.breakdown && (
            <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
              {t.breakdown.values.map((v) => <li key={v.value} className="flex justify-between"><span>{t.breakdown?.by}: {v.value}</span><span className="font-medium text-foreground">{v.count}</span></li>)}
            </ul>
          )}
          {t.missing.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">Missing: {t.missing.map((m) => `${m.column} ${m.missing} (${m.percent}%)`).join(', ')}</p>
          )}
        </div>
      ))}
      {r.refused.length > 0 && <p className="mt-2 text-xs text-red-700">Not read: {r.refused.join('; ')}</p>}
    </div>
  )
}
