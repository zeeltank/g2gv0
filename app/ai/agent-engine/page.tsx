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
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2 } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { fetchEngineAgents, type EngineAgent } from '@/lib/intelligence/ai-agent-run'

/** The agents that have a screen of their own. */
const SCREENS: Record<string, { href: string; label: string }> = {
  'g2g:content_generation': { href: '/ai/content-engine', label: 'Courses to create' },
  'g2g:assessment_generation': { href: '/ai/assessment-engine', label: 'Tests to create' },
}

export default function AgentEnginePage() {
  const [agents, setAgents] = useState<EngineAgent[] | null>(null)
  const [error, setError] = useState('')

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

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link
        href="/ai"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI and insights
      </Link>

      <h1 className="mt-3 text-2xl font-semibold text-foreground">AI agents</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        The agents your organisation can use, and what each one reads. An agent only lists what it would do until you
        confirm; anything it creates stays a draft until you publish it.
      </p>
      <Link href="/ai/automations" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        Build a new automation
        <ArrowRight className="size-3.5" />
      </Link>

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

      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {agents?.map((agent) => {
          const screen = SCREENS[agent.agent_key]
          const reads = agent.knowledge_sources?.tables ?? []

          return (
            <li key={agent.agent_key} className="flex flex-col rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-sm font-semibold text-card-foreground">{agent.name}</h2>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {agent.may_execute_actions ? 'Can create drafts' : 'Read only'}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{agent.purpose}</p>
              {reads.length > 0 && (
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  <span className="font-medium text-card-foreground">Reads: </span>
                  {reads.join(', ')}
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                <span className="font-medium text-card-foreground">Who can run it: </span>
                {agent.allowed_roles.join(', ')}
              </p>
              {screen && (
                <Link
                  href={screen.href}
                  className="mt-4 inline-flex items-center gap-1.5 self-start text-sm font-medium text-primary hover:underline"
                >
                  {screen.label}
                  <ArrowRight className="size-3.5" />
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
