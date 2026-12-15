/**
 * What a status looks like on the Workflows screens: a WORD, a tone and an icon name.
 *
 * The word is always drawn. Colour and icon only help a reader who can see them: a person who cannot tell amber from red, a screenshot in black and white and a screen reader
 * all read the word, so nothing here may carry meaning by tone alone. That is why a status without a word is not representable: `StatusLook.word` is a plain string and every
 * function returns one, including for a status the server invents later (it is written out from its own name rather than hidden).
 *
 * Three vocabularies, because the server has three: the workflow (draft, on, paused), a run, and a step of a run. Where the server sends its own label (`status_label`) the
 * caller passes it and it wins, so the screen and the server never disagree about what a status is called.
 *
 * Pure. Tested in lib/automation/status.test.ts.
 */

import type { AutomationStatus, RunStatus, StepStatus } from '@/lib/platform/automations'

export type Tone = 'neutral' | 'good' | 'warning' | 'bad'

/** The icon names a component maps to its own icon set. Kept here as plain words so the logic can be tested without React. */
export type StatusIcon = 'on' | 'paused' | 'draft' | 'archived' | 'done' | 'failed' | 'waiting' | 'running' | 'skipped' | 'cancelled' | 'missed' | 'retry' | 'unknown'

export interface StatusLook {
  word: string
  tone: Tone
  icon: StatusIcon
}

/** "retry_wait" -> "Retry wait": a status nobody has given a word to is still readable, and still has a word. */
function wordFromName(status: string): string {
  const spaced = status.replace(/[_-]+/g, ' ').trim()

  return spaced === '' ? 'Unknown' : spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

const WORKFLOW: Record<AutomationStatus, StatusLook> = {
  draft: { word: 'Draft', tone: 'neutral', icon: 'draft' },
  active: { word: 'On', tone: 'good', icon: 'on' },
  paused: { word: 'Paused', tone: 'warning', icon: 'paused' },
  archived: { word: 'Archived', tone: 'neutral', icon: 'archived' },
}

const RUN: Record<RunStatus, StatusLook> = {
  queued: { word: 'Waiting to start', tone: 'neutral', icon: 'waiting' },
  running: { word: 'Running', tone: 'neutral', icon: 'running' },
  waiting: { word: 'Waiting', tone: 'neutral', icon: 'waiting' },
  succeeded: { word: 'Done', tone: 'good', icon: 'done' },
  failed: { word: 'Failed', tone: 'bad', icon: 'failed' },
  cancelled: { word: 'Cancelled', tone: 'neutral', icon: 'cancelled' },
  skipped: { word: 'Skipped', tone: 'neutral', icon: 'skipped' },
  missed: { word: 'Missed', tone: 'warning', icon: 'missed' },
}

const STEP: Record<StepStatus, StatusLook> = {
  pending: { word: 'Not started', tone: 'neutral', icon: 'waiting' },
  running: { word: 'Running', tone: 'neutral', icon: 'running' },
  waiting: { word: 'Waiting', tone: 'neutral', icon: 'waiting' },
  succeeded: { word: 'Done', tone: 'good', icon: 'done' },
  failed: { word: 'Failed', tone: 'bad', icon: 'failed' },
  skipped: { word: 'Skipped', tone: 'neutral', icon: 'skipped' },
  retry_wait: { word: 'Will try again', tone: 'warning', icon: 'retry' },
  cancelled: { word: 'Cancelled', tone: 'neutral', icon: 'cancelled' },
}

function look(table: Record<string, StatusLook>, status: string, label?: string | null): StatusLook {
  const known = table[status]
  const word = label && label.trim() !== '' ? label.trim() : known?.word ?? wordFromName(status)

  return known ? { ...known, word } : { word, tone: 'neutral', icon: 'unknown' }
}

export function workflowStatusLook(status: AutomationStatus | string, label?: string | null): StatusLook {
  return look(WORKFLOW, status, label)
}

export function runStatusLook(status: RunStatus | string, label?: string | null): StatusLook {
  return look(RUN, status, label)
}

export function stepStatusLook(status: StepStatus | string, label?: string | null): StatusLook {
  return look(STEP, status, label)
}

/** The runs that are still going or about to: nothing is final, so a person may still cancel one and the screen may say what happens next. */
export const OPEN_RUN_STATUSES: readonly RunStatus[] = ['queued', 'running', 'waiting']

export const isOpenRun = (status: string): boolean => (OPEN_RUN_STATUSES as readonly string[]).includes(status)
