'use client'

import { Circle, CircleCheck, CircleMinus, CircleX, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { RUN_STATUS_LABEL, STEP_LABEL, isRunWorking } from '@/lib/social/agent-words'
import type { AgentRunStatus, AgentStep, AgentStepState } from '@/services/social/agent'
import { TONE_TEXT } from './social-composer-tones'

const STATE_WORD: Record<AgentStepState, string> = { waiting: 'waiting', working: 'working', done: 'done', skipped: 'not used', failed: 'did not work' }

function StepIcon({ state }: { state: AgentStepState }) {
  switch (state) {
    case 'working': return <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
    case 'done': return <CircleCheck className={cn('size-4', TONE_TEXT.success)} aria-hidden="true" />
    case 'skipped': return <CircleMinus className="size-4 text-muted-foreground" aria-hidden="true" />
    case 'failed': return <CircleX className={cn('size-4', TONE_TEXT.error)} aria-hidden="true" />
    default: return <Circle className="size-4 text-muted-foreground/60" aria-hidden="true" />
  }
}

/** A step the agent did not use says so, even when the server sent no sentence for it. */
const noteOf = (step: AgentStep): string | null => step.note ?? (step.state === 'skipped' ? 'Not used for this post.' : null)

export interface AgentTrackProps {
  steps: readonly AgentStep[]
  status: AgentRunStatus
  /** The answers about the run stopped coming: say so, and offer to look again. */
  problem: boolean
  onCheckAgain: () => void
}

/**
 * What the agent is doing, as the server reports it: one row per step, in the server's order, each in its real state and with its own sentence ("Hugging Face credit is finished, so the
 * card was used."). Nothing here is invented or timed: a row changes only when the run row says it changed. The list is a polite live region, so a screen reader hears each change once.
 */
export function AgentTrack({ steps, status, problem, onCheckAgain }: AgentTrackProps) {
  // A finished run with nothing to explain (no step failed, no step has a sentence of its own besides the closing "Ready to check") is ONE calm line, so the post itself is the first thing on the screen.
  const finished = status === 'ready' || status === 'done'
  const hasNews = steps.some((step) => step.state === 'failed' || (step.key !== 'ready' && step.note !== null && step.note !== ''))
  if (finished && !hasNews && !problem) {
    return (
      <section aria-label="Progress of the post">
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-foreground">
          <CircleCheck className={cn('size-4', TONE_TEXT.success)} aria-hidden="true" />
          {RUN_STATUS_LABEL[status]}
        </p>
      </section>
    )
  }
  return (
    <section aria-label="Progress of the post" className="space-y-3">
      <h3 className="text-base font-semibold text-foreground">{isRunWorking(status) ? 'The agent is working' : 'What the agent did'}</h3>
      <ol aria-live="polite" className="space-y-0">
        {steps.map((step, index) => {
          const note = noteOf(step)
          return (
            <li key={step.key} className="relative flex gap-3 pb-3.5 last:pb-0">
              {index < steps.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-2 top-5 w-px bg-muted-foreground/30" />}
              <span className="mt-0.5 grid size-4 shrink-0 place-items-center"><StepIcon state={step.state} /></span>
              <div className="min-w-0">
                <p className={cn('text-sm font-medium', step.state === 'waiting' || step.state === 'skipped' ? 'text-muted-foreground' : 'text-foreground')}>
                  {STEP_LABEL[step.key]}
                  <span className="sr-only">: {STATE_WORD[step.state]}</span>
                </p>
                {note && <p className="text-sm text-muted-foreground">{note}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-foreground">
          <span>The progress could not be read just now. The agent may still be working.</span>
          <Button type="button" variant="outline" size="sm" onClick={onCheckAgain}>Check again</Button>
        </div>
      )}
    </section>
  )
}
