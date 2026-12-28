'use client'

/**
 * "Make an agent from a job role". Only the roles that already have the data (job description, tasks, skills with levels) and the tools are
 * offered; the person picks one and the agent is built from it. Everything comes from the signed-in organisation. The agent is stored as a
 * draft with the organisation's other agents and listed under "Agents made from job roles".
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Bot, Check, Loader2 } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { RoleTasksPanel } from '@/components/ai-stack/role-tasks-panel'
import { TaskPanel } from '@/app/ai/engine/task-panel'
import type { TaskState } from '@/lib/intelligence/ai-task'
import { buildRoleAgent, listRoleAgents, listRoleAgentRuns, setRoleAgentActive, startRoleAgentTasks, startRoleAgentWork, type MyRoleAgent, type RoleRunSummary, type RoleTasksRun, type RoleAgentBuilt, type RoleAgentList } from '@/lib/intelligence/ai-engine'

export function RoleAgentsPanel({ list, onBuilt }: { list: RoleAgentList; onBuilt: () => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [built, setBuilt] = useState<RoleAgentBuilt | null>(null)

  async function make() {
    if (picked === null) return
    setBusy(true)
    setError('')
    try {
      setBuilt(await buildRoleAgent(picked))
      onBuilt()
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(false)
    }
  }

  if (built) {
    return (
      <section className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm" data-testid="role-agent-built">
        <p className="flex items-center gap-2 text-base font-semibold text-emerald-900"><Bot className="size-5" /> {built.already_existed ? 'This agent already exists' : 'Your agent is ready'}: {built.name}</p>
        <p className="text-emerald-900">
          Built from the job role &ldquo;{built.role}&rdquo;{built.department ? ` of ${built.department}` : ''}. It knows {built.tasks} tasks and {built.skills} skills with their levels, and works with:{' '}
          <strong>{built.tools.join(', ')}</strong>.
        </p>
        <p className="text-emerald-900"><strong>What it does:</strong> it works on the tasks of this role and tells you, for each one, whether it was completed, partly done or not done, with the reason. You can also give it a request in your own words. Nothing runs by itself, and it asks before it changes anything. Find it under &ldquo;Agents made from job roles&rdquo; below, and press <strong>Do the role&apos;s tasks</strong> or <strong>Give it a request</strong>.</p>
        <p className="text-xs text-emerald-900">Saved as a <strong>{built.status}</strong> agent with your organisation&apos;s other agents.</p>
        <button type="button" className="text-xs text-blue-700 underline" onClick={() => { setBuilt(null); setPicked(null) }}>Pick another role</button>
      </section>
    )
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm" data-testid="role-agents">
      <div>
        <p className="text-base font-semibold">Job roles ready to become an agent</p>
        <p className="text-xs text-muted-foreground">
          {list.institute ? `${list.institute} · ` : ''}{list.department ? `${list.department} · ` : ''}{list.ready} of {list.total} roles have everything an agent needs:
          the <strong>data</strong> (job description, tasks, skills with levels) and the <strong>tools</strong> to act with.
          {list.not_ready > 0 && ` The other ${list.not_ready} lack some of it and are not shown.`}
        </p>
      </div>
      {list.candidates.length === 0 && <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">No job role here has all the data yet, so there is nothing to build an agent from.</p>}
      <ul className="max-h-[26rem] space-y-1.5 overflow-auto pr-1">
        {list.candidates.map((c) => (
          <li key={c.id}>
            <label className={`block cursor-pointer rounded-lg border p-3 transition-colors ${picked === c.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/40'}`}>
              <div className="flex items-start gap-3">
                <input type="radio" name="role-agent" className="mt-1" checked={picked === c.id} onChange={() => setPicked(c.id)} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{c.name}{c.agent_id !== null && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-700">agent already made</span>}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="size-3" /> Description</span>
                    <span>{c.counts.tasks} tasks</span>
                    <span>{c.counts.skills} skills with levels</span>
                    <span>{c.counts.agent_tasks} tasks the tools can do</span>
                  </p>
                </div>
              </div>
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      <button type="button" disabled={picked === null || busy} onClick={() => void make()} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {busy && <Loader2 className="size-4 animate-spin" />} Make an agent from this role
      </button>
    </section>
  )
}

/** Switch a job-role agent on or pause it. It asks first; nothing is switched on without the person's yes. */
export function ActivateRoleAgent({ agentId, name, status, onChanged }: { agentId: number; name: string; status: string; onChanged: (status: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const on = status === 'deployed'

  async function toggle() {
    const ask = on ? `Pause "${name}"? It will stop being available until you switch it on again.` : `Switch on "${name}"? It will become an active agent of your organisation. It never changes anything without asking you first.`
    if (!window.confirm(ask)) return
    setBusy(true)
    setError('')
    try {
      onChanged((await setRoleAgentActive(agentId, !on)).status)
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-normal ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{on ? 'Active' : status === 'paused' ? 'Paused' : 'Not active yet'}</span>
      <button type="button" disabled={busy} onClick={() => void toggle()} className="rounded-md border px-2 py-0.5 text-[11px] font-medium hover:bg-muted disabled:opacity-50">
        {busy ? 'Saving…' : on ? 'Pause' : 'Switch on'}
      </button>
      {error && <span className="text-[11px] text-red-700" role="alert">{error}</span>}
    </span>
  )
}

/** Every agent made from a job role in this organisation, each with the two things it can be asked to do. */
export function MyRoleAgents({ refresh }: { refresh: number }) {
  const [agents, setAgents] = useState<MyRoleAgent[] | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [text, setText] = useState('')
  // Only the agent that was clicked is busy, shows its error and shows its result.
  const [busyId, setBusyId] = useState<number | null>(null)
  const [errorOf, setErrorOf] = useState<{ id: number; message: string } | null>(null)
  const [result, setResult] = useState<{ id: number; tasks?: RoleTasksRun; work?: TaskState } | null>(null)
  const [earlier, setEarlier] = useState<Record<number, RoleRunSummary[]>>({})

  function loadEarlier(id: number) {
    listRoleAgentRuns(id).then((r) => setEarlier((m) => ({ ...m, [id]: r.runs }))).catch(() => setEarlier((m) => ({ ...m, [id]: [] })))
  }

  const load = useCallback(() => {
    listRoleAgents().then((r) => setAgents(r.agents)).catch(() => setAgents([]))
  }, [])
  useEffect(() => {
    load()
  }, [load, refresh])

  async function doTasks(id: number) {
    setBusyId(id); setErrorOf(null); setResult(null)
    try { setResult({ id, tasks: await startRoleAgentTasks(id) }) } catch (e) { setErrorOf({ id, message: describeAiError(e) }) } finally { setBusyId(null) }
  }
  async function giveRequest(id: number) {
    if (text.trim().length < 3) return
    setBusyId(id); setErrorOf(null); setResult(null)
    try { setResult({ id, work: await startRoleAgentWork(id, text.trim()) }) } catch (e) { setErrorOf({ id, message: describeAiError(e) }) } finally { setBusyId(null) }
  }

  if (!agents || agents.length === 0) return null
  return (
    <section className="rounded-xl border bg-card p-5 text-sm" data-testid="my-role-agents">
      <p className="text-base font-semibold">Agents made by the engine ({agents.length})</p>
      <p className="text-xs text-muted-foreground">Stored with your organisation&apos;s agents. <Link href="/ai/agent-engine" className="text-blue-600 underline">Open all agents</Link></p>
      <ul className="mt-2 divide-y">
        {agents.map((a) => {
          const mine = busyId === a.id
          return (
            <li key={a.id} className="py-3">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                <Bot className="size-4 text-muted-foreground" /> {a.name}
                <ActivateRoleAgent agentId={a.id} name={a.name} status={a.status} onChanged={(st) => setAgents((list) => (list ?? []).map((x) => (x.id === a.id ? { ...x, status: st } : x)))} />
              </p>
              <p className="text-xs text-muted-foreground">{a.department} · tools: {a.tools.join(', ') || 'none'}{a.created_at ? ` · made ${new Date(a.created_at).toLocaleDateString()}` : ''}</p>
              {a.status !== 'deployed' && <p className="mt-2 text-xs text-amber-800">Switch it on first. It does no work until you do.</p>}
              {a.status === 'deployed' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {a.job_role_id > 0 && <button type="button" disabled={busyId !== null} onClick={() => void doTasks(a.id)} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50">
                    {mine && <Loader2 className="size-3 animate-spin" />} {mine ? 'Starting…' : "Do the role's tasks"}
                  </button>}
                  <button type="button" disabled={busyId !== null} onClick={() => setOpenId(openId === a.id ? null : a.id)} className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50">Give it a request</button>
                </div>
              )}
              {openId === a.id && a.status === 'deployed' && (
                <div className="mt-2 flex gap-2">
                  <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell it what you need, in your own words" className="min-w-0 flex-1 rounded-md border bg-background px-3 py-1.5 text-xs" />
                  <button type="button" disabled={busyId !== null || text.trim().length < 3} onClick={() => void giveRequest(a.id)} className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50">Send</button>
                </div>
              )}
              {a.job_role_id > 0 && (
                <details className="mt-2" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) loadEarlier(a.id) }}>
                  <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Earlier work of this agent</summary>
                  {earlier[a.id] === undefined && <p className="mt-1 text-xs text-muted-foreground">Loading…</p>}
                  {earlier[a.id]?.length === 0 && <p className="mt-1 text-xs text-muted-foreground">It has not done any work yet.</p>}
                  <ul className="mt-1 space-y-1">
                    {(earlier[a.id] ?? []).map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
                        <span>{r.at ? new Date(r.at).toLocaleString() : ''} · {r.counts.completed} completed · {r.counts.partly} partly · {r.counts.not_done} not done{r.status !== 'done' ? ` · ${r.counts.queued} waiting` : ''}</span>
                        <Link href={`/ai/engine?run=${encodeURIComponent(r.id)}`} className="font-medium text-blue-600 underline">Open result</Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {errorOf?.id === a.id && <p className="mt-2 text-xs text-red-700" role="alert">{errorOf.message}</p>}
              {result?.id === a.id && result.tasks && <div className="mt-3"><RoleTasksPanel key={result.tasks.id} initial={result.tasks} /></div>}
              {result?.id === a.id && result.work && <div className="mt-3"><TaskPanel key={result.work.id} initial={result.work} /></div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
