import type { LearningCertificate } from '../../services/lms/learning'
import { dateText } from './date-text'

/**
 * HOW A COURSE-COMPLETION CERTIFICATE IS WORDED ON "MY CERTIFICATIONS" (QF15, 5 Dec 2026; owner point 22).
 *
 * My Certifications used to show only the competency module's credential register (recorded by HR). The certificates the LMS already issues when someone finishes a course -
 * with a PDF, a number and a public verification code - never appeared there, and the empty state said "Certifications are issued and recorded by HR" to a person who held
 * two. This file decides the words for one LMS certificate; the screen downloads the PDF through the LMS's own endpoint.
 *
 * A course certificate has two kinds of status: `active`, or `superseded` when it was reissued (the original is kept, marked replaced). Expiry is optional: none of the
 * certificates on dev or live expires today, and "does not expire" is said as such, never as a blank. The "expiring soon" window is the server's (`expiry_state`), not
 * a number copied into the browser.
 *
 * Pure and date-library-free (no locale, no time zone), so every case is tested without mounting the screen.
 */
export type CertificateTone = 'success' | 'warning' | 'error' | 'inactive'

export interface CourseCertificateRow {
  id: number
  title: string
  number: string
  issuedText: string
  expiryText: string
  statusLabel: string
  tone: CertificateTone
  /** The public code a third party types into the verify page; null on old rows. */
  verificationCode: string | null
}

export { dateText }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function expiryText(c: LearningCertificate): string {
  if (!c.expires_at) return 'Does not expire'
  const date = dateText(c.expires_at) ?? c.expires_at
  const days = c.days_to_expiry
  if (days === null || days === undefined) return `Expires ${date}`
  if (days < 0) return `Expired ${plural(Math.abs(days), 'day')} ago`
  if (days === 0) return 'Expires today'
  return `Expires ${date} · ${plural(days, 'day')} left`
}

function status(c: LearningCertificate): { label: string; tone: CertificateTone } {
  if (c.status === 'superseded' || c.superseded_by != null) return { label: 'Replaced by a newer certificate', tone: 'inactive' }
  if (c.status && c.status !== 'active') return { label: c.status.charAt(0).toUpperCase() + c.status.slice(1), tone: 'error' }
  if (c.expiry_state === 'expired') return { label: 'Expired', tone: 'error' }
  if (c.expiry_state === 'expiring') return { label: 'Expiring soon', tone: 'warning' }
  return { label: 'Valid', tone: 'success' }
}

export function courseCertificateRow(c: LearningCertificate): CourseCertificateRow {
  const s = status(c)
  const issued = dateText(c.issued_at)
  return {
    id: c.id,
    title: (c.name && c.name.trim()) || (c.course_title && c.course_title.trim()) || 'Course certificate',
    number: c.certificate_number,
    issuedText: issued ? `Issued ${issued}` : 'Issue date not recorded',
    expiryText: expiryText(c),
    statusLabel: s.label,
    tone: s.tone,
    verificationCode: c.verification_code ?? null,
  }
}
