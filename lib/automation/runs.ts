/**
 * What a run says in the history list and in its drawer: what happened, when it finished, and what comes next, in plain sentences.
 *
 * The server writes the hard parts (`why`: "It was due at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).", the step sentences, the failure reason as one plain sentence with
 * nothing technical in it). This file only chooses which of its sentences to show for each ending, so the same run reads the same in the list and in the drawer.
 *
 * Pure. Tested in lib/automation/runs.test.ts.
 */

import type { AutomationRun, AutomationRunStep } from '@/lib/platform/automations'
import { durationWords } from './time'
import { reachedWords } from './words'

/**
 * The one sentence that says how a run went. A run that did not simply succeed (failed, skipped, missed, cancelled) is explained by its `reason`; one that succeeded by what
 * it did (`summary`), and when that is empty by how many people it reached. A run that is still going says what happens next. Null when there is nothing to say.
 */
export function runOutcomeLine(run: Pick<AutomationRun, 'status' | 'reason' | 'summary' | 'records_affected' | 'next'>): string | null {
  switch (run.status) {
    case 'failed':
    case 'skipped':
    case 'missed':
    case 'cancelled':
      return clean(run.reason) ?? clean(run.summary)
    case 'queued':
    case 'waiting':
    case 'running':
      return clean(run.next) ?? clean(run.summary)
    default:
      return clean(run.summary) ?? reachedWords(run.records_affected)
  }
}

/** "Finished Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)" for a run that is over; null for one that is still going. */
export function runFinishedLine(run: Pick<AutomationRun, 'finished_at'>): string | null {
  return run.finished_at?.label ? `Finished ${run.finished_at.label}` : null
}

/** "Took 3 seconds". Null when the run has not finished or the server did not say. */
export function runTookLine(run: Pick<AutomationRun, 'duration_seconds'>): string | null {
  if (run.duration_seconds === null) return null
  const words = durationWords(run.duration_seconds * 1000)

  return words ? `Took ${words}` : null
}

/** "It will try again at Mon 21 Dec 2026, 10:05 AM (Asia/Kolkata)." for a step that is waiting for its next attempt. */
export function stepRetryLine(step: Pick<AutomationRunStep, 'status' | 'next_attempt_at'>): string | null {
  return step.status === 'retry_wait' && step.next_attempt_at?.label ? `It will try again at ${step.next_attempt_at.label}.` : null
}

/** What happened inside one step, as the sentences the server wrote for it: what it did, or what went wrong. A step that has nothing to say says nothing. */
export function stepOutcomeLine(step: Pick<AutomationRunStep, 'result' | 'error'>): string | null {
  return clean(step.error) ?? clean(step.result)
}

function clean(text: string | null | undefined): string | null {
  const trimmed = text?.trim()

  return trimmed ? trimmed : null
}
