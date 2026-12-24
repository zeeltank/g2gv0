/**
 * The emergency-contact form as plain data: what each box holds, what is wrong with it, and what is sent. The rules are the server's own (CONTRACT section 4.2), said before
 * the round trip; the server checks them again.
 *
 *   - name 2 to 150 characters; how they are related is one of the list, and "Other" asks in what way (up to 60);
 *   - the number is checked after the spaces, hyphens, brackets and a leading zero are taken out: digits only, 4 to 14 of them; for +91 exactly 10, starting 6 to 9;
 *   - a second number is optional; an e-mail address is optional and valid.
 *
 * A country is chosen by its two letters (several countries share one calling code), and the code that is sent is that country's.
 */
import type { DialCodeOption, EmergencyContact, EmergencyContactInput, RelationshipOption } from '@/services/organization/employee-record'

export const CONTACT_TEXT_KEYS = ['full_name', 'relationship', 'relationship_other', 'phone_region', 'phone_number', 'alt_phone_region', 'alt_phone_number', 'email'] as const
export type ContactKey = (typeof CONTACT_TEXT_KEYS)[number]
export type ContactForm = Record<ContactKey, string> & { is_primary: boolean }
export type ContactErrors = Partial<Record<ContactKey, string>>

/** India's two letters: the country a new contact starts on, because the lists start there. */
export const HOME_REGION = 'IN'

export const limitSentence = (max: number): string => `You can keep up to ${max} emergency contacts.`

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const dialOf = (regions: ReadonlyArray<DialCodeOption>, region: string): string => regions.find((entry) => entry.country_code === region)?.dial_code ?? ''

/** What the number is once spaces, hyphens, dots and brackets are gone, a typed "+" and the chosen calling code are gone, and one leading zero is gone. */
export function cleanNumber(raw: string, dial = ''): string {
  let text = raw.replace(/[\s\-.()[\]]/g, '')
  const code = dial.replace(/\D/g, '')
  if (code !== '' && text.startsWith(`+${code}`)) text = text.slice(code.length + 1)
  return text.replace(/^0/, '')
}

/** The reason a number is wrong for its calling code, or null. */
export function numberProblem(dial: string, raw: string): string | null {
  const digits = cleanNumber(raw, dial)
  if (digits === '') return 'Enter a phone number.'
  if (!/^\d+$/.test(digits)) return 'A phone number has digits only. Spaces and hyphens are fine.'
  if (digits.length < 4 || digits.length > 14) return 'A phone number has 4 to 14 digits.'
  if (dial === '+91' && !/^[6-9]\d{9}$/.test(digits)) return 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.'
  return null
}

export function emptyContact(): ContactForm {
  return { full_name: '', relationship: '', relationship_other: '', phone_region: HOME_REGION, phone_number: '', alt_phone_region: HOME_REGION, alt_phone_number: '', email: '', is_primary: false }
}

/** The form of a saved contact. The country is the first one that has the contact's calling code (India for +91). */
export function contactOf(contact: EmergencyContact, dialCodes: ReadonlyArray<DialCodeOption>): ContactForm {
  const region = (dial: string | null) => dialCodes.find((entry) => entry.dial_code === dial)?.country_code ?? HOME_REGION
  return {
    full_name: contact.full_name,
    relationship: contact.relationship,
    relationship_other: contact.relationship_other ?? '',
    phone_region: region(contact.phone_country_code),
    phone_number: contact.phone_number,
    alt_phone_region: region(contact.alt_phone_country_code),
    alt_phone_number: contact.alt_phone_number ?? '',
    email: contact.email ?? '',
    is_primary: contact.is_primary,
  }
}

export function contactProblems(
  form: ContactForm,
  lists: { relationships: ReadonlyArray<RelationshipOption>; dialCodes: ReadonlyArray<DialCodeOption> },
): ContactErrors {
  const problems: ContactErrors = {}
  const name = form.full_name.trim()
  if (name === '') problems.full_name = 'Enter their full name.'
  else if (name.length < 2) problems.full_name = 'A name needs at least 2 characters.'
  else if (name.length > 150) problems.full_name = 'A name can be up to 150 characters.'

  if (!lists.relationships.some((entry) => entry.code === form.relationship)) problems.relationship = 'Choose how they are related to this person.'
  else if (form.relationship === 'other') {
    const other = form.relationship_other.trim()
    if (other === '') problems.relationship_other = 'Say how they are related.'
    else if (other.length > 60) problems.relationship_other = 'This can be up to 60 characters.'
  }

  const dial = dialOf(lists.dialCodes, form.phone_region)
  if (dial === '') problems.phone_region = 'Choose a country code.'
  else {
    const problem = numberProblem(dial, form.phone_number)
    if (problem) problems.phone_number = problem
  }

  if (form.alt_phone_number.trim() !== '') {
    const altDial = dialOf(lists.dialCodes, form.alt_phone_region)
    if (altDial === '') problems.alt_phone_region = 'Choose a country code.'
    else {
      const problem = numberProblem(altDial, form.alt_phone_number)
      if (problem) problems.alt_phone_number = problem
    }
  }

  const email = form.email.trim()
  if (email !== '' && (!EMAIL.test(email) || email.length > 191)) problems.email = 'Enter a valid email address.'

  return problems
}

/** What is sent: numbers as digits only, a second number only when there is one, an empty e-mail as nothing. */
export function contactPayload(form: ContactForm, dialCodes: ReadonlyArray<DialCodeOption>): EmergencyContactInput {
  const dial = dialOf(dialCodes, form.phone_region)
  const altDial = dialOf(dialCodes, form.alt_phone_region)
  const hasAlt = form.alt_phone_number.trim() !== ''
  const email = form.email.trim()

  return {
    full_name: form.full_name.trim(),
    relationship: form.relationship,
    relationship_other: form.relationship === 'other' ? form.relationship_other.trim() : null,
    phone_country_code: dial,
    phone_number: cleanNumber(form.phone_number, dial),
    alt_phone_country_code: hasAlt ? altDial : null,
    alt_phone_number: hasAlt ? cleanNumber(form.alt_phone_number, altDial) : null,
    email: email === '' ? null : email,
    is_primary: form.is_primary,
  }
}

/** "+91 9876543210" */
export const numberText = (code: string | null | undefined, number: string | null | undefined): string => [code, number].filter(Boolean).join(' ')

/** How they are related, in the words the person would use: the typed "other" words when there are some. */
export const relationText = (contact: Pick<EmergencyContact, 'relationship' | 'relationship_label' | 'relationship_other'>): string =>
  contact.relationship === 'other' && contact.relationship_other ? contact.relationship_other : contact.relationship_label
