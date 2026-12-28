'use client'

import { useState } from 'react'
import { Bot, CheckCircle2, Circle, Loader2, Play } from 'lucide-react'
import { ActivateRoleAgent } from '@/components/ai-stack/role-agents-panel'
import type { NewAgent } from '@/lib/intelligence/ai-engine'

function Step({ done, label, note }: { done: boolean; label: string; note: string }) {
  return (
    <li className="flex items-start gap-2">
      {done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <span><span className="font-medium">{label}</span> <span className="text-muted-foreground">{note}</span></span>
    </li>
  )
}

/**
 * No agent fitted the requirement, so one was made from it and saved in the organisation's agents. Three small steps, one at a time:
 * saved → switched on by the person → it does the work. Nothing is done before the person switches it on.
 */
export function NewAgentPanel({ agent, busy, onStart }: { agent: NewAgent; busy: boolean; onStart: (key: string) => void }) {
  const [status, setStatus] = useState(agent.status)
  const active = status === 'deployed'

  return (
    <section className="rounded-xl border bg-card p-5 text-sm" data-testid="new-agent">
      <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
        <Bot className="size-4 text-muted-foreground" /> {agent.name}
        <ActivateRoleAgent agentId={agent.id} name={agent.name} status={status} onChanged={setStatus} />
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{agent.already_existed ? 'This agent was already saved for your organisation.' : 'Made from your requirement and saved in your organisation\'s agents.'} It reads only your organisation&apos;s real data and asks before it changes anything.</p>
      <ol className="mt-3 space-y-2">
        <Step done label="1. Agent saved" note="You can see it any time in “Open all agents”." />
        <Step done={active} label="2. Switch it on" note={active ? 'It is active.' : 'Use the Switch on button above. Until then it does no work.'} />
        <Step done={false} label="3. It does the work" note="It uses your data, and tells you what was done and what could not be, with the reason." />
      </ol>
      <button type="button" disabled={!active || busy} onClick={() => onStart(agent.key)} className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {busy ? 'Working…' : 'Start the work'}
      </button>
      {!active && <p className="mt-2 text-xs text-muted-foreground">Start the work becomes available after you switch the agent on.</p>}
    </section>
  )
}
