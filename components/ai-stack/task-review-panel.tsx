'use client'

/**
 * The task check agent: it shows what it found for every completed task, approves the clear ones after one yes, keeps the
 * others pending with the reason, and then asks whether to keep doing this by itself.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

import { AgentState } from '@/components/ai-stack/agent-state'
import { describeAiError } from '@/lib/intelligence/client'
import { taskReview, taskReviewStatus, type TaskReview } from '@/lib/intelligence/ai-engine'

const APPROVALS = '/module/task-management/task-management-dashboard?tab=approvals'

export function TaskReviewPanel({ initial, origin }: { initial: TaskReview; origin?: string }) {
  const [data, setData] = useState(initial)
  const [sendBack, setSendBack] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  // The agent works on the server: the card keeps reading what it has done.
  useEffect(() => {
    const read = () => void taskReviewStatus().then(setData).catch(() => undefined)
    read()
    const timer = setInterval(read, 15000)
    return () => clearInterval(timer)
  }, [])

  async function act(name: string, work: () => Promise<TaskReview>) {
    setBusy(name)
    setError('')
    setNote('')
    try {
      const r = await work()
      setData(r)
      if (name === 'approve') setNote([`${r.approved_now ?? 0} task(s) approved.`, ...(r.refused ?? [])].join(' '))
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy('')
    }
  }

  const clear = data.preview.filter((p) => p.decision === 'approve')
  const unclear = data.preview.filter((p) => p.decision !== 'approve')
  const approved = data.history.filter((h) => h.decision === 'approve')
  const button = 'inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50'
  const plain = 'inline-flex items-center gap-1.5 rounded-md border border-border px-4 py-2 text-sm font-medium disabled:opacity-50'
  const spin = (name: string) => busy === name && <Loader2 className="size-4 animate-spin" />

  const list = (items: TaskReview['preview'], good: boolean) => (
    <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto">
      {items.map((p) => (
        <li key={p.task_id} className="rounded-lg border border-border p-3">
          <p className="font-medium text-foreground">{p.task} <span className="text-xs font-normal text-muted-foreground">· {p.employee}</span></p>
          <p className="text-xs text-muted-foreground">Submitted: {p.written || 'nothing written'}{p.attachment ? ` · file: ${p.attachment}` : ''}</p>
          <p className={`text-xs ${good ? 'text-emerald-700' : 'text-amber-700'}`}>{good ? 'Meets the task: ' : 'Missing: '}{p.remark}</p>
        </li>
      ))}
    </ul>
  )

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" data-testid="task-review">
      <div>
        <p className="text-base font-semibold text-foreground">{data.agent_name ?? 'Check and approve completed tasks'}</p>
        {data.agent_name && <AgentState origin={origin} active={!!data.active} busy={busy !== ''} onActivate={() => act('activate', () => taskReview('activate'))} />}
        <p className="mt-1 text-muted-foreground">{data.waiting} completed task(s) are not approved.</p>
        <Link href={APPROVALS} className="text-xs text-primary hover:underline">Open them in Task Management → Approvals</Link>
      </div>

      {clear.length > 0 && (
        <div>
          <p className="font-medium text-emerald-700">Ready to approve ({clear.length})</p>
          {list(clear, true)}
          <button type="button" className={`${button} mt-3`} disabled={busy !== '' || !data.active} onClick={() => act('approve', () => taskReview('approve', { task_ids: clear.map((p) => p.task_id) }))}>
            {spin('approve')} Approve these {clear.length}
          </button>
          <p className="mt-1 text-xs text-muted-foreground">Recorded as approved by you, exactly like pressing Approve on the approvals screen.</p>
        </div>
      )}

      {unclear.length > 0 && (
        <div>
          <p className="font-medium text-amber-700">Stays pending ({unclear.length})</p>
          {list(unclear, false)}
        </div>
      )}

      <button type="button" className={plain} disabled={busy !== ''} onClick={() => act('preview', () => taskReview('preview'))}>
        {spin('preview')} {data.preview.length > 0 ? 'Check again' : 'Check the waiting tasks'}
      </button>

      {note && <p className="text-emerald-700" aria-live="polite">{note}</p>}

      <div className="space-y-2 border-t border-border pt-3">
        {!data.active ? (
          <p className="text-muted-foreground">Activate the agent above to approve tasks or start automation.</p>
        ) : data.auto ? (
          <>
            <p className="font-medium text-emerald-700">
              {data.include_old ? 'Automation is on: waiting and new completed tasks are approved by themselves.' : 'Automation is on: newly completed tasks are checked by themselves.'}
            </p>
            <p className="text-xs text-muted-foreground">
              {data.last_auto ? `Last run ${data.last_auto.at}: ${data.last_auto.approved} approved, ${data.last_auto.sent_back} sent back, ${data.last_auto.left} left for you.` : 'Starting. The first results appear here in a few minutes.'}
            </p>
            {data.last_auto?.error && <p className="text-xs text-red-700">Last run stopped: {data.last_auto.error} It tries again by itself.</p>}
            <div className="flex flex-wrap gap-2">
              {!data.include_old && data.waiting > 0 && (
                <button type="button" className={button} disabled={busy !== ''} onClick={() => act('old', () => taskReview('auto', { on: true, include_old: true, send_back: data.send_back }))}>
                  {spin('old')} Also approve the clear ones among the {data.waiting} waiting
                </button>
              )}
              <button type="button" className={plain} disabled={busy !== ''} onClick={() => act('auto', () => taskReview('auto', { on: false }))}>
                {spin('auto')} Stop automation
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="font-medium text-foreground">Should I approve by myself?</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={sendBack} onChange={(e) => setSendBack(e.target.checked)} />
              <span>Also send newly completed unclear tasks back to the employee with the reason <span className="block text-xs text-muted-foreground">Tasks already waiting are never sent back. Unticked, everything unclear stays pending.</span></span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy !== ''} onClick={() => act('old', () => taskReview('auto', { on: true, include_old: true, send_back: sendBack }))}>
                {spin('old')} Yes: the {data.waiting} waiting now and new ones
              </button>
              <button type="button" className={plain} disabled={busy !== ''} onClick={() => act('auto', () => taskReview('auto', { on: true, send_back: sendBack }))}>
                {spin('auto')} Yes: only new ones
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Only tasks whose submitted work clearly shows they were done are approved, in your name. The agent cannot take an approval back. It runs while the system is in use, about every 5 minutes.
            </p>
          </>
        )}
      </div>

      {data.history.length > 0 && (
        <div>
          <p className="text-xs font-medium text-foreground">Done so far: {approved.length} approved, {data.history.length - approved.length} not approved</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto text-xs text-muted-foreground">
            {data.history.map((h, i) => <li key={i}>{h.at} · {h.task} · {h.employee} · {h.outcome}{h.decision === 'approve' ? '' : ` · ${h.remark}`}</li>)}
          </ul>
        </div>
      )}

      {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
    </section>
  )
}
