'use client'

/**
 * The tasks of a job role, one after another. While the agent works the person sees which task it is on; when it is done, a summary says how many
 * were completed, partly done or not done, and every task shows its status, the reason, and the data of the organisation that was read for it.
 * The written results are drafts for a person to review.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, CircleDashed, Loader2, Minus, X } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { continueRoleTasks, type RoleTask, type RoleTasksRun } from '@/lib/intelligence/ai-engine'

const BLOCKER: Record<string, string> = {
  not_enough_data: 'Not enough data',
  needs_person: 'Needs a person',
  needs_system: 'Needs another system',
}

const STATUS: Record<RoleTask['status'], { text: string; chip: string; icon: typeof Check; ring: string }> = {
  completed: { text: 'Completed', chip: 'bg-emerald-100 text-emerald-800', icon: Check, ring: 'bg-emerald-500 text-white' },
  partly: { text: 'Partly done', chip: 'bg-amber-100 text-amber-800', icon: Minus, ring: 'bg-amber-500 text-white' },
  not_done: { text: 'Not done', chip: 'bg-red-100 text-red-800', icon: X, ring: 'bg-red-500 text-white' },
  queued: { text: 'Waiting', chip: 'bg-slate-100 text-slate-700', icon: CircleDashed, ring: 'bg-muted text-muted-foreground' },
}

type Filter = 'all' | RoleTask['status']

export function RoleTasksPanel({ initial }: { initial: RoleTasksRun }) {
  const [run, setRun] = useState<RoleTasksRun>(initial)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const busy = useRef(false)

  async function step() {
    if (busy.current) return
    busy.current = true
    setError('')
    try {
      setRun(await continueRoleTasks(run.id))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      busy.current = false
    }
  }

  useEffect(() => {
    if (run.status !== 'working' || error) return
    const t = setTimeout(() => void step(), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, error])

  const c = run.counts
  const finished = c.total - c.queued
  const shown = useMemo(() => (filter === 'all' ? run.tasks : run.tasks.filter((t) => t.status === filter)), [run.tasks, filter])
  const groups = useMemo(() => {
    const by = new Map<string, RoleTask[]>()
    for (const t of shown) by.set(t.function || 'Tasks', [...(by.get(t.function || 'Tasks') ?? []), t])
    return [...by.entries()]
  }, [shown])
  const missing = run.tasks.filter((t) => t.blocker === 'not_enough_data').length
  const person = run.tasks.filter((t) => t.blocker === 'needs_person' || t.blocker === 'needs_system').length

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" data-testid="role-tasks">
      <header>
        <p className="text-xs font-medium tracking-wide text-primary uppercase">Tasks of the job role</p>
        <h2 className="text-lg font-semibold">{run.role.name}</h2>
        <p className="text-xs text-muted-foreground">
          {run.role.department ? `${run.role.department} · ` : ''}{c.total} tasks{run.total_tasks > c.total ? ` (the first ${c.total} of the role's ${run.total_tasks}; the rest were not taken up in this run)` : ''}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([['completed', c.completed], ['partly', c.partly], ['not_done', c.not_done], ['queued', c.queued]] as const).map(([k, n]) => (
          <button key={k} type="button" onClick={() => setFilter(filter === k ? 'all' : k)} className={`rounded-xl border p-3 text-left transition-colors ${filter === k ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'}`}>
            <span className="block text-2xl font-semibold">{n}</span>
            <span className="block text-xs text-muted-foreground">{STATUS[k].text}</span>
          </button>
        ))}
      </div>

      <div>
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round((finished / Math.max(1, c.total)) * 100)}%` }} /></div>
        {run.status === 'working' && !error && (
          <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Working on tasks {finished + 1} to {Math.min(c.total, finished + 3)} of {c.total}…</p>
        )}
        {run.status === 'done' && (
          <p className="mt-2 text-xs font-medium text-emerald-700">
            All {c.total} tasks have been looked at. The result is saved: open it any time from <Link className="underline" href={`/ai/engine?run=${encodeURIComponent(run.id)}`}>this link</Link> or from the agent&apos;s &ldquo;Earlier work&rdquo;.
          </p>
        )}
      </div>

      {(run.status === 'paused' || error) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {error || run.message}{' '}
          <button type="button" className="font-medium underline" onClick={() => { setError(''); setRun({ ...run, status: 'working' }) }}>Continue</button>
        </div>
      )}

      {run.status === 'done' && (missing > 0 || person > 0) && (
        <div className="rounded-lg bg-muted/50 p-3 text-xs" data-testid="role-tasks-next">
          <p className="font-medium text-foreground">What this means for you</p>
          {missing > 0 && <p className="mt-1">{missing} task(s) could not be done because your organisation has no data for them yet. Each one says which data is missing.</p>}
          {person > 0 && <p className="mt-1">{person} task(s) need a person or another system; the agent cannot do those from here.</p>}
        </div>
      )}

      {run.status === 'done' && run.tasks.some((t) => !t.eso) && (
        <p className="text-xs text-muted-foreground" data-testid="role-tasks-eso">
          {run.tasks.filter((t) => t.eso).length} of {c.total} tasks have a published ESO. The others were done without an approved procedure: publish an ESO for a task and the agent will follow it next time.
        </p>
      )}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter tasks">
        {([['all', `All (${c.total})`], ['completed', `Completed (${c.completed})`], ['partly', `Partly (${c.partly})`], ['not_done', `Not done (${c.not_done})`]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs ${filter === k ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</button>
        ))}
      </div>

      <div className="space-y-4">
        {groups.length === 0 && <p className="text-xs text-muted-foreground">No task here.</p>}
        {groups.map(([fn, list]) => (
          <div key={fn} className="overflow-hidden rounded-xl border">
            <p className="bg-muted/50 px-4 py-2 text-xs font-semibold">{fn}</p>
            <ul className="divide-y">
              {list.map((t) => {
                const S = STATUS[t.status]
                const Icon = S.icon
                return (
                  <li key={t.n} className="flex gap-3 px-4 py-3">
                    <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${S.ring}`}><Icon className="size-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t.n}. {t.task}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${S.chip}`}>{S.text}</span>
                        {t.status !== 'queued' && (
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${t.eso ? 'bg-violet-100 text-violet-800' : 'bg-slate-100 text-slate-600'}`}>
                            {t.eso ? `Done by ESO #${t.eso.id} v${t.eso.version}` : 'No published ESO'}
                          </span>
                        )}
                        {t.blocker && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">{BLOCKER[t.blocker]}</span>}
                      </p>
                      {t.reason && <p className="mt-1 text-xs text-foreground/80">{t.reason}</p>}
                      {t.status !== 'queued' && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {t.data && t.data.length > 0 ? `Data read from your organisation: ${t.data.map((d) => `${d.source} (${d.total} rows)`).join(', ')}` : 'No data of your organisation relates to this task.'}
                        </p>
                      )}
                      {t.deliverable && (
                        <details className="mt-1.5">
                          <summary className="cursor-pointer text-xs text-blue-600">Read the written result (draft)</summary>
                          <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap">{t.deliverable}</pre>
                        </details>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{run.note}</p>
    </section>
  )
}
