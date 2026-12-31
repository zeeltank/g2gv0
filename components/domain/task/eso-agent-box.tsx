'use client'

/**
 * "Let the agent do this task" — an agent follows the task's Published ESO and writes the result.
 *
 * The agent changes nothing. Submitting uses the same My Tasks status update a person uses, so only the assignee can, and
 * the application's own rules, audit and approval chain apply. For a Low-risk, agent-only procedure the server marks the run
 * `auto`, and it is submitted without asking.
 */

import { useCallback, useEffect, useState } from 'react'
import { Bot, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { aiRequest, describeAiError } from '@/lib/intelligence/client'
import { taskService } from '@/services/task'

interface Run {
  status: 'ready' | 'auto' | 'needs_person' | 'need_info' | 'escalated'
  result: string
  missing: string[]
  escalation: string
  left_for_person: string[]
  checks: { passed: boolean; problems: string[] }
  eso_version: number
  submitted: { at: string; without_approval: boolean } | null
}
interface State { available: boolean; reason: string | null; mine: boolean; run: Run | null }

const HEADLINE: Record<Run['status'], string> = {
  ready: 'Ready for your approval',
  auto: 'Done by the agent (low risk, no approval needed)',
  needs_person: 'The result did not pass the check — a person must finish it',
  need_info: 'The agent needs more information',
  escalated: 'Stopped: this needs a person',
}

export function EsoAgentBox({ taskId }: { taskId: number }) {
  const [state, setState] = useState<State | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = `/eso-agent/tasks/${taskId}`

  const load = useCallback(async () => {
    try {
      setState(await aiRequest<State>(path))
    } catch (e) {
      setError(describeAiError(e))
    }
  }, [path])

  useEffect(() => {
    queueMicrotask(() => { void load() })
  }, [load])

  const submit = async (result: string) => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) throw new Error('Sign in again to submit.')
    await taskService.updateMyTaskStatus(context, String(taskId), 'COMPLETED', result)
    await aiRequest(`${path}/submitted`, 'POST', {})
  }

  const guard = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : describeAiError(e))
    } finally {
      await load()
      setBusy(false)
    }
  }

  const start = () =>
    guard(async () => {
      const { run } = await aiRequest<{ run: Run }>(path, 'POST', { note })
      if (run.status === 'auto' && state?.mine) await submit(run.result)
    })

  if (!state) return error ? <p className="text-sm text-muted-foreground">Agent: {error}</p> : null

  const run = state.run
  const canApprove = state.mine && run && !run.submitted && (run.status === 'ready' || run.status === 'auto')

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Bot className="size-4" /> Agent</h3>

      {!state.available && <p className="text-sm text-muted-foreground">{state.reason}</p>}

      {state.available && !run?.submitted && (
        <>
          <textarea
            className="w-full rounded-md border bg-background p-2 text-sm"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Anything the agent should know (optional)"
          />
          <Button size="sm" type="button" disabled={busy} onClick={() => void start()}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            {busy ? 'Working…' : run ? 'Run again' : 'Let the agent do this task'}
          </Button>
        </>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {run && (
        <div className="space-y-2 text-sm">
          <p className="font-semibold">{HEADLINE[run.status]} · ESO v{run.eso_version}</p>
          {run.escalation && <p className="text-destructive">{run.escalation}</p>}
          {run.missing.length > 0 && <p>Missing: {run.missing.join('; ')}. Write it in the box above and run again.</p>}
          {run.result && <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-sans">{run.result}</pre>}
          {run.checks.problems.length > 0 && <p className="text-muted-foreground">Check: {run.checks.problems.join(' ')}</p>}
          {run.left_for_person.length > 0 && (
            <div>
              <p className="font-medium">Still yours to do:</p>
              <ul className="list-disc pl-5">{run.left_for_person.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          )}
          {canApprove && (
            <Button size="sm" type="button" disabled={busy} onClick={() => void guard(() => submit(run.result))}>
              Approve and complete the task
            </Button>
          )}
          {!state.mine && !run.submitted && <p className="text-muted-foreground">Only the person the task is assigned to can submit it.</p>}
          {run.submitted && <p className="font-medium">Submitted. Reopen the task to see its new status.</p>}
        </div>
      )}
    </section>
  )
}
