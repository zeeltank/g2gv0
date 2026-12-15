/**
 * The questions asked before something that is hard to take back, and the sentences said after an action. All of it in the screen's words, with the real consequence stated:
 * "Are you sure?" adds a click and no information.
 *
 * Each says only what the server really does (read in AutomationService): Pause leaves a run that is already going alone; Archive cancels the runs that are queued (waiting
 * to start) or waiting (for a later step) and keeps the history; Start again never makes up what was missed; Cancel stops a run before its next step and undoes nothing; Try again re-queues the same run and
 * skips the steps that worked.
 *
 * Pure. Tested in lib/automation/questions.test.ts.
 */

import type { AutomationTriggerKind } from '@/lib/platform/automations'

export interface Question {
  title: string
  description: string
  confirmLabel: string
}

/** The name in a question, in curly quotes, kept short enough that a long name cannot push the buttons off a phone. */
function quoted(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ')
  const short = clean.length > 60 ? `${clean.slice(0, 57)}…` : clean

  return `“${short}”`
}

export function pauseQuestion(name: string): Question {
  return {
    title: `Pause ${quoted(name)}?`,
    description: 'It will not start by itself again until you press Start again. A run that is already going carries on.',
    confirmLabel: 'Pause',
  }
}

export function archiveQuestion(name: string): Question {
  return {
    title: `Archive ${quoted(name)}?`,
    description: 'It stops for good and leaves the list. Its history stays. Runs that are waiting to start, and runs that are waiting for a later step, are cancelled.',
    confirmLabel: 'Archive',
  }
}

export function cancelRunQuestion(): Question {
  return {
    title: 'Stop this run?',
    description: 'It will not do any more steps. What it has already done stays done.',
    confirmLabel: 'Stop this run',
  }
}

export function retryRunQuestion(): Question {
  return {
    title: 'Try this run again?',
    description: 'It starts again where it stopped, and the steps that worked are not done twice. You can do this up to five times by hand.',
    confirmLabel: 'Try again',
  }
}

export function switchOffJobQuestion(label: string): Question {
  return {
    title: `Switch off ${quoted(label)} for this organisation?`,
    description: 'It will not run here until you switch it on again. Other organisations are not affected.',
    confirmLabel: 'Switch off',
  }
}

export function runJobQuestion(label: string): Question {
  return {
    title: `Run ${quoted(label)} now?`,
    description: 'It runs once, right now, for this organisation only. It does not wait for its usual time.',
    confirmLabel: 'Run now',
  }
}

/** "Started. It runs within a minute." The second form is for a click the server had already answered (the same key reached it twice). */
export function runStartedNotice(created: boolean): string {
  return created ? 'Started. It runs within a minute.' : 'It had already been started. It runs within a minute.'
}

/** A sentence about one workflow said away from its row ("“Weekly review”: Paused."), for when the row is no longer there to carry it. */
export function aboutLine(name: string, text: string): string {
  return `${quoted(name)}: ${text}`
}

export const PAUSED_NOTICE = 'Paused. It will not start by itself until you press Start again.'

/** A schedule never makes up what it missed while paused, and the person is told so, because the opposite is what most people expect. */
export function resumedNotice(trigger: AutomationTriggerKind): string {
  return trigger === 'schedule' ? 'Started again. It does not make up the runs it missed while it was paused.' : 'Started again.'
}

export function archivedNotice(name: string): string {
  return `Archived ${quoted(name)}. Its history stays.`
}

export const RUN_CANCELLED_NOTICE = 'Stopped. It will not do any more steps.'
export const RUN_RETRIED_NOTICE = 'Trying again. It runs within a minute.'
