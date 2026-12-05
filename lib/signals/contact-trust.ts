/** Honest, short explanation of a contact's stored verification tier. The tier is provenance only: no mailbox or deliverability check is ever performed. */
export interface ContactTrustInput {
  verification?: string | null
  email?: string | null
  /** Optional server-supplied reasons (verification_detail.reasons); shown instead of the derived text when present. */
  verification_reasons?: string[] | null
}

const NOT_CHECKED = 'Mailbox not checked; delivery is not guaranteed.'

export function contactTrustLabel(v: string | null | undefined): string {
  switch (v) {
    case 'verified': return 'Source verified'
    case 'generic': return 'Shared inbox'
    case 'personal_domain': return 'Personal email domain'
    default: return 'Unverified'
  }
}

export function contactTrustExplanation(c: ContactTrustInput): string {
  if (c.verification_reasons && c.verification_reasons.length > 0) return c.verification_reasons.join(' ')
  const hasEmail = !!c.email
  switch (c.verification) {
    case 'verified':
      return hasEmail ? `Email domain matches the organisation's own website. ${NOT_CHECKED}` : "Printed on the organisation's own website. Phone not called."
    case 'generic': return `Shared inbox, not a named person. ${NOT_CHECKED}`
    case 'personal_domain': return `Free-mail address; it may belong to anyone. ${NOT_CHECKED}`
    default: return hasEmail ? `Found on the public web; the email domain is not confirmed as the organisation's own. ${NOT_CHECKED}` : 'Found on the public web; not confirmed.'
  }
}
