'use client'

import { useMemo } from 'react'
import { ChevronDown, Mail, MessageCircle, MessageSquare, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { BulkSendMessageDialog, type MessageChannel, type RecipientInfo } from '@/components/domain/crm/bulk-send-message-dialog'
import { personLabel } from '@/lib/signals/outreach-model'
import type { OutreachPerson } from '@/services/signals/outreach-types'

/**
 * Sending from Outreach reuses the Leads send dialog and its `/api/crm/bulk-message` route as they are (same SMTP mailbox, SMS gateway and WhatsApp Cloud API settings).
 * An Outreach person is not a CRM record, so the route's `communication` mode is used: it takes each recipient's own email and phone from the request instead of reading a CRM table.
 */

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

export const toRecipient = (person: OutreachPerson): RecipientInfo => ({
  id: String(person.id),
  name: personLabel(person),
  email: (person.email || person.secondary_email || '').trim() || null,
  phone: (person.mobile || person.phone || '').trim() || null,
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
export function OutreachSendDialog({ request, onClose, onDone }: { request: SendRequest | null; onClose: () => void; onDone: (message: string) => void }) {
  const split = useMemo(() => (request ? splitForSend(request.people, request.channel) : null), [request])
  const recipients = useMemo(() => (split ? split.allowed.map(toRecipient) : []), [split])
  const ids = useMemo(() => recipients.map((recipient) => recipient.id), [recipients])
  const left = split?.blocked.length ?? 0

  return (
    <BulkSendMessageDialog
      isOpen={request !== null && recipients.length > 0}
      onClose={onClose}
      onSent={(message) => onDone(left > 0 ? `${message} ${left} ${left === 1 ? 'person was' : 'people were'} left out (opted out, suppressed or do not contact).` : message)}
      relatedType="communication"
      ids={ids}
      recipients={recipients}
      initialChannel={request?.channel ?? 'email'}
    />
  )
}
