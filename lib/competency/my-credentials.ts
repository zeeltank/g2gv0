import type { MyCertificationItem, MyCredentialPayload } from '../../services/competency/my-certifications'
import { dateText } from './date-text'

/**
 * THE WORDS AND THE RULES OF "ADD A CREDENTIAL" ON MY CERTIFICATIONS (PL4a, 7 Dec 2026; owner decision DEC20: an employee can submit a credential for HR to verify).
 *
 * A person can now put a professional credential they hold on the register. HR checks it. This file is the part with no screen in it: what the form holds, what it sends, what it
 * refuses before sending, and how a credential's standing is worded (waiting for HR / verified / rejected with the reason), so each rule is tested without mounting anything.
 *
 * The server decides everything that matters (the holder is always the caller, a new credential is always "waiting", a verified or rejected one cannot be changed, a competency
 * must be one of this organisation's); this file only mirrors those rules so the screen does not offer what the server would refuse. A server that is older than this step sends
 * none of the new keys: `can_edit` then reads as "not changeable" and nothing here offers an edit.
 */

/** The credential types HR's own dialog offers (QF14), so one credential is described in the same words on both screens. */
export const CREDENTIAL_TYPE_OPTIONS = [
  { value: 'Industry Certification', label: 'Industry Certification' },
  { value: 'Vendor Certification', label: 'Vendor Certification' },
  { value: 'Internal Certification', label: 'Internal Certification' },
  { value: 'Regulatory', label: 'Regulatory' },
  { value: 'License', label: 'License' },
]

/** What the add / edit form holds. Everything is text, as it is typed; `competencyId` is the picked id as a string ('' = none). */
export interface CredentialForm {
  name: string
  certificationType: string
  issuingBody: string
  credentialId: string
  issuedDate: string
  expiryDate: string
  competencyId: string
  notes: string
}

export const EMPTY_FORM: CredentialForm = {
  name: '',
  certificationType: '',
  issuingBody: '',
  credentialId: '',
  issuedDate: '',
  expiryDate: '',
  competencyId: '',
  notes: '',
}

/** The form for an existing credential (edit), or an empty one (add). */
export function formFrom(item?: MyCertificationItem | null): CredentialForm {
  if (!item) return { ...EMPTY_FORM }
  return {
    name: item.name ?? '',
    certificationType: item.certification_type ?? '',
    issuingBody: item.issuing_body ?? '',
    credentialId: item.credential_id ?? '',
    issuedDate: item.issued_date ?? '',
    expiryDate: item.expiry_date ?? '',
    competencyId: item.competency_id ? String(item.competency_id) : '',
    notes: item.notes ?? '',
  }
}

/** The sentence to show before anything is sent, or null when the form is fine. The server says the same things (and is the one that counts). */
export function formProblem(form: CredentialForm): string | null {
  if (!form.name.trim()) return 'Credential name is required.'
  if (form.issuedDate && form.expiryDate && form.expiryDate < form.issuedDate) return 'Valid until cannot be earlier than valid from.'
  return null
}

const FIELD_OF: Array<[keyof CredentialForm, keyof MyCredentialPayload]> = [
  ['name', 'name'],
  ['certificationType', 'certification_type'],
  ['issuingBody', 'issuing_body'],
  ['credentialId', 'credential_id'],
  ['issuedDate', 'issued_date'],
  ['expiryDate', 'expiry_date'],
  ['competencyId', 'competency_id'],
  ['notes', 'notes'],
]

function valueOf(form: CredentialForm, key: keyof CredentialForm): string | number | null {
  const text = form[key].trim()
  if (text === '') return null
  return key === 'competencyId' ? Number(text) : text
}

/**
 * What to send. A NEW credential sends only the fields that have a value (an empty valid-until simply means "never expires"). An EDIT sends only the fields that differ from what the
 * credential held, and a field the person emptied is sent as an explicit null - that is how "clear the valid-until date" reaches the server - so an unrelated edit never blanks anything.
 */
export function payloadFrom(form: CredentialForm, initial?: CredentialForm | null): MyCredentialPayload {
  const payload: Record<string, string | number | null> = {}
  for (const [formKey, payloadKey] of FIELD_OF) {
    const value = valueOf(form, formKey)
    if (initial) {
      if (value !== valueOf(initial, formKey)) payload[payloadKey] = value
    } else if (value !== null) {
      payload[payloadKey] = value
    }
  }
  return payload as unknown as MyCredentialPayload
}

/* ------------------------------ standing ------------------------------ */

export type CredentialStandingKey = 'waiting' | 'verified' | 'rejected'

export interface CredentialStanding {
  key: CredentialStandingKey
  label: string
  /** StatusBadge variant. */
  tone: 'pending' | 'success' | 'error'
  /** One sentence under the chip. */
  sentence: string
}

/** Said when HR rejected a credential and left no reason (twenty-two rows on dev were rejected before reasons were kept). */
export const NO_REASON_SENTENCE = 'HR rejected this credential and did not say why. Ask HR, or add it again with the right details.'

/** How a credential stands with HR, in words. A missing verification state is "waiting": that is what the register has always called it. */
export function standingOf(item: Pick<MyCertificationItem, 'verification_status' | 'submitted_by_me' | 'rejection_reason' | 'verified_on'>): CredentialStanding {
  if (item.verification_status === 'verified') {
    return { key: 'verified', label: 'Verified', tone: 'success', sentence: item.verified_on ? `Verified by HR on ${dateText(item.verified_on) ?? item.verified_on}.` : 'Verified by HR.' }
  }
  if (item.verification_status === 'rejected') {
    const reason = item.rejection_reason?.trim()
    return { key: 'rejected', label: 'Rejected', tone: 'error', sentence: reason ? `Rejected: ${reason}` : NO_REASON_SENTENCE }
  }
  return {
    key: 'waiting',
    label: 'Waiting for HR to verify',
    tone: 'pending',
    sentence: item.submitted_by_me
      ? 'You submitted this. HR will check it. Until then you can change or withdraw it.'
      : 'HR recorded this credential and has not verified it yet.',
  }
}

/** May the person still change or withdraw it? Only when the server says so: an older server sends nothing and nothing is offered. */
export function canChange(item: Pick<MyCertificationItem, 'can_edit'>): boolean {
  return item.can_edit === true
}

/** Why it cannot be changed, in one sentence, or null when it can (or when an older server gave no reason to speak of). */
export function lockReason(item: Pick<MyCertificationItem, 'can_edit' | 'verification_status' | 'submitted_by_me'>): string | null {
  if (item.can_edit !== false) return null
  if (item.verification_status === 'verified') return 'HR has verified this credential, so it can no longer be changed.'
  if (item.verification_status === 'rejected') return 'HR rejected this credential, so it can no longer be changed. Add it again with the right details.'
  if (item.submitted_by_me === false) return 'Only HR can change a credential HR recorded for you. Ask HR if something needs to change.'
  return null
}

/** How many of the person's credentials still wait for HR. */
export function waitingCount(items: ReadonlyArray<Pick<MyCertificationItem, 'verification_status'>>): number {
  return items.filter((item) => item.verification_status !== 'verified' && item.verification_status !== 'rejected').length
}

/**
 * The register's one name for each verification state, on HR's screen and the person's: "pending" is "Waiting for verification" everywhere (HR's chip, its filter and its tab),
 * so nobody has to translate between a stored word and the sentence on the other screen.
 */
export function verificationLabel(status: string | null | undefined): string {
  if (status === 'verified') return 'Verified'
  if (status === 'rejected') return 'Rejected'
  return 'Waiting for verification'
}

/** The attachment's own sentence in the form: a file or a link, neither is fine when adding (the person can attach later). */
export const ATTACHMENT_HELP = 'PDF, image or Word document, up to 10 MB. You can also add a link instead.'

/** The sentence after a submission, naming what happens next. */
export const SUBMITTED_MESSAGE = 'Credential submitted. HR will verify it.'
