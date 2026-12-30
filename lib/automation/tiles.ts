/**
 * The summary row at the top of the Workflows and System jobs screens: a few figures, each with a word, so a person sees at a glance what is on, what is not, and what needs a
 * look, before reading a single row.
 *
 * Each figure is the server's own count, never a guess: for workflows it is the `total` the list answers for one status (a list of one row costs almost nothing), for system
 * jobs it is the rows the page already holds. A figure that could not be read is a dash with a sentence that says so, never a zero that looks like good news.
 *
 * Pure. Tested in lib/automation/tiles.test.ts.
 */

import type { SchedulerPayload } from '@/lib/platform/scheduler'
import { heldCount } from './jobs'
import type { Tone } from './status'
import { formatCount } from './words'

export interface Tile {
  id: string
  /** What the figure counts, in a word or two. Sentence case. */
  label: string
  /** The figure as text, or a dash when it could not be read. */
  value: string
  /** One short line under the figure, or null. */
  hint: string | null
  /** A tone only for a figure that wants a look. It is drawn as a border; the label and the hint carry the meaning in words. */
  tone: Tone
}

const DASH = '–'

function figure(n: number | null): string {
  return n === null ? DASH : formatCount(n)
}

/** How many workflows there are with each status, or null for a status that could not be counted. */
export interface WorkflowCounts {
  on: number | null
  paused: number | null
  draft: number | null
}

/** The three tiles of the Workflows tab. */
export function workflowTiles(counts: WorkflowCounts): Tile[] {
  return [
    {
      id: 'on',
      label: 'Switched on',
      value: figure(counts.on),
      hint: counts.on === null ? 'Could not be counted just now' : counts.on === 0 ? 'Nothing runs by itself yet' : 'Doing their work by themselves',
      tone: 'neutral',
    },
    {
      id: 'paused',
      label: 'Paused',
      value: figure(counts.paused),
      hint: counts.paused === null ? 'Could not be counted just now' : counts.paused === 0 ? 'None' : 'Not running for now',
      tone: counts.paused !== null && counts.paused > 0 ? 'warning' : 'neutral',
    },
    {
      id: 'draft',
      label: 'Drafts',
      value: figure(counts.draft),
      hint: counts.draft === null ? 'Could not be counted just now' : counts.draft === 0 ? 'None' : 'Not switched on yet',
      tone: 'neutral',
    },
  ]
}

/** The four tiles of the System jobs screen, from the rows the page already holds. */
export function jobTiles(payload: Pick<SchedulerPayload, 'tasks' | 'summary'>): Tile[] {
  const total = payload.tasks.length
  const held = heldCount(payload)
  const off = payload.tasks.filter((task) => task.disabled_here).length
  // A job that is both held and switched off here is counted once, so the two parts are only named separately when they do not overlap.
  const notRunning = payload.tasks.filter((task) => task.disabled_here || task.held === true).length
  const failing = payload.summary.failing
  const heldHint = notRunning === 0
    ? 'None'
    : held > 0 && off > 0
      ? (notRunning === held + off ? `${formatCount(held)} held, ${formatCount(off)} off for you` : 'Held, or switched off for your organisation')
      : held > 0 ? 'Held until the server person releases them' : 'Switched off for your organisation'

  return [
    { id: 'jobs', label: 'Jobs', value: figure(total), hint: 'The system runs these by itself', tone: 'neutral' },
    { id: 'on', label: 'Switched on', value: figure(Math.max(0, total - notRunning)), hint: 'Starting when they should', tone: 'neutral' },
    {
      id: 'held',
      label: 'Held or off',
      value: figure(notRunning),
      hint: heldHint,
      tone: notRunning > 0 ? 'warning' : 'neutral',
    },
    {
      id: 'failed',
      label: 'Failed last run',
      value: figure(failing),
      hint: failing === 0 ? 'None' : 'Look at these first',
      tone: failing > 0 ? 'bad' : 'neutral',
    },
  ]
}
