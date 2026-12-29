'use client'

/**
 * Daily tasks linked to job role tasks: see the real counts, ask for matches, tick the right ones and save them, then
 * switch the agent on so new tasks are linked by themselves. Nothing is written without a click here.
 */

import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { taskMapping, type TaskMapping } from '@/lib/intelligence/ai-engine'

export function TaskMappingPanel({ initial }: { initial: TaskMapping }) {
  const [data, setData] = useState(initial)
  const [off, setOff] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const stop = useRef(false)

  // A low-confidence match is left unticked: the person chooses it, it is never chosen for them.
  const ticked = (s: TaskMapping['suggestions'][number]) => !(off[s.task_id] ?? s.confidence === 'low')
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

  // Batch after batch until nothing is left, Stop is pressed, or something goes wrong. Each batch is saved as it goes.
  async function linkAll() {
    stop.current = false
    setBusy('old')
    setError('')
    let saved = 0
    try {
      let left = data.not_checked
      while (left > 0 && !stop.current) {
        const r = await taskMapping('old')
        setData(r)
        saved += r.saved ?? 0
        setNote(`${saved} link(s) saved, ${r.not_checked} task(s) still to check.`)
        if (r.not_checked >= left) break // no progress: do not keep calling
        left = r.not_checked
      }
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  const button = 'inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50'
  const plain = 'rounded-md border border-border px-4 py-2 text-sm font-medium disabled:opacity-50'
  const spin = (name: string) => busy === name && <Loader2 className="size-4 animate-spin" />

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" data-testid="task-mapping">
      <div>
        <p className="text-base font-semibold text-foreground">Daily tasks and job role tasks</p>
        <p className="mt-1 text-muted-foreground">
          {data.total} tasks · {data.linked} linked · {data.unlinked} not linked · {data.not_checked} still to check
        </p>
        {data.without_role > 0 && <p className="mt-1 text-xs text-muted-foreground">{data.without_role} cannot be matched: the person has no job role with tasks. Give them a job role first.</p>}
        {data.no_match > 0 && <p className="mt-1 text-xs text-muted-foreground">{data.no_match} fit none of the person&rsquo;s job role tasks and are left unlinked.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy !== '' || data.not_checked === 0} onClick={() => act('suggest', () => taskMapping('suggest'))}>
          {spin('suggest')} Find matches for the next 20
        </button>
        {busy === 'old' ? (
          <button type="button" className={plain} onClick={() => (stop.current = true)}>
            <Loader2 className="mr-1.5 inline size-4 animate-spin" /> Stop after this batch
          </button>
        ) : (
          <button type="button" className={plain} disabled={busy !== '' || data.not_checked === 0} onClick={() => void linkAll()}>
            Check all {data.not_checked} and save the sure ones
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
          <button type="button" className={`${button} mt-3`} disabled={busy !== '' || chosen.length === 0} onClick={() => act('apply', () => taskMapping('apply', { task_ids: chosen.slice(0, 200) }), (r) => `${r.saved} link(s) saved.`)}>
            {spin('apply')} Save {chosen.length} link(s)
          </button>
          <p className="mt-1 text-xs text-muted-foreground">A linked task counts towards the employee&rsquo;s job role work, including competency evidence.</p>
        </div>
      )}

      <label className="flex items-start gap-2 border-t border-border pt-3">
        <input type="checkbox" className="mt-1" checked={data.auto} disabled={busy !== ''} onChange={(e) => act('auto', () => taskMapping('auto', { on: e.target.checked, include_old: data.include_old }))} />
        <span>
          <span className="font-medium text-foreground">Keep linking new tasks by itself</span>
          <span className="block text-xs text-muted-foreground">
            Every 5 minutes, only tasks added from now, only when highly sure. The rest wait here for you. Runs on the server&rsquo;s scheduler, with this page closed too.
            {data.last_auto ? ` Last run ${data.last_auto.at}: ${data.last_auto.linked} linked.` : data.auto ? ' It has not run yet.' : ''}
          </span>
        </span>
      </label>

      <label className="flex items-start gap-2 pl-6">
        <input type="checkbox" className="mt-1" checked={data.auto && data.include_old} disabled={busy !== ''} onChange={(e) => act('auto', () => taskMapping('auto', { on: true, include_old: e.target.checked }))} />
        <span className="text-xs text-muted-foreground">Also finish the older tasks in the background, only the sure matches.</span>
      </label>

      {note && <p className="text-emerald-700" aria-live="polite">{note}</p>}
      {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
    </section>
  )
}
