/**
 * THE THREE STATES THE ENGINE CAN SAY WHEN AN ORGANISATION TURNS A SWITCH ON (FO1d, 7 Dec 2026).
 *
 * Until now a requirement was `met`, `gap` or `unmeasured`. With the capability-engine switches (FO1a-c) a row can also be:
 *
 *   no_target    the role does not say what level the competency needs, so nobody can meet it or miss it
 *   unverified   only the person themselves has rated it, and the reading would pass: input, not proof
 *   stale        the newest rating is older than the organisation allows: re-check before acting on it
 *
 * These are NOT "unmeasured" (something is rated, or there is nothing to measure against), they are NOT met, and they are NOT a gap. A screen that only knows the first three used to
 * draw an unknown state as "Unmeasured" or, worse, count it as met; every screen that draws a requirement's state asks this file instead, so the three words are the same
 * everywhere and mirror the back end (App\Services\Competency\EngineStates::LABELS).
 *
 * Pure: no React, no network.
 */

export type UnreliableState = 'no_target' | 'unverified' | 'stale'

export const UNRELIABLE_STATES: readonly UnreliableState[] = ['no_target', 'unverified', 'stale']

/** The short owner-facing word for a chip or a cell. */
export const ENGINE_STATE_LABELS: Record<UnreliableState, string> = {
  no_target: 'No target',
  unverified: 'Unverified',
  stale: 'Stale: re-check first',
}

/** One sentence, for a tooltip or a line under the chip. */
export const ENGINE_STATE_SENTENCES: Record<UnreliableState, string> = {
  no_target: 'The role does not say what level this competency needs, so there is nothing to meet or miss yet.',
  unverified: 'Only you have rated this so far. It counts as met once someone else rates it.',
  stale: 'The newest rating is old. It should be re-checked before anyone acts on it.',
}

/** Is this one of the three new states? Anything else (met, gap, unmeasured, a state this build has never heard of) is not. */
export function isUnreliableState(state: string | null | undefined): state is UnreliableState {
  return state === 'no_target' || state === 'unverified' || state === 'stale'
}

/** The word for one of the three new states, or null for any other state (those keep their own wording). */
export function engineStateLabel(state: string | null | undefined): string | null {
  return isUnreliableState(state) ? ENGINE_STATE_LABELS[state] : null
}

/** The sentence for one of the three new states, or null. */
export function engineStateSentence(state: string | null | undefined): string | null {
  return isUnreliableState(state) ? ENGINE_STATE_SENTENCES[state] : null
}

/**
 * Which StatusBadge variant a state wears. met = active, gap = pending, everything that is not a verdict (unmeasured and the three new states) = inactive - none of them is drawn
 * as a pass or as a shortfall. A state this build does not know is `inactive` too: never a pass.
 */
export function engineStateVariant(state: string | null | undefined): 'active' | 'pending' | 'inactive' {
  if (state === 'met') return 'active'
  if (state === 'gap') return 'pending'
  return 'inactive'
}
