'use client'

/** The person's own agents: pick one, say what it should take on, and watch it work. */

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import type { TaskState } from '@/lib/intelligence/ai-task'
import { askPersonal, personalHome, type PersonalHome } from '@/lib/intelligence/personal-agent'
import { TaskPanel } from '../engine/task-panel'

function MyAgent() {
  const isNew = useSearchParams().get('new') === '1'
  const [home, setHome] = useState<PersonalHome | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [task, setTask] = useState<TaskState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    personalHome().then(setHome).catch((e) => setError(describeAiError(e)))
  }, [])

  if (home === null) {
    return <main className="mx-auto max-w-3xl p-8 text-sm text-muted-foreground">{error || 'Loading…'}</main>
  }

  // A new agent is the one just made; otherwise the first.
  const agent = home.agents.find((x) => x.id === picked) ?? (isNew ? home.agents[home.agents.length - 1] : home.agents[0])

  async function send() {
    if (!agent || text.trim().length < 3) return
    setBusy(true)
    setError('')
    try {
      setTask(await askPersonal(agent.id, text.trim()))
      setText('')
      setHome(await personalHome())
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <h1 className="text-2xl font-semibold text-foreground">Welcome back{home.name ? `, ${home.name.split(' ')[0]}` : ''}</h1>

      <div className="flex flex-wrap gap-3">
        {home.agents.map((x) => (
          <button key={x.id} type="button" aria-pressed={agent?.id === x.id} onClick={() => { setPicked(x.id); setTask(null) }} className="w-24 text-center">
            <span className={`mx-auto flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-3xl ${agent?.id === x.id ? 'ring-2 ring-primary' : ''}`}>{x.avatar || '🤖'}</span>
            <span className="mt-1 block truncate text-sm font-medium text-foreground">{x.name}</span>
          </button>
        ))}
        <Link href="/ai/engine" className="w-24 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-dashed border-border"><Plus className="size-5 text-muted-foreground" /></span>
          <span className="mt-1 block text-sm text-muted-foreground">New agent</span>
        </Link>
      </div>

      {agent ? (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{agent.name}</span> · {agent.title}
            {isNew && ' · Hello! Pick one of these to start, or write your own.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {agent.helps.map((h) => <button key={h} type="button" onClick={() => setText(h)} className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted">{h}</button>)}
          </div>
          <dl className="space-y-1 text-xs text-muted-foreground" data-testid="agent-choices">
            {[['Must get right', agent.priorities?.join(', ')], ['Looks at', agent.areas?.join(', ')], ['Way of talking', agent.style]].map(([label, value]) =>
              value ? (
                <div key={label}><dt className="inline font-medium text-foreground">{label}: </dt><dd className="inline">{value}</dd></div>
              ) : null,
            )}
          </dl>
          <div className="rounded-2xl border bg-card p-3">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} rows={3} placeholder={`What should ${agent.name} take on?`} className="w-full resize-none bg-transparent p-1 text-sm outline-none" />
            <div className="flex justify-end">
              <button type="button" disabled={busy || text.trim().length < 3 || !home.can_work} onClick={send} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                {busy && <Loader2 className="size-4 animate-spin" />} Send
              </button>
            </div>
          </div>
          {!home.can_work && <p className="text-sm text-amber-700">Your agent is saved. Giving it work is open to administrators and HR for now.</p>}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">You have no agent yet. <Link href="/ai/engine" className="text-primary hover:underline">Ask the AI engine</Link>.</p>
      )}

      {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      {task && <TaskPanel key={task.id} initial={task} />}

      {home.recent.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-foreground">Recent</h2>
          <ul className="mt-2 space-y-2">
            {home.recent.map((r, i) => (
              <li key={i}>
                <button type="button" onClick={() => { setPicked(r.agent_id); setText(r.requirement) }} className="w-full rounded-lg border border-border p-3 text-left text-sm hover:bg-muted">
                  <span className="text-foreground">{r.requirement}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{r.agent} · {r.at}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}

export default function MyAgentPage() {
  return (
    <Suspense fallback={null}>
      <MyAgent />
    </Suspense>
  )
}
