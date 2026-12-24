import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  chipOf, countsLine, datesLine, EXPIRING_DAYS, fileNameFor, sourceLine,
} from '../../components/domain/organization/edit-employee/profile/certificate-model'
import type { CertificateState } from '../../services/organization/employee-record'

/** How a certificate is said: the chip for its state, its dates, who issued it, the line that sums the list up, and the name a download is saved under. */

describe('Certificates: the chip for each state', () => {
  it('says each state in one plain word, and the day count while one is about to run out', () => {
    const chips = (state: CertificateState, days: number | null = null) => chipOf(state, days)
    assert.deepEqual(chips('valid'), { variant: 'success', label: 'Valid' })
    assert.deepEqual(chips('expired'), { variant: 'error', label: 'Expired' })
    assert.deepEqual(chips('pending'), { variant: 'pending', label: 'Pending' })
    assert.deepEqual(chips('superseded'), { variant: 'inactive', label: 'Replaced' })
    assert.deepEqual(chips('revoked'), { variant: 'error', label: 'Withdrawn' })
    assert.deepEqual(chips('expiring', 12), { variant: 'warning', label: 'Expires in 12 days' })
    assert.deepEqual(chips('expiring', 1), { variant: 'warning', label: 'Expires in 1 day' })
    assert.deepEqual(chips('expiring', 0), { variant: 'warning', label: 'Expires today' })
    assert.deepEqual(chips('expiring', null), { variant: 'warning', label: 'Expires soon' })
    assert.deepEqual(chips('expiring', -3), { variant: 'warning', label: 'Expires soon' }, 'a negative count is never printed')
  })

  it('names the window the server uses for “expiring”', () => {
    assert.equal(EXPIRING_DAYS, 60)
  })
})

describe('Certificates: the lines around a chip', () => {
  it('writes the dates there are, as "Issued 1 Jan 2026 · Expires 1 Jan 2027"', () => {
    assert.equal(datesLine({ issued_on: '2026-01-01', expires_on: '2027-01-01', state: 'valid' }), 'Issued 1 Jan 2026 · Expires 1 Jan 2027')
    assert.equal(datesLine({ issued_on: '2024-01-01', expires_on: '2025-01-01', state: 'expired' }), 'Issued 1 Jan 2024 · Expired 1 Jan 2025')
    assert.equal(datesLine({ issued_on: '2026-01-01', expires_on: null, state: 'valid' }), 'Issued 1 Jan 2026')
    assert.equal(datesLine({ issued_on: null, expires_on: null, state: 'pending' }), '')
  })

  it('writes who issued it and its number, leaving out what is not there', () => {
    assert.equal(sourceLine({ issuer: 'Example Board', number: 'EB-1001' }), 'Example Board · EB-1001')
    assert.equal(sourceLine({ issuer: null, number: 'EB-1001' }), 'EB-1001')
    assert.equal(sourceLine({ issuer: null, number: null }), '')
  })

  it('sums the list up in one line', () => {
    assert.equal(countsLine({ total: 1, expiring: 0, expired: 0 }), '1 certificate')
    assert.equal(countsLine({ total: 4, expiring: 1, expired: 1 }), '4 certificates · 1 expiring soon · 1 expired')
  })

  it('saves a download under the certificate’s title with the extension its type says', () => {
    assert.equal(fileNameFor('First aid', 'application/pdf'), 'First aid.pdf')
    assert.equal(fileNameFor('Safety / Fire: level 2', 'image/png'), 'Safety Fire level 2.png', 'no character a file name cannot hold')
    assert.equal(fileNameFor('Scan', 'image/jpeg; charset=binary'), 'Scan.jpg')
    assert.equal(fileNameFor('Scan', 'application/octet-stream'), 'Scan', 'an unknown type adds nothing')
    assert.equal(fileNameFor('///', 'application/pdf'), 'certificate.pdf', 'a title with nothing in it still has a name')
  })
})
