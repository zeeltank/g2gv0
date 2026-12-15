/**
 * The Rules tab's pure parts: the three plain choices for the mode, the draft the form edits, and the body of `PUT /rules` that carries only what changed.
 *
 * ── LIVE NEEDS A YES, ON THE SCREEN AND ON THE SERVER ───────────────────────
 *
 * Switching the organisation to live is the one change here that makes real messages reach real people. The screen asks first; the body then carries
 * `confirm_live: true`, and the server refuses a live mode without it (9a), so a stale tab or a hand-made request cannot skip the question.
 */

import type { CommunicationMode, RulesPayload, SaveRulesBody } from './types'

/** The three names a person sees. The API's own option labels are used for the sentence under each, not for the name. */
export const MODE_NAME: Record<CommunicationMode, string> = {
  observe: 'Watching only',
  sandbox: 'Test only',
  live: 'Live',
}

export const MODE_ORDER: readonly CommunicationMode[] = ['observe', 'sandbox', 'live']

export function modeNeedsConfirmation(current: CommunicationMode, next: CommunicationMode): boolean {
  return next === 'live' && current !== 'live'
}

export interface RulesDraft {
  mode: CommunicationMode
  inherit: boolean
  /** The limit as typed: empty means no limit. */
  caps: { email: string; sms: string; whatsapp: string }
  quiet: { enabled: boolean; from: string; to: string }
}

const capText = (limit: number | null) => (limit === null ? '' : String(limit))

export function draftFromRules(rules: RulesPayload): RulesDraft {
  return {
    mode: rules.mode.value,
    inherit: rules.inherit_from_parent,
    caps: { email: capText(rules.caps.email.limit), sms: capText(rules.caps.sms.limit), whatsapp: capText(rules.caps.whatsapp.limit) },
    quiet: { enabled: rules.quiet.enabled, from: rules.quiet.from, to: rules.quiet.to },
  }
}

/** A cap as the server wants it: null for "no limit", a whole number otherwise. `undefined` means what was typed is not a number of messages. */
export function parseCap(text: string): number | null | undefined {
  const trimmed = text.trim()

  if (trimmed === '') return null
  if (!/^\d+$/.test(trimmed)) return undefined

  return Number(trimmed)
}

export const isClockTime = (text: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text)

/**
 * What the form cannot send, as sentences under the box that holds it. The server checks the same things and answers 422; this only saves the round trip for a
 * mistake that is plain from the text.
 */
export function draftProblems(draft: RulesDraft): Record<string, string> {
  const problems: Record<string, string> = {}

  for (const channel of ['email', 'sms', 'whatsapp'] as const) {
    if (parseCap(draft.caps[channel]) === undefined) problems[`caps.${channel}`] = 'Use a whole number, or leave it empty for no limit.'
  }

  if (draft.quiet.enabled) {
    if (!isClockTime(draft.quiet.from)) problems['quiet.from'] = 'Use the 24-hour time, for example 21:00.'
    if (!isClockTime(draft.quiet.to)) problems['quiet.to'] = 'Use the 24-hour time, for example 07:00.'
  }

  return problems
}

/**
 * The body of `PUT /rules`: only the parts the person changed, or null when nothing changed. `confirmedLive` is true once the person has said yes to going live;
 * it is sent only with a change to live.
 */
export function buildRulesBody(original: RulesPayload, draft: RulesDraft, confirmedLive: boolean): SaveRulesBody | null {
  const body: SaveRulesBody = {}
  const before = draftFromRules(original)

  if (draft.mode !== before.mode) {
    body.mode = draft.mode
    if (draft.mode === 'live' && confirmedLive) body.confirm_live = true
  }

  if (draft.inherit !== before.inherit) body.inherit_from_parent = draft.inherit

  const caps: NonNullable<SaveRulesBody['caps']> = {}

  for (const channel of ['email', 'sms', 'whatsapp'] as const) {
    if (draft.caps[channel].trim() === before.caps[channel].trim()) continue

    const parsed = parseCap(draft.caps[channel])
    if (parsed !== undefined) caps[channel] = parsed
  }

  if (Object.keys(caps).length > 0) body.caps = caps

  const quietChanged =
    draft.quiet.enabled !== before.quiet.enabled ||
    (draft.quiet.enabled && (draft.quiet.from !== before.quiet.from || draft.quiet.to !== before.quiet.to))

  // `enabled: false` removes the setting (9b answer 3).
  if (quietChanged) body.quiet = { enabled: draft.quiet.enabled, from: draft.quiet.from, to: draft.quiet.to }

  return Object.keys(body).length > 0 ? body : null
}
