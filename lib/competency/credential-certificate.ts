/**
 * THE WORDS AND RULES OF "DOWNLOAD CERTIFICATE" FOR A VERIFIED CREDENTIAL (PL4c, 7 Dec 2026; owner decision DEC21 = A: the Learning certificate's look, reused).
 *
 * A credential HR has verified can be issued as a PDF - from HR's register and from the person's own My Certifications page. The SERVER decides who may have one (a verified credential, not
 * a revoked one, inside the caller's organisation, and on the person's page only their own); this file only decides whether the SCREEN offers the button, what the saved file is called, and
 * what a refusal reads like - so each rule is tested without mounting anything, and the screen never offers what the server would refuse.
 *
 * A server older than this step has no such endpoint and answers 404. The button then disappears for the rest of the visit (`unavailable`) and the page says once that certificates are not
 * available yet, instead of leaving a button that always fails.
 */

/** What the button says on both screens. */
export const CERTIFICATE_BUTTON = 'Download certificate'

/** Shown once, when the server has no certificate endpoint (an older back end). */
export const CERTIFICATE_UNAVAILABLE = 'Certificates are not available on this server yet.'

const COULD_NOT_DOWNLOAD = 'The certificate could not be downloaded. Try again in a moment.'

/** The least a credential must tell us for the screen to decide. An older server sends no `status` on some rows; a missing field means "do not offer". */
export interface CertificateSubject {
  id: number
  name: string | null
  verification_status?: string | null
  status?: string | null
}

/** Offered only for a credential HR has verified, and never for one that has been revoked. An expired one still has a certificate (the page says Expired). */
export function canIssueCertificate(item: CertificateSubject): boolean {
  return item.verification_status === 'verified' && item.status !== 'revoked'
}

/**
 * The name the saved file gets: `credential-certificate-<id>-<name>.pdf`, ASCII only so it is safe whatever the credential is called. It follows the server's own filename; the two need not
 * agree letter for letter on unusual names, because the browser takes the name from this one.
 */
export function certificateFilename(item: Pick<CertificateSubject, 'id' | 'name'>): string {
  const slug = (item.name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

  return `credential-certificate-${item.id}${slug ? `-${slug}` : ''}.pdf`
}

/**
 * What a failed download means for the screen. `unavailable` = the endpoint is not there (404): hide the button. Otherwise the server's own sentence is shown (it says why: not verified yet,
 * revoked, not yours), and a failure with no sentence of its own - a dropped connection, a bare error - says to try again.
 */
export function certificateFailure(status: number | undefined, serverMessage: string): { unavailable: boolean; message: string } {
  if (status === 404) return { unavailable: true, message: CERTIFICATE_UNAVAILABLE }

  const message = serverMessage.trim()
  // A browser's own network error ("Failed to fetch", "Load failed") is not a sentence for a person.
  const usable = message !== '' && status !== undefined
  return { unavailable: false, message: usable ? message : COULD_NOT_DOWNLOAD }
}
