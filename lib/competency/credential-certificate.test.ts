import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CERTIFICATE_UNAVAILABLE,
  canIssueCertificate,
  certificateFailure,
  certificateFilename,
} from './credential-certificate'

/**
 * The words and rules of "Download certificate" for a verified credential (PL4c, 7 Dec 2026). The server decides who may have a certificate (a verified credential, not a revoked one);
 * this file only decides whether the SCREEN offers the button, what the saved file is called, and what a refusal reads like.
 */

describe('when the screen offers the download', () => {
  it('only for a credential HR has verified', () => {
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: 'verified', status: 'valid' }), true)
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: 'pending', status: 'valid' }), false)
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: 'rejected', status: 'valid' }), false)
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: null, status: 'valid' }), false)
  })

  it('an expired credential still has one (the page says Expired); a revoked one does not', () => {
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: 'verified', status: 'expired' }), true)
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP', verification_status: 'verified', status: 'revoked' }), false)
  })

  it('an older server that does not send the fields offers nothing', () => {
    assert.equal(canIssueCertificate({ id: 1, name: 'PMP' }), false)
  })
})

describe('the saved file name', () => {
  it('is ASCII and carries the id and the name, like the server\'s own', () => {
    assert.equal(certificateFilename({ id: 12, name: 'PMP - Project Management Professional' }), 'credential-certificate-12-pmp-project-management-professional.pdf')
  })

  it('drops quotes, slashes and accents instead of putting them in a file name', () => {
    assert.equal(certificateFilename({ id: 3, name: 'Café "Safety" / First Aid' }), 'credential-certificate-3-cafe-safety-first-aid.pdf')
  })

  it('a name with nothing usable still gives a file name', () => {
    assert.equal(certificateFilename({ id: 5, name: null }), 'credential-certificate-5.pdf')
    assert.equal(certificateFilename({ id: 5, name: '!!!' }), 'credential-certificate-5.pdf')
  })

  it('a very long name is cut', () => {
    const name = certificateFilename({ id: 9, name: 'Advanced Project Governance '.repeat(10) })
    assert.ok(name.length <= 'credential-certificate-9-'.length + 60 + '.pdf'.length)
    assert.match(name, /^credential-certificate-9-advanced-project-governance.*[a-z0-9]\.pdf$/)
  })
})

describe('a refusal, in words', () => {
  it('404: the server has no such endpoint (an older back end), so the button is hidden and the page says why', () => {
    const failure = certificateFailure(404, 'Not Found')
    assert.equal(failure.unavailable, true)
    assert.equal(failure.message, CERTIFICATE_UNAVAILABLE)
  })

  it('403 and 409: the server\'s own sentence is shown and the button stays', () => {
    const waiting = certificateFailure(409, 'HR has not verified this credential yet, so no certificate can be issued for it.')
    assert.equal(waiting.unavailable, false)
    assert.match(waiting.message, /HR has not verified/)
    assert.equal(certificateFailure(403, 'You can only download the certificate of your own credentials.').unavailable, false)
  })

  it('anything else, or nothing at all (a dropped connection), says to try again and never prints an empty message', () => {
    for (const failure of [certificateFailure(500, ''), certificateFailure(undefined, ''), certificateFailure(undefined, 'Failed to fetch')]) {
      assert.equal(failure.unavailable, false)
      assert.match(failure.message, /could not be downloaded/i)
    }
    assert.equal(certificateFailure(500, 'The certificate could not be produced. Try again, or ask for help if it keeps failing.').message.startsWith('The certificate could not be produced'), true)
  })
})
