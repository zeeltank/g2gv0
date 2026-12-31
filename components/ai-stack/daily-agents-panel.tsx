'use client'

/** The work approved to run every day: its last result, run now, and on/off. */

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { dailyAgents, type DailyAgent } from '@/lib/intelligence/ai-engine'
import { RecordTables } from './record-tables'

export function DailyAgentsPanel({ refresh }: { refresh: number }) {
  const [agents, setAgents] = useState<DailyAgent[]>([])
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    dailyAgents('list').then((r) => alive && setAgents(r.agents)).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [refresh])

  async function act(id: number, step: 'run' | 'switch', on?: boolean) {
    setBusy(id)
    setError('')
    try {
      setAgents((await dailyAgents(step, { id, on })).agents)
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(0)
    }
  }

  if (agents.length === 0) return null

  return (
    <section className="rounded-xl border bg-card p-5 text-sm" data-testid="daily-agents">
      <p className="text-base font-semibold text-foreground">Runs every day</p>
      <ul className="mt-3 space-y-3">
        {agents.map((a) => (
          <li key={a.id} className="rounded-lg border border-border p-3">
            <p className="font-medium text-foreground">{a.name} <span className="text-xs font-normal text-muted-foreground">· {a.on ? 'on' : 'off'}</span></p>
            <p className="text-xs text-muted-foreground">{a.requirement}</p>
            <p className="mt-1 whitespace-pre-wrap text-foreground">{a.last_at ? `${a.last_at}: ${a.answer}` : 'It has not run yet.'}</p>
            {(a.tables?.length ?? 0) > 0 && <div className="mt-2 space-y-3"><RecordTables tables={a.tables!} /></div>}
            <div className="mt-2 flex gap-3 text-xs">
              <button type="button" disabled={busy !== 0} onClick={() => act(a.id, 'run')} className="inline-flex items-center gap-1 text-primary disabled:opacity-50">{busy === a.id && <Loader2 className="size-3 animate-spin" />} Run now</button>
              <button type="button" disabled={busy !== 0} onClick={() => act(a.id, 'switch', !a.on)} className="text-muted-foreground disabled:opacity-50">{a.on ? 'Switch off' : 'Switch on'}</button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-red-700" role="alert">{error}</p>}
    </section>
  )
}
