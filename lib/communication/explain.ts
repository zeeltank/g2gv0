/**
 * The send dialog's two pure parts: what the sentence from `POST /explain` allows a person to do, and the per-recipient outcome of `POST /send` in words.
 *
 * The sentence is the server's; this file never writes one of its own about a decision. It decides only whether the Send button may be pressed and which heading
 * sits over the sentence.
 */

import { presentMessageState } from './states'
import type { ExplainOutcome, ExplainResult, SendResultRow } from './types'

export interface ExplainView {
  heading: string
  /** The Send button is offered. A refusal is final for this recipient: pressing Send would only ask the server to say no again. */
  canSend: boolean
  tone: 'good' | 'warn' | 'bad'
}

const VIEW: Record<ExplainOutcome, ExplainView> = {
  send: { heading: 'Ready to send', canSend: true, tone: 'good' },
  // A captured message is recorded and not delivered; a held one waits for the clock or the quiet hours. Both are legitimate to ask for, and the sentence says which.
  capture: { heading: 'Will be recorded, not sent', canSend: true, tone: 'warn' },
  hold: { heading: 'Will wait before it is sent', canSend: true, tone: 'warn' },
  refuse: { heading: 'Cannot be sent', canSend: false, tone: 'bad' },
}

export function explainView(result: Pick<ExplainResult, 'outcome'>): ExplainView {
  return VIEW[result.outcome] ?? VIEW.refuse
}

/**
 * Several recipients are explained one call each (9b answer 9). The dialog may press Send when at least one of them can be sent, and says so for the ones that
 * cannot; with no answer yet, or every answer a refusal, it may not.
 */
export function sendAllowed(results: ReadonlyArray<Pick<ExplainResult, 'outcome'> | null>): boolean {
  return results.length > 0 && results.some((result) => result !== null && explainView(result).canSend)
}

export interface OutcomeLine {
  recipient: string
  /** The chip text, after the honesty rule: an e-mail is "handed to the mail server", never "delivered". */
  label: string
  tone: ReturnType<typeof presentMessageState>['tone']
  sentence: string
}

/** One line per recipient of a send. */
export function outcomeLines(results: readonly SendResultRow[]): OutcomeLine[] {
  return results.map((row) => {
    const chip = presentMessageState(row)

    return { recipient: row.recipient_label, label: chip.label, tone: chip.tone, sentence: row.sentence }
  })
}

/** A new key for each send the person starts; pressing Send twice on the same dialog reuses it, so the server sends once. */
export function newIdempotencyKey(random: () => string = defaultRandom): string {
  return `ui-${random()}`
}

function defaultRandom(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
