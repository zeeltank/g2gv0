import { isClosedLost } from '@/lib/opportunities/model'

/**
 * The rules of a quote's two new buttons (chain effort, W1): "Convert to order" and "Send quote". Pure, so they are tested without a browser (lib/sales-orders/quote-convert.test.tsx and
 * quote-send.test.tsx); the quote page only draws what these say.
 *
 * Convert to order: the server makes the order from the quote (one order per quote, refused with a 409 when it exists). Two OPTIONAL follow-ups, both ticked unless something stops them:
 * the quote becomes Accepted, and the opportunity becomes won. They are separate writes through the endpoints that already exist (the quote's update and the opportunity's stage change, the one
 * writer of a stage), so each can fail on its own and each failure is said in words.
 *
 * Send quote: a plain-text summary of the quote through the CRM e-mail dialog, linked to the contact (first) and the opportunity (second). The quote becomes Sent only when the server says the
 * e-mail was SENT; a queued, failed or refused e-mail leaves the stage alone.
 */

const norm = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase()

/** The picklist's own spelling of a stage word (an organisation may have renamed it), else the plain word. */
export function stageValue(stages: ReadonlyArray<{ value: string }> | undefined, word: string): string {
  return stages?.find((stage) => norm(stage.value) === norm(word))?.value ?? word
}

/**
 * The sentence that says why a quote cannot be turned into an order right now, or null: the same words the server answers a 422 with (CrmSalesOrderController::fromQuote), so a button
 * that is switched off says what the server would say. `lineCount` is null while the lines are still being read.
 */
export function convertBlockedReason(stage: string | null, lineCount: number | null): string | null {
  const s = norm(stage)
  if (s === 'rejected') return 'A rejected quote cannot be turned into an order.'
  if (s === 'expired') return 'An expired quote cannot be turned into an order. Change its stage first.'
  if (lineCount === 0) return 'This quote has no line items, so there is nothing to order. Add the products first.'
  return null
}

/** Why "Send quote" is switched off, or null: there is nobody to send it to, or nothing to send. */
export function sendBlockedReason(contactId: string | null, lineCount: number | null): string | null {
  if (!contactId) return 'This quote has no contact to send it to. Edit the quote and choose one.'
  if (lineCount === 0) return 'This quote has no line items, so there is nothing to send. Add the products first.'
  return null
}

// ── The two ticks of the convert dialog ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ConvertTick {
  /** Drawn at all (the won tick is not drawn for a quote that has no opportunity). */
  visible: boolean
  /** The state the tick starts in: on unless something stops it. */
  checked: boolean
  disabled: boolean
  label: string
  /** The sentence that says why a tick is off, or null. */
  hint: string | null
}

/** "Mark quote Accepted": on unless the quote is already Accepted or the person may not edit quotes. */
export function acceptTick(args: { stage: string | null; canEditQuote: boolean; acceptedWord: string }): ConvertTick {
  const label = `Mark quote ${args.acceptedWord}`
  if (norm(args.stage) === norm(args.acceptedWord)) return { visible: true, checked: false, disabled: true, label, hint: `This quote is already ${args.acceptedWord}.` }
  if (!args.canEditQuote) return { visible: true, checked: false, disabled: true, label, hint: 'You do not have the right to edit quotes.' }
  return { visible: true, checked: true, disabled: false, label, hint: null }
}

/** What the won tick needs to know about the deal: `undefined` while it is being read, `null` when it could not be read. */
export interface DealFacts {
  organizationId: string | null
  salesStage: string | null
}

/**
 * "Mark opportunity <won stage>": the label carries the organisation's own won stage (never the literal), and the tick is on unless something stops it:
 * no right to edit opportunities, a deal that could not be read, a deal with no organization (winning it would make one from the deal's name), or a deal that is already won or lost.
 */
export function wonTick(args: { hasOpportunity: boolean; canEditOpportunity: boolean; deal: DealFacts | null | undefined; wonStage: string; lostStage: string }): ConvertTick {
  const label = `Mark opportunity ${args.wonStage}`
  const off = (hint: string): ConvertTick => ({ visible: true, checked: false, disabled: true, label, hint })
  if (!args.hasOpportunity) return { visible: false, checked: false, disabled: true, label, hint: null }
  if (!args.canEditOpportunity) return off('You do not have the right to edit opportunities.')
  if (args.deal === undefined) return off('Reading the opportunity…')
  if (args.deal === null) return off('The opportunity could not be read, so it is left as it is.')
  if (norm(args.deal.salesStage) === norm(args.wonStage)) return off(`This opportunity is already ${args.wonStage}.`)
  if (isClosedLost(args.deal.salesStage, args.lostStage)) return off(`This opportunity is already ${args.lostStage}.`)
  if (!args.deal.organizationId) return off('This opportunity has no organization yet. Winning it would create one from the deal name, so set the organization on the opportunity first.')
  return { visible: true, checked: true, disabled: false, label, hint: null }
}

// ── The follow-ups after the order exists ───────────────────────────────────────────────────────────────────────────────────────────────

export interface FollowUpWords {
  acceptedWord: string
  wonStage: string
}

export interface FollowUpOutcome {
  /** Sentences for what was done. */
  done: string[]
  /** Sentences for what was asked and failed, each with the server's own reason. */
  failed: string[]
}

const reasonOf = (cause: unknown): string => {
  const text = cause instanceof Error ? cause.message.trim() : ''
  return text !== '' ? text : 'the server gave no reason'
}

/**
 * Run the ticked follow-ups in the plan's order (the quote first, then the opportunity). Each is its own write: one that fails does not stop the other, and nothing here undoes the order.
 * `acceptQuote` and `winOpportunity` are the existing service calls; they are only called when ticked.
 */
export async function runFollowUps(
  want: { accept: boolean; win: boolean },
  actions: { acceptQuote: () => Promise<unknown>; winOpportunity: () => Promise<unknown> },
  words: FollowUpWords,
): Promise<FollowUpOutcome> {
  const outcome: FollowUpOutcome = { done: [], failed: [] }
  if (want.accept) {
    try {
      await actions.acceptQuote()
      outcome.done.push(`The quote is now ${words.acceptedWord}.`)
    } catch (cause) {
      outcome.failed.push(`The quote could not be marked ${words.acceptedWord}: ${reasonOf(cause)}.`)
    }
  }
  if (want.win) {
    try {
      await actions.winOpportunity()
      outcome.done.push(`The opportunity is now ${words.wonStage}.`)
    } catch (cause) {
      outcome.failed.push(`The opportunity could not be marked ${words.wonStage}: ${reasonOf(cause)}.`)
    }
  }
  return outcome
}

/** The one notice the page shows after a conversion: what the server said, then what else was done, then what failed. */
export function conversionNotice(serverMessage: string, outcome: FollowUpOutcome): string {
  return [serverMessage.trim(), ...outcome.done, ...outcome.failed].filter((part) => part !== '').join(' ')
}

// ── Send quote ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface QuoteEmailLine {
  description: string | null
  quantity: number
  unitPrice: number
  lineTotal: number
}

const amount = (value: number): string => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const quantityText = (value: number): string => (Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))))

/** The starting subject and plain-text body of a quote's e-mail. The person reads and edits both before anything is sent; no PDF is attached. */
export function quoteEmailDefaults(
  quote: { quoteNo: string | null; subject: string; currency: string | null; total: number; validTill: string | null },
  contactName: string | null,
  lines: readonly QuoteEmailLine[],
): { subject: string; body: string } {
  const money = (value: number) => `${quote.currency ? `${quote.currency} ` : ''}${amount(value)}`
  const subject = (quote.quoteNo ? `Quote ${quote.quoteNo}: ${quote.subject}` : `Quote: ${quote.subject}`).slice(0, 255)
  const items = lines.map((line) => `- ${quantityText(line.quantity)} x ${line.description?.trim() || 'Item'} at ${money(line.unitPrice)} = ${money(line.lineTotal)}`)
  const body = [
    contactName?.trim() ? `Hello ${contactName.trim()},` : 'Hello,',
    '',
    `Here is our quote${quote.quoteNo ? ` ${quote.quoteNo}` : ''} - ${quote.subject}.`,
    '',
    ...(items.length > 0 ? ['Items', ...items, ''] : []),
    `Total: ${money(quote.total)}`,
    ...(quote.validTill ? [`Valid till: ${quote.validTill}`] : []),
    '',
    'Please reply to this e-mail if you would like to go ahead, or if you have any questions.',
  ].join('\n')
  return { subject, body }
}

/** A quote becomes Sent after its e-mail goes out only from the stages before Sent (Draft, Revised, none): never from Accepted, Rejected, Expired, a stage of the organisation's own, or Sent itself. */
export function movesToSent(stage: string | null): boolean {
  return ['', 'draft', 'revised'].includes(norm(stage))
}

/**
 * The notice after the compose answer. The quote is moved to Sent ONLY when the answer says Sent; any other answer (Queued while sending is off, Failed, refused) shows the server's own message and says
 * the stage was left alone.
 */
export function sendNotice(serverMessage: string, status: string | null | undefined, outcome: 'moved' | 'unchanged' | 'move-failed', sentWord: string, failure?: string): string {
  const message = serverMessage.trim()
  if (norm(status) !== 'sent') return `${message} The quote was not marked ${sentWord}, because the e-mail has not been sent.`.trim()
  if (outcome === 'moved') return `${message} The quote is now ${sentWord}.`.trim()
  if (outcome === 'move-failed') return `${message} The quote could not be marked ${sentWord}: ${failure ?? 'the server gave no reason'}.`.trim()
  return message
}
