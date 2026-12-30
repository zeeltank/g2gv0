'use client'

/**
 * One running task: what the agent did, what it asks, and each change waiting for a yes. While the task says "working" it
 * is moved on by itself; it stops only for the person, a finish, or a pause.
 */

import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, ShieldCheck, X } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { dailyAgents } from '@/lib/intelligence/ai-engine'
import { RecordTables } from '@/components/ai-stack/record-tables'
import { answerTask, continueTask, decideTask, rateTask, resumeTask, type TaskState } from '@/lib/intelligence/ai-task'

export function TaskPanel({ initial, onDaily }: { initial: TaskState; onDaily?: () => void }) {
  // Asked once when the work is finished; running it every day needs this click.
  const [daily, setDaily] = useState<'ask' | 'saving' | 'saved' | 'no'>('ask')
  const [task, setTask] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Record<string, string>>({})
  const running = useRef(false)
  const [wrong, setWrong] = useState<string | null>(null)

  async function act(work: () => Promise<TaskState>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      setTask(await work())
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  // An error stops the loop, so a failing server is not called again and again; "Try again" restarts it.
  useEffect(() => {
    if (task.status !== 'working' || error) return
    const next = setTimeout(() => void act(() => continueTask(task.id)), 0)
    return () => clearTimeout(next)
  }, [task, error])

  const button = 'inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50'

  return (
    <div className="space-y-4" data-testid="engine-task">
      <div className="rounded-lg border border-border bg-card p-4">
        {task.for && (
          <p className="text-xs text-muted-foreground">
            You asked: <span className="font-medium text-foreground">{task.for}</span>
          </p>
        )}
        {task.agent && (
          <p className="text-xs text-muted-foreground">
            {task.for ? 'Work done with' : 'Agent'}: <span className="font-medium text-foreground">{task.agent.name}</span> · {task.agent.origin === 'existing' ? 'already had it' : 'new'}
          </p>
        )}
        {task.plan.length > 0 && (
          <ol className="mt-2 list-decimal pl-5 text-sm text-foreground">
            {task.plan.map((p) => <li key={p}>{p}</li>)}
          </ol>
        )}
        <ul className="mt-3 space-y-1">
          {task.log.map((l, i) => (
            <li key={i} className="flex gap-2 text-sm text-muted-foreground">
              {l.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" />} {l.text}
            </li>
          ))}
        </ul>
        {busy && <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Working…</p>}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error} <button type="button" onClick={() => setError('')} className="ml-2 underline">Try again</button>
        </div>
      )}

      {task.status === 'need_info' && (
        <div className="rounded-lg border border-border bg-card p-4">
          {task.questions.map((q) => (
            <div key={q.question} className="mb-3">
              <p className="text-sm text-foreground">{q.question}</p>
              <input list={q.question} value={draft[q.question] ?? ''} onChange={(e) => setDraft({ ...draft, [q.question]: e.target.value })} className="mt-1 w-full rounded-md border border-border bg-background p-2 text-sm" />
              <datalist id={q.question}>{q.options.map((o) => <option key={o} value={o} />)}</datalist>
              {q.options.length > 0 && <p className="mt-1 text-xs text-muted-foreground">For example: {q.options.join(', ')}</p>}
            </div>
          ))}
          <button
            type="button"
            className={button}
            disabled={busy || task.questions.some((q) => !(draft[q.question] ?? '').trim())}
            onClick={() => act(() => answerTask(task.id, task.questions.map((q) => ({ question: q.question, answer: draft[q.question].trim() }))))}
          >
            Send and continue
          </button>
        </div>
      )}

      {task.status === 'needs_approval' && task.pending && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="flex items-center gap-1.5 font-medium"><ShieldCheck className="size-4" /> Permission needed</p>
          <p className="mt-1">{task.pending.say}</p>
          {task.pending.danger && <p className="mt-1 font-medium text-red-700">{task.pending.danger}</p>}
          <dl className="mt-2 space-y-0.5 text-xs">
            {Object.entries(task.pending.values).map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="font-medium">{k}:</dt><dd className="break-all">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>
            ))}
          </dl>
          <p className="mt-1 text-[11px] opacity-70">{task.pending.call}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy} className={button} onClick={() => act(() => decideTask(task.id, task.pending!.key, true))}>Yes, do it</button>
            <button type="button" disabled={busy} className="rounded-md border border-amber-400 px-4 py-2 font-medium disabled:opacity-50" onClick={() => act(() => decideTask(task.id, task.pending!.key, false))}>No</button>
          </div>
        </div>
      )}

      {(task.status === 'done' || task.status === 'cannot') && (
        <div className={`rounded-lg border p-4 text-sm ${task.status === 'done' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
          <p className="whitespace-pre-wrap font-medium">{task.answer}</p>
          {task.changed > 0 && <p className="mt-1 text-xs">{task.changed} change(s) made{task.verified ? ' and checked.' : '. Please check them on the screen; the agent could not confirm them.'}</p>}
        </div>
      )}

      {(task.status === 'done' || task.status === 'cannot') && (
        <div className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm" data-testid="task-verdict">
          {task.check && (
            <p className={task.check.ok ? 'text-emerald-700' : 'text-amber-700'}>
              {task.check.ok ? 'Checked by a second agent against your request.' : `The check still has doubts: ${task.check.problems.join(' ')}`}
            </p>
          )}
          {task.usage && (
            <p className="text-xs text-muted-foreground">
              {task.usage.seconds}s of AI time · {task.usage.ai_calls} AI calls · about {task.usage.about_tokens.toLocaleString()} tokens
            </p>
          )}
          {task.feedback?.right ? (
            <p className="text-muted-foreground">Thank you, marked as right.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-foreground">Is this right?</span>
              <button type="button" disabled={busy} className="rounded-md border border-border px-3 py-1" onClick={() => act(() => rateTask(task.id, true))}>Yes</button>
              <button type="button" disabled={busy} className="rounded-md border border-border px-3 py-1" onClick={() => setWrong('')}>No</button>
            </div>
          )}
          {wrong !== null && (
            <div className="flex flex-wrap gap-2">
              <input className="min-w-64 flex-1 rounded-md border border-border bg-background px-3 py-2" placeholder="What was wrong?" value={wrong} onChange={(e) => setWrong(e.target.value)} />
              <button type="button" disabled={busy || !wrong.trim()} className={button} onClick={() => { const note = wrong; setWrong(null); void act(() => rateTask(task.id, false, note)) }}>Fix it</button>
            </div>
          )}
        </div>
      )}

      {(task.tables?.length ?? 0) > 0 && task.status !== 'working' && (
        <div className="space-y-3 rounded-lg border border-border bg-card p-4" data-testid="task-tables">
          <p className="text-sm font-semibold text-foreground">The records, as your application returned them</p>
          <RecordTables tables={task.tables!} />
        </div>
      )}

      {task.status === 'done' && task.changed === 0 && task.repeats && daily !== 'no' && (
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          {daily === 'saved' ? (
            <p className="text-emerald-700">Saved. It now runs every day; see it in the “My agents and history” tab.</p>
          ) : (
            <>
              <p className="font-medium text-foreground">Do you want this every day?</p>
              <p className="text-xs text-muted-foreground">It runs once a day without asking again. It only reads your data; it changes and sends nothing.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={daily === 'saving'}
                  onClick={async () => {
                    setDaily('saving')
                    setError('')
                    try {
                      await dailyAgents('add', { requirement: task.daily_requirement ?? task.requirement.slice(0, 1400) })
                      setDaily('saved')
                      onDaily?.()
                    } catch (e) {
                      setError(describeAiError(e))
                      setDaily('ask')
                    }
                  }}
                >
                  Yes, run it every day
                </button>
                <button type="button" className="rounded-md border border-border px-4 py-2" onClick={() => setDaily('no')}>No</button>
              </div>
            </>
          )}
        </div>
      )}

      {task.status === 'paused' && (
        <button type="button" disabled={busy} className={button} onClick={() => act(() => resumeTask(task.id))}>Continue</button>
      )}
    </div>
  )
}
