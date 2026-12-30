'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Mail, MessageCircle, MessageSquare, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { BulkSendMessageDialog, type EmailSendAnswer, type EmailSendInput, type MessageChannel, type RecipientInfo, type SavedDraft, type SavedDraftHooks } from '@/components/domain/crm/bulk-send-message-dialog'
import { draftSummary, personLabel } from '@/lib/signals/outreach-model'
import { outreachService as gtmOutreach } from '@/services/gtm/gtm'
import { outreachService, type OutreachApi } from '@/services/signals/outreach'
import type { OutreachPerson, SendEmailBody, SendEmailResponse, SendEmailResult } from '@/services/signals/outreach-types'
import type { CrmRecipientMessages } from '@/types/crm'

/**
 * Sending from Outreach reuses the Leads send dialog. E-mail goes through the server's GATED send (`outreachService.sendEmail`: the organisation's e-mail switch, the mailbox, the
 * suppression list, the daily limits and the outreach gate all still apply, and Cc and Bcc are honoured). SMS and WhatsApp still go through the dialog's `/api/crm/bulk-message` route
 * (same SMS gateway and WhatsApp Cloud API settings). An Outreach person is not a CRM record, so the route's `communication` mode is used there: it takes each recipient's own phone from
 * the request instead of reading a CRM table.
 */

/** How many people one call to the server carries. */
export const EMAIL_CHUNK = 20

const reasonOf = (result: SendEmailResult): string => result.error ?? result.reason ?? ''

/** One answer for the dialog from the server's answers to one or more calls. `stopped` is a later call that did not answer at all: its people were not sent to. */
export function mergeEmailAnswers(answers: SendEmailResponse[], stopped?: { unsent: number; reason: string }): EmailSendAnswer {
  const sent = answers.reduce((n, a) => n + a.data.sent, 0)
  const failed = answers.reduce((n, a) => n + a.data.failed, 0) + (stopped?.unsent ?? 0)
  const skipped = answers.reduce((n, a) => n + a.data.skipped, 0)
  const results = answers.flatMap((a) => a.data.results)
  if (answers.length === 1 && !stopped) return { message: answers[0].message, data: { sent, failed, skipped, results } }
  const total = sent + failed + skipped
  const why = results.filter((r) => r.status !== 'sent').map(reasonOf).filter((text) => text !== '')
  const head = sent === total ? `${sent} ${sent === 1 ? 'email' : 'emails'} sent.` : sent > 0 ? `${sent} of ${total} emails sent.` : 'Nothing was sent.'
  const more = why.length > 3 ? ` And ${why.length - 3} more were not sent.` : ''
  const tail = stopped ? ` The rest were not sent: ${stopped.reason}` : ''

  return { message: `${head} ${why.slice(0, 3).join(' ')}${more}${tail}`.replace(/\s+/g, ' ').trim(), data: { sent, failed, skipped, results } }
}

function pickMessages(messages: CrmRecipientMessages | undefined, people: number[]): CrmRecipientMessages {
  const out: CrmRecipientMessages = {}
  for (const id of people) {
    const text = messages?.[String(id)]
    if (text) out[String(id)] = text
  }

  return out
}

/**
 * E-mail through the gated send, `EMAIL_CHUNK` people at a time, one call after the other. A saved draft that is open goes as one call of its own. If a later call does not answer, what
 * was already sent is still reported (and the people after it are counted as not sent); if the first one does not answer, the error reaches the dialog.
 */
export async function sendEmailInChunks(service: { sendEmail: (body: SendEmailBody) => Promise<SendEmailResponse> }, input: EmailSendInput): Promise<EmailSendAnswer> {
  const shared: SendEmailBody = { subject: input.subject, body: input.body, ...(input.cc.length > 0 ? { cc: input.cc } : {}), ...(input.bcc.length > 0 ? { bcc: input.bcc } : {}) }
  const calls: Array<{ body: SendEmailBody; people: number }> = []
  if (input.draftId !== undefined && input.recipientId) {
    calls.push({ body: { ...shared, message_ids: { [input.recipientId]: input.draftId } }, people: 1 })
  } else {
    const ids = input.ids.map(Number)
    for (let start = 0; start < ids.length; start += EMAIL_CHUNK) {
      const people = ids.slice(start, start + EMAIL_CHUNK)
      const own = pickMessages(input.messages, people)
      calls.push({ body: { ...shared, person_ids: people, ...(Object.keys(own).length > 0 ? { messages: own } : {}) }, people: people.length })
    }
  }
  const answers: SendEmailResponse[] = []
  for (let index = 0; index < calls.length; index += 1) {
    try {
      answers.push(await service.sendEmail(calls[index].body))
    } catch (err) {
      if (answers.length === 0) throw err
      const unsent = calls.slice(index).reduce((n, call) => n + call.people, 0)

      return mergeEmailAnswers(answers, { unsent, reason: err instanceof Error ? err.message : 'The next group could not be sent.' })
    }
  }

  return mergeEmailAnswers(answers)
}

/** Why a person is left out of a send on this channel, or null when they can be written to. People who opted out, were suppressed, or asked for no email / no calls are never sent to. */
export function sendBlockReason(person: OutreachPerson, channel: MessageChannel): string | null {
  if (person.consent_status === 'opted_out') return 'opted out'
  if (person.consent_status === 'suppressed') return 'suppressed'
  if (channel === 'email' && person.email_opt_out) return 'asked for no email'
  if (channel !== 'email' && person.do_not_call) return 'asked for no calls'
  if (person.reach === 'blocked' && !person.email_opt_out && !person.do_not_call) return 'blocked from contact'

  return null
}

/** Splits people into those who can be sent to on this channel and those who cannot (with the reason). Missing email/phone is left to the dialog, which counts and skips them itself. */
export function splitForSend(people: OutreachPerson[], channel: MessageChannel) {
  const allowed: OutreachPerson[] = []
  const blocked: { person: OutreachPerson; reason: string }[] = []
  for (const person of people) {
    const reason = sendBlockReason(person, channel)
    if (reason) blocked.push({ person, reason })
    else allowed.push(person)
  }

  return { allowed, blocked }
}

/** What the AI is told about a person: only what Outreach already holds, no more. */
function describePerson(person: OutreachPerson): string {
  return ([
    ['Name', person.full_name],
    ['Company', person.company_name],
    ['Designation', person.designation],
    ['Department', person.department],
    ['Role in the company', person.contact_role],
    ['Location', person.location],
    ['Website', person.website],
    ['Notes', person.description],
  ] as const)
    .filter(([, value]) => (value ?? '').toString().trim() !== '')
    .map(([label, value]) => `- ${label}: ${String(value).trim().slice(0, 500)}`)
    .join('\n')
}

export const toRecipient = (person: OutreachPerson): RecipientInfo => ({
  id: String(person.id),
  name: personLabel(person),
  email: (person.email || person.secondary_email || '').trim() || null,
  phone: (person.mobile || person.phone || '').trim() || null,
  context: describePerson(person),
})

/** The "Send message" dropdown: Email, SMS, WhatsApp. It only says which channel; the dialog does the rest. */
export function SendMessageMenu({ onPick, disabled, size = 'sm' }: { onPick: (channel: MessageChannel) => void; disabled?: boolean; size?: 'sm' | 'default' }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size={size} variant="outline" disabled={disabled}>
          <Send className="mr-2 size-4" aria-hidden="true" />Send message
          <ChevronDown className="ml-1.5 size-3.5 opacity-70" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-44">
        <DropdownMenuItem className="cursor-pointer" onClick={() => onPick('email')}>
          <Mail className="mr-2 size-4 text-blue-600" aria-hidden="true" /><span>Email</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer" onClick={() => onPick('sms')}>
          <MessageSquare className="mr-2 size-4 text-purple-600" aria-hidden="true" /><span>SMS</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer" onClick={() => onPick('whatsapp')}>
          <MessageCircle className="mr-2 size-4 text-emerald-600" aria-hidden="true" /><span>WhatsApp</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface SendRequest { people: OutreachPerson[]; channel: MessageChannel }

/** Opens a send for these people, or says why not when every one of them is left out on this channel. Returns the refusal sentence, or null when the dialog opens. */
export function sendRefusal(people: OutreachPerson[], channel: MessageChannel): string | null {
  if (people.length === 0) return `${'These companies have'} no people yet. Open it and use Find contacts, or add a person by hand.`
  const { allowed } = splitForSend(people, channel)
  if (allowed.length === 0) {
    return `${people.length === 1 ? 'This person cannot' : 'None of these people can'} be sent to: ${people.length === 1 ? sendBlockReason(people[0], channel) : 'they opted out, were suppressed or asked not to be contacted'}.`
  }
  const reachable = allowed.filter((person) => {
    const recipient = toRecipient(person)
    return channel === 'email' ? EMAIL.test(recipient.email ?? '') : (recipient.phone ?? '').replace(/\D/g, '').length >= 10
  })
  if (reachable.length === 0) {
    const what = channel === 'email' ? 'an email address' : 'a mobile number'
    return `${people.length === 1 ? 'This person has' : 'None of these people have'} ${what} yet. Open the company and use Find contacts, or add ${what} by hand.`
  }

  return null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The Leads send dialog, opened for the people of a SendRequest. `onDone` gets the route's own summary, plus how many were left out for opting out. */
/** The drafts a person's messages hold that may still be sent from the send box: not sent, being sent or cancelled. */
const SENDABLE_DRAFT_STATUSES = ['draft', 'rejected', 'pending_approval', 'approved', 'failed']
/** Drafts are read per person; beyond this many people the picker is left out rather than fanning out dozens of reads. */
const DRAFT_LOOKUP_LIMIT = 20

/** What the send box does with the Outreach Messages queue: claim, then record. The real GTM calls by default; a test hands in fakes. */
export type DirectSendApi = Pick<typeof gtmOutreach, 'directStart' | 'directFinish' | 'update'>

export function OutreachSendDialog({ request, onClose, onDone, service = outreachService, gtm = gtmOutreach }: { request: SendRequest | null; onClose: () => void; onDone: (message: string) => void; service?: OutreachApi; gtm?: DirectSendApi }) {
  const split = useMemo(() => (request ? splitForSend(request.people, request.channel) : null), [request])
  const recipients = useMemo(() => (split ? split.allowed.map(toRecipient) : []), [split])
  const ids = useMemo(() => recipients.map((recipient) => recipient.id), [recipients])
  const left = split?.blocked.length ?? 0
  // The drafts are kept with the send they were read for, so a later send never shows an earlier one's.
  const [loaded, setLoaded] = useState<{ for: unknown; drafts: SavedDraft[] }>({ for: null, drafts: [] })
  const savedDrafts = loaded.for === split ? loaded.drafts : []

  // The saved drafts of the people in this send, read when it opens. A failed read just leaves the picker out: sending a new message never depends on it.
  useEffect(() => {
    if (!split || split.allowed.length === 0 || split.allowed.length > DRAFT_LOOKUP_LIMIT) return
    let live = true
    Promise.all(split.allowed.map((person) => service.personMessages(person.id).then((answer) => answer.data.map((message) => ({ person, message })))))
      .then((groups) => {
        if (!live) return
        setLoaded({ for: split, drafts: groups.flat()
          .filter(({ message }) => SENDABLE_DRAFT_STATUSES.includes(message.status) && (message.body ?? '').trim() !== '')
          .map(({ person, message }) => ({ id: message.id, recipientId: String(person.id), label: personLabel(person), subject: message.subject, body: message.body ?? '', status: message.status })) })
      })
      .catch(() => { /* no picker */ })
    return () => { live = false }
  }, [split, service])

  const hooks = useMemo<SavedDraftHooks>(() => ({
    start: async ({ draftId, channel, subject, body }) => { await gtm.directStart(draftId, { channel, subject, body }) },
    finish: async ({ draftId, channel, ok, detail }) => { await gtm.directFinish(draftId, { channel, ok, detail }) },
  }), [gtm])

  // E-mail goes through the server's gated send when the service has it; without it (a test double, an older server) the dialog keeps its previous route.
  const sendEmail = useMemo(() => {
    const send = service.sendEmail?.bind(service)
    return send ? (input: EmailSendInput) => sendEmailInChunks({ sendEmail: send }, input) : undefined
  }, [service])

  return (
    <BulkSendMessageDialog
      isOpen={request !== null && recipients.length > 0}
      onClose={onClose}
      onSent={(message) => onDone(left > 0 ? `${message} ${left} ${left === 1 ? 'person was' : 'people were'} left out (opted out, suppressed or do not contact).` : message)}
      savedDrafts={savedDrafts}
      savedDraftHooks={hooks}
      onSaveDraft={async ({ ids: chosen, subject, body, messages, draftId }) => {
        // A saved draft that is open is updated in place, never saved a second time.
        if (draftId !== undefined) {
          await gtm.update(draftId, { subject, body })
          return 'The saved draft was updated. Nothing was sent. Submit it for approval in Messages.'
        }
        // The same call "Write message" makes: one draft per person, nothing sent, to be checked and submitted for approval in Messages.
        // Reviewed per-person AI text is saved one person at a time, because each has their own subject and body.
        const calls = messages
          ? chosen.map((id) => ({ person_ids: [Number(id)], subject: messages[id]?.subject || subject, body: messages[id]?.body || body }))
          : [{ person_ids: chosen.map(Number), subject, body }]
        let drafted = 0
        let refused = 0
        for (const call of calls) {
          const response = await service.writeMessages(call)
          drafted += response.data.drafted
          refused += response.data.refused
        }

        return `${draftSummary(drafted, refused)} Nothing was sent. Check and submit them for approval in Messages.`
      }}
      relatedType="communication"
      ids={ids}
      recipients={recipients}
      initialChannel={request?.channel ?? 'email'}
      sendEmail={sendEmail}
    />
  )
}
