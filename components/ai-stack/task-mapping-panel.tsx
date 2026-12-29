'use client'

/**
 * Daily tasks linked to job role tasks: see the real counts, ask for matches, tick the right ones and save them, then
 * switch the agent on so new tasks are linked by themselves. Nothing is written without a click here.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

import { AgentState } from '@/components/ai-stack/agent-state'
import { describeAiError } from '@/lib/intelligence/client'
import { taskMapping, taskMappingStatus, type TaskMapping } from '@/lib/intelligence/ai-engine'

export function TaskMappingPanel({ initial, origin }: { initial: TaskMapping; origin?: string }) {
  const [data, setData] = useState(initial)
  const [off, setOff] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  // Anything less than high confidence is left unticked: the person chooses it, it is never chosen for them.
  const ticked = (s: TaskMapping['suggestions'][number]) => !(off[s.task_id] ?? s.confidence !== 'high')
  const chosen = data.suggestions.filter(ticked).map((s) => s.task_id)

  async function act(name: string, work: () => Promise<TaskMapping>, done?: (r: TaskMapping) => string) {
    setBusy(name)
    setError('')
    setNote('')
    try {
      const r = await work()
      setData(r)
      if (done) setNote(done(r))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  // The agent works on the server and may have moved on since this card was drawn: the card keeps reading its real state.
  useEffect(() => {
    const read = () => void taskMappingStatus().then(setData).catch(() => undefined)
    read()
    const timer = setInterval(read, 15000)
    return () => clearInterval(timer)
  }, [])

  const button = 'inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50'
  const plain = 'rounded-md border border-border px-4 py-2 text-sm font-medium disabled:opacity-50'
  const spin = (name: string) => busy === name && <Loader2 className="size-4 animate-spin" />

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" data-testid="task-mapping">
      <div>
        <p className="text-base font-semibold text-foreground">{data.agent_name ?? 'Daily tasks and job role tasks'}</p>
        {data.agent_name && <AgentState origin={origin} active={!!data.active} busy={busy !== ''} onActivate={() => act('activate', () => taskMapping('activate'))} />}
        <p className={`mt-1 text-xs font-medium ${data.auto ? 'text-emerald-700' : 'text-muted-foreground'}`} aria-live="polite">
          {!data.auto ? 'Not started' : data.working ? 'Checking tasks now…' : data.include_old && data.not_checked > 0 ? 'Working by itself' : 'On: new tasks are linked by themselves'}
          {data.auto && data.last_auto ? ` · last run ${data.last_auto.at}: ${data.last_auto.linked} linked` : data.auto ? ' · starting' : ''}
        </p>
        {data.auto && data.last_auto?.error && <p className="mt-1 text-xs text-red-700">Last run stopped: {data.last_auto.error} It tries again by itself.</p>}
        <p className="mt-1 text-muted-foreground">
          {data.total} tasks · {data.linked} linked · {data.unlinked} not linked · {data.not_checked} still to check
        </p>
        {data.without_role > 0 && <p className="mt-1 text-xs text-muted-foreground">{data.without_role} cannot be matched: the person has no job role with tasks. Give them a job role first.</p>}
        {data.no_match > 0 && <p className="mt-1 text-xs text-muted-foreground">{data.no_match} fit none of the person&rsquo;s job role tasks and are left unlinked.</p>}
      </div>

      <Link href="/module/task-management/task-management-dashboard" className="block text-xs text-primary hover:underline">Open the tasks in Task Management</Link>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy !== '' || data.working || data.not_checked === 0} onClick={() => act('suggest', () => taskMapping('suggest'))}>
          {spin('suggest')} Find matches for the next 20
        </button>
        {!data.active ? null : data.auto ? (
          <button type="button" className={plain} disabled={busy !== ''} onClick={() => act('auto', () => taskMapping('auto', { on: false }))}>
            {spin('auto')} Stop
          </button>
        ) : (
          <button type="button" className={button} disabled={busy !== ''} onClick={() => act('auto', () => taskMapping('auto', { on: true, include_old: true }))}>
            {spin('auto')} Start: do all {data.not_checked} and keep doing new ones
          </button>
        )}
        {data.can_undo > 0 && (
          <button type="button" className={plain} disabled={busy !== ''} onClick={() => act('undo', () => taskMapping('undo'), (r) => `${r.removed} link(s) taken back.`)}>
            Undo saved links ({data.can_undo})
          </button>
        )}
      </div>

      {data.suggestions.length > 0 && (
        <div>
          <ul className="max-h-96 space-y-2 overflow-y-auto">
            {data.suggestions.map((s) => (
              <li key={s.task_id} className="flex gap-2 rounded-lg border border-border p-3">
                <input type="checkbox" className="mt-1" checked={ticked(s)} onChange={(e) => setOff({ ...off, [s.task_id]: !e.target.checked })} aria-label={s.task} />
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{s.task} <span className="text-xs font-normal text-muted-foreground">· {s.employee}</span></p>
                  <p className="text-foreground">→ {s.role_task}</p>
                  <p className="text-xs text-muted-foreground">{s.confidence} confidence{s.reason ? ` · ${s.reason}` : ''}</p>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className={`${button} mt-3`} disabled={busy !== '' || !data.active || chosen.length === 0} onClick={() => act('apply', () => taskMapping('apply', { task_ids: chosen.slice(0, 200) }), (r) => `${r.saved} link(s) saved.`)}>
            {spin('apply')} Save {chosen.length} link(s)
          </button>
          <p className="mt-1 text-xs text-muted-foreground">A linked task counts towards the employee&rsquo;s job role work, including competency evidence.</p>
        </div>
      )}

      <p className="border-t border-border pt-3 text-xs text-muted-foreground">
        Once started you do not need to ask again. It saves only the sure matches and leaves the others here for you. It runs while the system is in use, about every 5 minutes, even with this page closed.
      </p>

      {note && <p className="text-emerald-700" aria-live="polite">{note}</p>}
      {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
    </section>
  )
}
