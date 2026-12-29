'use client'

/** The task check agent: see what it would do ("Check now" writes nothing), then give the one approval that switches it on. */

import { useState } from 'react'
import { Loader2 } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { taskReview, type TaskReview } from '@/lib/intelligence/ai-engine'

export function TaskReviewPanel({ initial }: { initial: TaskReview }) {
  const [data, setData] = useState(initial)
  const [sendBack, setSendBack] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function act(work: () => Promise<TaskReview>) {
    setBusy(true)
    setError('')
    try {
      setData(await work())
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm" data-testid="task-review">
      <div>
        <p className="text-base font-semibold text-foreground">Check and approve completed tasks</p>
        <p className="mt-1 text-muted-foreground">{data.waiting} completed task(s) are not approved.</p>
      </div>

      <button type="button" disabled={busy} onClick={() => act(() => taskReview('preview'))} className="inline-flex items-center gap-1.5 rounded-md border border-border px-4 py-2 font-medium disabled:opacity-50">
        {busy && <Loader2 className="size-4 animate-spin" />} Check now (changes nothing)
      </button>

      {data.preview.length > 0 && (
        <ul className="max-h-80 space-y-2 overflow-y-auto">
          {data.preview.map((p) => (
            <li key={p.task_id} className="rounded-lg border border-border p-3">
              <p className="font-medium text-foreground">{p.task} <span className="text-xs font-normal text-muted-foreground">· {p.employee}</span></p>
              <p className={`text-xs ${p.decision === 'approve' ? 'text-emerald-700' : 'text-amber-700'}`}>{p.decision === 'approve' ? 'Would approve' : 'Would ask'}: {p.remark}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2 border-t border-border pt-3">
        {!data.auto && (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={sendBack} onChange={(e) => setSendBack(e.target.checked)} />
            <span>Send unclear tasks back to the employee with the remark <span className="block text-xs text-muted-foreground">The task becomes “On Hold” until it is completed again. Unticked, it just waits for you.</span></span>
          </label>
        )}
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={data.auto} disabled={busy} onChange={(e) => act(() => taskReview('auto', { on: e.target.checked, send_back: sendBack }))} />
          <span>
            <span className="font-medium text-foreground">I approve: do this by itself every day</span>
            <span className="block text-xs text-muted-foreground">
              Only tasks completed from now on. Approvals are recorded in your name. Runs every 5 minutes on the server’s scheduler.
              {data.last_auto ? ` Last run ${data.last_auto.at}: ${data.last_auto.approved} approved, ${data.last_auto.sent_back} sent back.` : data.auto ? ' It has not run yet.' : ''}
            </span>
          </span>
        </label>
      </div>

      {data.history.length > 0 && (
        <ul className="max-h-60 space-y-1 overflow-y-auto text-xs text-muted-foreground">
          {data.history.map((h, i) => <li key={i}>{h.at} · {h.task} · {h.employee} · {h.outcome}</li>)}
        </ul>
      )}

      {error && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
    </section>
  )
}
