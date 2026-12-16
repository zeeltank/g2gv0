/**
 * The step rail: one thin row of ticks that says where a process, or one run of it, stands.
 *
 * It is the one piece of decoration in the Process builder and it is used identically in a list row, in the header of a run and wherever a run is summarised, so everything
 * about it that can be decided without a screen is decided here: which ticks there are, which state each one has, how a long process folds into blocks, and the sentence a
 * screen reader gets in place of the picture ("Step 3 of 7: Interview, in progress"). Colour is never the only carrier of a state; the sentence always says it.
 */

import { isBookendType, plural, ATTENTION_LABEL } from './labels'
import { cutTitle } from './steps'
import type { Attention, RunStatus, RunStep, RunStepState } from './types'

export interface RailSegment {
  /** 1-based, counting only the numbered steps (Start and End are not ticks). */
  index: number
  title: string
  state: RunStepState
  attention: Attention | null
}

/** Past this many steps the compact rail folds runs of the same state into blocks, so 60 steps stay a readable 96-pixel line instead of 60 slivers. */
export const COMPACT_TICK_LIMIT = 16

/** The rail of a process that has not been started: every step is still ahead. */
export function segmentsFromTitles(titles: string[]): RailSegment[] {
  return titles.map((title, index) => ({ index: index + 1, title, state: 'upcoming' as const, attention: null }))
}

/** A rail for a process known only by how many steps it has (a list row): every step still ahead. */
export function segmentsFromCount(count: number): RailSegment[] {
  return Array.from({ length: Math.max(0, count) }, (_value, index) => ({ index: index + 1, title: `Step ${index + 1}`, state: 'upcoming' as const, attention: null }))
}

/** A rail for a run known only by how far it got: the steps done, the one in progress, then the rest. */
export function segmentsFromProgress(progress: { done: number; total: number }, status: RunStatus): RailSegment[] {
  const total = Math.max(0, progress.total)
  const done = Math.min(Math.max(0, progress.done), total)
  const stateOf = (index: number): RunStepState => {
    if (index < done) return 'done'
    if (status === 'cancelled') return 'cancelled'

    return status === 'running' && index === done ? 'now' : 'upcoming'
  }

  return Array.from({ length: total }, (_value, index) => ({ index: index + 1, title: `Step ${index + 1}`, state: stateOf(index), attention: null }))
}

/** The rail of a run, from its steps in order. Start and End are not steps a person does, so they are not ticks. */
export function segmentsFromRun(steps: ReadonlyArray<Pick<RunStep, 'step_type' | 'title' | 'state' | 'attention'>>): RailSegment[] {
  return steps
    .filter((step) => !isBookendType(step.step_type))
    .map((step, index) => ({ index: index + 1, title: step.title, state: step.state, attention: step.attention }))
}

const FINISHED: ReadonlySet<RunStepState> = new Set(['done', 'skipped'])

function titlesOf(items: RailSegment[]): string {
  const names = items.map((item) => cutTitle(item.title))
  if (names.length <= 1) return names[0] ?? ''

  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function numbersOf(items: RailSegment[]): string {
  const numbers = items.map((item) => String(item.index))

  return numbers.length <= 1 ? (numbers[0] ?? '') : `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** What the rail says, as a sentence. `runStatus` is null for a process that has no run to speak of. */
export function railText(segments: RailSegment[], runStatus: RunStatus | null = null): string {
  const total = segments.length
  if (total === 0) return 'No steps yet'
  if (runStatus === null) return plural(total, 'step')

  const done = segments.filter((segment) => FINISHED.has(segment.state)).length

  if (runStatus === 'completed' || done === total) return total === 1 ? 'The one step is done' : `All ${total} steps done`

  if (runStatus === 'cancelled') return done === 0 ? 'Cancelled before any step was done' : `Cancelled after ${done} of ${plural(total, 'step')}`

  const now = segments.filter((segment) => segment.state === 'now')

  if (now.length > 0) {
    const flagged = now.filter((segment) => segment.attention)
    const note = flagged.length > 0 ? `, ${ATTENTION_LABEL[flagged[0].attention as Attention].toLowerCase()}` : ', in progress'
    const lead = now.length === 1 ? `Step ${now[0].index} of ${total}` : `Steps ${numbersOf(now)} of ${total}`

    return `${lead}: ${titlesOf(now)}${note}`
  }

  const ahead = segments.find((segment) => !FINISHED.has(segment.state))

  return ahead ? `Step ${ahead.index} of ${total}: ${cutTitle(ahead.title)}, up next` : `All ${total} steps done`
}

export interface RailBlock {
  state: RunStepState
  attention: boolean
  /** How many steps the block stands for. */
  count: number
  /** The number of its first step. */
  first: number
}

/** Consecutive steps in the same state, folded into one block each. */
export function railBlocks(segments: RailSegment[]): RailBlock[] {
  const blocks: RailBlock[] = []

  for (const segment of segments) {
    const last = blocks[blocks.length - 1]
    const attention = segment.attention !== null

    if (last && last.state === segment.state && last.attention === attention) last.count += 1
    else blocks.push({ state: segment.state, attention, count: 1, first: segment.index })
  }

  return blocks
}

/** True when the compact rail draws one tick per step; false when it folds them into blocks. */
export function drawsEveryTick(segments: RailSegment[]): boolean {
  return segments.length <= COMPACT_TICK_LIMIT
}
