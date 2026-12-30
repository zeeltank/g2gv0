'use client'

/**
 * Before any work starts: the agents of this organisation that already fit the requirement. The person gives the work to one of them, or
 * says to make a new agent. Whether each agent is switched on, and when it last ran, is shown so nothing is hidden.
 */

import Link from 'next/link'
import { Bot, Plus } from 'lucide-react'

import type { AgentChoice } from '@/lib/intelligence/ai-engine'

export function AgentChoicePanel({ choice, busy, onUse, onNew }: { choice: AgentChoice; busy: boolean; onUse: (key: string) => void; onNew: () => void }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm" data-testid="agent-choice">
      {choice.understanding && (
        <div className="rounded-lg border bg-muted/40 p-3" data-testid="understanding">
          <p className="text-base font-semibold">This is what I understood</p>
          <p className="mt-1">{choice.understanding.goal}</p>
          {choice.understanding.output.length > 0 && (
            <>
              <p className="mt-2 text-xs font-medium">You will get</p>
              <ol className="list-decimal pl-5 text-xs text-muted-foreground">
                {choice.understanding.output.map((o) => <li key={o}>{o}</li>)}
              </ol>
            </>
          )}
          {choice.understanding.reads.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Reads: {choice.understanding.reads.join(', ')}</p>}
          <p className="text-xs text-muted-foreground">Changes: {choice.understanding.changes}. Not what you meant? Press New request and say it again.</p>
        </div>
      )}
      <div>
        <p className="text-base font-semibold">{choice.agents.length > 0 ? 'Agents that can already do this' : 'No existing agent fits this yet'}</p>
        <p className="text-xs text-muted-foreground">Nothing is changed without asking you first.</p>
      </div>
      <ul className="space-y-2">
        {choice.agents.map((a) => (
          <li key={a.key} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <Bot className="size-4 text-muted-foreground" /> {a.name}
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-normal ${a.active ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{a.active ? 'Active' : 'Not active'}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-700">{a.kind}</span>
                </p>
                {a.purpose && <p className="mt-1 text-xs text-muted-foreground">{a.purpose}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {a.last_run ? `Last ran ${new Date(a.last_run.at).toLocaleString()} (${a.last_run.status === 'success' ? 'worked' : 'did not finish'})` : 'Has not run yet'}
                  {a.matched.length > 0 && ` · fits because of: ${a.matched.join(', ')}`}
                </p>
                {!a.active && a.why_not && <p className="mt-1 text-[11px] text-amber-800">{a.why_not} <Link href="/ai/agent-engine" className="underline">Switch it on</Link></p>}
              </div>
              <button type="button" disabled={busy || !a.active} onClick={() => onUse(a.key)} className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50">
                Use this agent
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" disabled={busy} onClick={onNew} className="inline-flex items-center gap-1.5 rounded-md border border-dashed px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50">
        <Plus className="size-3.5" /> {choice.agents.length > 0 ? 'None of these fit — do it with a new agent' : 'Yes, do this with a new agent'}
      </button>
    </section>
  )
}
