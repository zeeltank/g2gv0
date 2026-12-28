'use client'

/**
 * AI agents — what the shared engine can run for this organisation, what each agent reads, and who may run it.
 *
 * WHAT THIS SCREEN PROMISES, IN PLAIN WORDS
 *
 * The list is the engine's own registry, read live: nothing here is typed in. For each agent it shows what it is for,
 * which of your data it reads (the tables, never anything from another product), and which roles may run it. The two
 * agents that can create drafts have a button to their own screen, where every action asks first.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, Play } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { ActivateRoleAgent } from '@/components/ai-stack/role-agents-panel'
import { listRoleAgents, type MyRoleAgent } from '@/lib/intelligence/ai-engine'
import { fetchEngineAgents, runAgent, type AgentRunOutcome, type EngineAgent } from '@/lib/intelligence/ai-agent-run'

/** The agents that have a screen of their own. */
const SCREENS: Record<string, { href: string; label: string }> = {
  'g2g:content_generation': { href: '/ai/content-engine', label: 'Courses to create' },
  'g2g:assessment_generation': { href: '/ai/assessment-engine', label: 'Tests to create' },
}

/** "Try it": the agent reads this organisation's data and reports. It only lists what it would do; nothing is created or changed. */
function TryIt({ agent }: { agent: EngineAgent }) {
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<AgentRunOutcome | null>(null)
  const [error, setError] = useState('')

  async function go() {
    setBusy(true)
    setError('')
    setOut(null)
    try {
      setOut(await runAgent(agent.agent_key, {}, agent.module || 'lms', agent.product || 'g2g'))
    } catch (cause) {
      setError(describeAiError(cause, 'This agent could not be run.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 border-t pt-3">
      <button type="button" disabled={busy} onClick={() => void go()} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Try it on my data
      </button>
      {error && <p role="alert" className="mt-2 rounded-md bg-red-50 p-2 text-xs text-red-800">{error}</p>}
      {out && (
        <div className={`mt-2 rounded-md p-2 text-xs ${out.status === 'completed' ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`} data-testid="agent-try-result">
          <p className="font-medium">{out.status === 'completed' ? 'Worked' : out.status === 'rejected' ? 'Not allowed for your role' : 'Could not finish'}</p>
          <p className="mt-0.5">{out.summary || out.error || 'No details were returned.'}</p>
          {out.error && out.summary && <p className="mt-0.5 opacity-80">Reason: {out.error}</p>}
        </div>
      )}
    </div>
  )
}

type Group = 'role' | 'builtin' | 'catalogue'
const GROUPS: { key: Group; title: string; hint: string }[] = [
  { key: 'role', title: 'Made by the engine', hint: 'Agents made from a job role or from your requirements. Switch one on to let it work.' },
  { key: 'builtin', title: 'Built into the platform', hint: 'Ready-made agents for courses, tests, quality checks and more.' },
  { key: 'catalogue', title: 'Agent catalogue', hint: 'Agents for the modules of your organisation.' },
]

export default function AgentEnginePage() {
  const [agents, setAgents] = useState<EngineAgent[] | null>(null)
  const [error, setError] = useState('')
  const [roleAgents, setRoleAgents] = useState<MyRoleAgent[]>([])
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<'all' | 'active' | 'inactive'>('all')

  useEffect(() => {
    listRoleAgents().then((r) => setRoleAgents(r.agents)).catch(() => setRoleAgents([]))
  }, [])

  useEffect(() => {
    let cancelled = false

    fetchEngineAgents()
      .then((res) => {
        if (!cancelled) setAgents(res.agents)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'The agents could not be loaded.'))
      })

    return () => {
      cancelled = true
    }
  }, [])

  const roleMade = (key: string) => roleAgents.find((r) => r.key === key)
  const groupOf = (a: EngineAgent): Group => (roleMade(a.agent_key) ? 'role' : a.agent_key.startsWith('agentic:') ? 'catalogue' : 'builtin')

  const shown = (agents ?? []).filter((a) => {
    if (only === 'active' && !a.available) return false
    if (only === 'inactive' && a.available) return false
    const t = q.trim().toLowerCase()
    return t === '' || `${a.name} ${a.purpose} ${a.module}`.toLowerCase().includes(t)
  })
  const total = agents?.length ?? 0
  const active = (agents ?? []).filter((a) => a.available).length

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link
        href="/ai"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI and insights
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">AI agents</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            The agents your organisation can use, and what each one reads. Press <strong>Try it on my data</strong> to see what an agent does. An agent only
            lists what it would do until you confirm; anything it creates stays a draft until you publish it.
          </p>
        </div>
        <Link href="/ai/engine" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          Give an agent some work
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {error && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {!agents && !error && (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      )}

      {agents && (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[['Agents', total], ['Active', active], ['Made by the engine', roleAgents.length]].map(([label, n]) => (
              <div key={String(label)} className="rounded-xl border bg-card p-4">
                <p className="text-2xl font-semibold text-foreground">{n}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an agent" aria-label="Search an agent" className="w-full max-w-xs rounded-lg border bg-background px-3 py-2 text-sm" />
            {(['all', 'active', 'inactive'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setOnly(k)} className={`rounded-full border px-3 py-1.5 text-xs ${only === k ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
                {k === 'all' ? 'All' : k === 'active' ? 'Active' : 'Not active'}
              </button>
            ))}
          </div>

          {GROUPS.map((g) => {
            const list = shown.filter((a) => groupOf(a) === g.key)
            if (list.length === 0) return null
            return (
              <section key={g.key} className="mt-7">
                <h2 className="text-base font-semibold text-foreground">{g.title} <span className="text-sm font-normal text-muted-foreground">({list.length})</span></h2>
                <p className="text-xs text-muted-foreground">{g.hint}</p>
                <ul className="mt-3 grid gap-4 md:grid-cols-2">
                  {list.map((agent) => {
                    const screen = SCREENS[agent.agent_key]
                    const reads = agent.knowledge_sources?.tables ?? []
                    const mine = roleMade(agent.agent_key)

                    return (
                      <li key={agent.agent_key} className="flex flex-col rounded-xl border border-border bg-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-sm font-semibold text-card-foreground">{agent.name}</h3>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${agent.available ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                            {agent.available ? 'Active' : 'Not active'}
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-6 text-muted-foreground">{agent.purpose}</p>
                        <p className="mt-2 text-xs text-muted-foreground">{agent.may_execute_actions ? 'Can create drafts for you to review' : 'Reads your data and reports'}</p>
                        {mine && (
                          <p className="mt-3 text-xs">
                            <ActivateRoleAgent agentId={mine.id} name={agent.name} status={mine.status}
                              onChanged={(st) => { setRoleAgents((l) => l.map((x) => (x.key === agent.agent_key ? { ...x, status: st } : x))); setAgents((l) => (l ?? []).map((x) => (x.agent_key === agent.agent_key ? { ...x, available: st === 'deployed' } : x))) }} />
                          </p>
                        )}
                        {reads.length > 0 && (
                          <details className="mt-2">
                            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">What it reads ({reads.length})</summary>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">{reads.join(', ')}</p>
                          </details>
                        )}
                        <p className="mt-2 text-[11px] text-muted-foreground">Who can run it: {agent.allowed_roles.join(', ')}</p>
                        <TryIt agent={agent} />
                        {screen && (
                          <Link href={screen.href} className="mt-3 inline-flex items-center gap-1.5 self-start text-sm font-medium text-primary hover:underline">
                            {screen.label}
                            <ArrowRight className="size-3.5" />
                          </Link>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
          {shown.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No agent matches. Clear the search or the filter.</p>}
        </>
      )}
    </div>
  )
}
