import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { courseCertificateRow, dateText } from './course-certificates'
import type { LearningCertificate } from '../../services/lms/learning'

/**
 * QF15 - how a course-completion certificate is worded on My Certifications. The first case is the real shape of user 28's two certificates on dev (5 Dec): active,
 * no expiry, with a verification code.
 */
const cert = (over: Partial<LearningCertificate> = {}): LearningCertificate => ({
  user_id: 28, learner_name: 'Scholar Clone', employee_no: null, days_to_expiry: null, id: 3, course_id: 31, skill_id: null, certificate_number: 'CERT-2026-0003',
  course_title: 'Back-End Design and Development', name: null, description: null, tags: null, verification_code: 'k3j9x2', supersedes: null, superseded_by: null,
  reissued_at: null, issued_at: '2026-10-12 06:42:06', expires_at: null, status: 'active', display_image: null, subject_category: null, skill_title: null,
  expiry_state: 'active', ...over,
})

describe('dateText', () => {
  it('writes a date as "12 Oct 2026" without any locale or time-zone effect', () => {
    assert.equal(dateText('2026-10-12 06:42:06'), '12 Oct 2026')
    assert.equal(dateText('2026-01-05T23:59:59Z'), '5 Jan 2026')
    assert.equal(dateText('2026-12-31'), '31 Dec 2026')
  })
  it('is null for anything that is not a date', () => {
    for (const bad of [null, undefined, '', 'n/a', '2026-13-01', '12/10/2026']) assert.equal(dateText(bad as string | null), null)
  })
})

describe('courseCertificateRow', () => {
  it('user 28\'s real shape: valid, issued 12 Oct 2026, does not expire, with its number and code', () => {
    const r = courseCertificateRow(cert())
    assert.deepEqual(r, {
      id: 3, title: 'Back-End Design and Development', number: 'CERT-2026-0003', issuedText: 'Issued 12 Oct 2026', expiryText: 'Does not expire',
      statusLabel: 'Valid', tone: 'success', verificationCode: 'k3j9x2',
    })
  })

  it('the credential title wins over the course title; a blank title falls back, then to a generic name', () => {
    assert.equal(courseCertificateRow(cert({ name: 'Certified Back-End Developer' })).title, 'Certified Back-End Developer')
    assert.equal(courseCertificateRow(cert({ name: '   ' })).title, 'Back-End Design and Development')
    assert.equal(courseCertificateRow(cert({ name: null, course_title: null })).title, 'Course certificate')
  })

  it('a certificate with an expiry says how long is left, or how long ago it lapsed, or that it expires today', () => {
    assert.equal(courseCertificateRow(cert({ expires_at: '2027-01-05 00:00:00', days_to_expiry: 61 })).expiryText, 'Expires 5 Jan 2027 · 61 days left')
    assert.equal(courseCertificateRow(cert({ expires_at: '2027-01-05 00:00:00', days_to_expiry: 1 })).expiryText, 'Expires 5 Jan 2027 · 1 day left')
    assert.equal(courseCertificateRow(cert({ expires_at: '2026-12-02 00:00:00', days_to_expiry: -3 })).expiryText, 'Expired 3 days ago')
    assert.equal(courseCertificateRow(cert({ expires_at: '2026-12-05 00:00:00', days_to_expiry: 0 })).expiryText, 'Expires today')
    assert.equal(courseCertificateRow(cert({ expires_at: '2027-01-05 00:00:00', days_to_expiry: null })).expiryText, 'Expires 5 Jan 2027')
  })

  it('the "expiring soon" window is the server\'s expiry_state, not a number in the browser', () => {
    const soon = courseCertificateRow(cert({ expires_at: '2027-02-20 00:00:00', days_to_expiry: 80, expiry_state: 'expiring' }))
    assert.deepEqual([soon.statusLabel, soon.tone], ['Expiring soon', 'warning'])
    const lapsed = courseCertificateRow(cert({ expires_at: '2026-11-20 00:00:00', days_to_expiry: -15, expiry_state: 'expired' }))
    assert.deepEqual([lapsed.statusLabel, lapsed.tone], ['Expired', 'error'])
  })

  it('a reissued certificate is shown as replaced, whichever of the two signals the server sends', () => {
    for (const over of [{ status: 'superseded' }, { status: 'active', superseded_by: 9 }] as Partial<LearningCertificate>[]) {
      const r = courseCertificateRow(cert(over))
      assert.deepEqual([r.statusLabel, r.tone], ['Replaced by a newer certificate', 'inactive'])
    }
  })

  it('an unknown status is shown as it is, as a problem, never as "Valid"', () => {
    const r = courseCertificateRow(cert({ status: 'revoked' }))
    assert.deepEqual([r.statusLabel, r.tone], ['Revoked', 'error'])
  })

  it('a missing issue date and a missing verification code are said or left out, not faked', () => {
    const r = courseCertificateRow(cert({ issued_at: null, verification_code: null }))
    assert.equal(r.issuedText, 'Issue date not recorded')
    assert.equal(r.verificationCode, null)
  })
})
