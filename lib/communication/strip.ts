/**
 * The strip above the tabs: the delivery clock in the API's own words, and one banner per safety state that changes what a person should expect.
 *
 * Nothing here words a state itself. The clock's sentence comes whole from the API (9b answer 10), the floor's from `floor.sentence` (or, on the overview, `floor.why`),
 * and the mode's from `mode.sentence`. This file decides only WHICH of them to show and how loudly.
 */

import type { ClockState, CommunicationOverview } from './types'

export type StripTone = 'good' | 'warn' | 'bad'

export interface StripLine {
  text: string
  tone: StripTone
}

const CLOCK_TONE: Record<ClockState, StripTone> = {
  running: 'good',
  late: 'warn',
  stopped: 'bad',
  never: 'warn',
}

export function clockLine(overview: Pick<CommunicationOverview, 'clock'>): StripLine {
  return { text: overview.clock.sentence, tone: CLOCK_TONE[overview.clock.state] ?? 'warn' }
}

export interface StripNotice {
  id: 'floor' | 'mode'
  text: string
}

/**
 * The banners. The floor shows while it is enforcing (a state of `shadow` or `off` changes nothing a person sees); the mode shows unless it is live. Both can show at
 * once, and each is one sentence.
 */
export function stripNotices(overview: Pick<CommunicationOverview, 'floor' | 'mode'>): StripNotice[] {
  const notices: StripNotice[] = []

  if (overview.floor.state === 'enforce') {
    const text = (overview.floor.sentence ?? overview.floor.why ?? '').trim()
    if (text !== '') notices.push({ id: 'floor', text })
  }

  if (overview.mode.value !== 'live') {
    const text = (overview.mode.sentence ?? '').trim()
    if (text !== '') notices.push({ id: 'mode', text })
  }

  return notices
}
