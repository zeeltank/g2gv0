/**
 * How a certificate is said: the chip for its state, the line for its dates and the name of the file it downloads as. Pure, so each case is proved on its own.
 */
import type { CertificateState, EmployeeCertificate } from '@/services/organization/employee-record'
import { dayText } from './shared'

export type Chip = { variant: 'success' | 'warning' | 'error' | 'pending' | 'inactive'; label: string }

/** Within this many days of the end a certificate is "expiring" (the server's own rule; the legend repeats it). */
export const EXPIRING_DAYS = 60

export function chipOf(state: CertificateState, daysToExpiry: number | null): Chip {
  switch (state) {
    case 'valid': return { variant: 'success', label: 'Valid' }
    case 'expiring':
      return { variant: 'warning', label: daysToExpiry !== null && daysToExpiry >= 0 ? (daysToExpiry === 0 ? 'Expires today' : daysToExpiry === 1 ? 'Expires in 1 day' : `Expires in ${daysToExpiry} days`) : 'Expires soon' }
    case 'expired': return { variant: 'error', label: 'Expired' }
    case 'pending': return { variant: 'pending', label: 'Pending' }
    case 'superseded': return { variant: 'inactive', label: 'Replaced' }
    case 'revoked': return { variant: 'error', label: 'Withdrawn' }
  }
}

/** "Issued 23 Dec 2026 · Expires 23 Dec 2027": only the dates there are. */
export function datesLine(certificate: Pick<EmployeeCertificate, 'issued_on' | 'expires_on' | 'state'>): string {
  const issued = dayText(certificate.issued_on)
  const ends = dayText(certificate.expires_on)
  return [
    issued ? `Issued ${issued}` : '',
    ends ? `${certificate.state === 'expired' ? 'Expired' : 'Expires'} ${ends}` : '',
  ].filter(Boolean).join(' · ')
}

/** "Issuer · number": only what is there. */
export const sourceLine = (certificate: Pick<EmployeeCertificate, 'issuer' | 'number'>): string =>
  [certificate.issuer, certificate.number].filter(Boolean).join(' · ')

/** The one-line summary above the list: "4 certificates · 1 expiring soon · 1 expired". */
export function countsLine(counts: { total: number; expiring: number; expired: number }): string {
  const parts = [counts.total === 1 ? '1 certificate' : `${counts.total} certificates`]
  if (counts.expiring > 0) parts.push(`${counts.expiring} expiring soon`)
  if (counts.expired > 0) parts.push(`${counts.expired} expired`)
  return parts.join(' · ')
}

const EXTENSION: Record<string, string> = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }

/** What a download is saved as: the title, with the extension the file's own type says. */
export function fileNameFor(title: string, mimeType: string): string {
  const base = title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'certificate'
  return `${base}${EXTENSION[mimeType.toLowerCase().split(';')[0].trim()] ?? ''}`
}
