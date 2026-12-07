import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EMPTY_FORM,
  NO_REASON_SENTENCE,
  canChange,
  formFrom,
  formProblem,
  lockReason,
  payloadFrom,
  standingOf,
  waitingCount,
} from './my-credentials'
import type { MyCertificationItem } from '../../services/competency/my-certifications'

/**
 * The words and the rules of "Add a credential" on My Certifications (PL4a, 7 Dec 2026), without a screen.
 *
 * The shapes follow what the server sends: a person's own submission that waits (`can_edit` true), a verified one, a rejected one with HR's reason, a rejected one with none (22 rows on
 * dev were rejected before reasons were kept), an entry HR recorded for the person, and a row from a server older than this step (none of the new keys).
 */

const item = (over: Partial<MyCertificationItem> = {}): MyCertificationItem => ({
  id: 1, name: 'PMP - Project Management Professional', issuing_body: 'PMI', certification_type: 'Industry Certification', credential_id: 'PMP-7845123', competency_id: 501,
  status: 'valid', status_label: 'Active', compliance: 'Compliant', compliance_key: 'compliant', compliance_reason: 'Credential is valid', verification_status: 'pending',
  issued_date: '2026-01-15', expiry_date: '2028-01-15', issued_date_label: '15 Jan 2026', expiry_date_label: '15 Jan 2028', days_to_expiry: 400, notes: null, documents: [],
  can_edit: true, submitted_by_me: true, rejection_reason: null, verified_on: null, ...over,
})

describe('the form', () => {
  it('an empty form needs a name, and says so in the register\'s own words', () => {
    assert.equal(formProblem({ ...EMPTY_FORM }), 'Credential name is required.')
    assert.equal(formProblem({ ...EMPTY_FORM, name: '   ' }), 'Credential name is required.')
    assert.equal(formProblem({ ...EMPTY_FORM, name: 'PMP' }), null)
  })

  it('valid until earlier than valid from is refused before anything is sent; an empty valid until is fine', () => {
    assert.equal(formProblem({ ...EMPTY_FORM, name: 'PMP', issuedDate: '2026-06-01', expiryDate: '2026-05-01' }), 'Valid until cannot be earlier than valid from.')
    assert.equal(formProblem({ ...EMPTY_FORM, name: 'PMP', issuedDate: '2026-06-01', expiryDate: '' }), null, 'never expires')
    assert.equal(formProblem({ ...EMPTY_FORM, name: 'PMP', issuedDate: '2026-06-01', expiryDate: '2026-06-01' }), null, 'the same day is allowed')
  })

  it('an existing credential fills the form, and null becomes an empty field', () => {
    const form = formFrom(item({ expiry_date: null, notes: null, competency_id: null }))
    assert.equal(form.name, 'PMP - Project Management Professional')
    assert.equal(form.issuingBody, 'PMI')
    assert.equal(form.expiryDate, '')
    assert.equal(form.competencyId, '')
    assert.equal(formFrom(null).name, '')
  })
})

describe('what is sent', () => {
  it('a NEW credential sends only the fields that have a value - an empty valid-until is simply not sent', () => {
    const payload = payloadFrom({ ...EMPTY_FORM, name: ' PMP ', issuingBody: 'PMI', issuedDate: '2026-01-15', competencyId: '501' })
    assert.deepEqual(payload, { name: 'PMP', issuing_body: 'PMI', issued_date: '2026-01-15', competency_id: 501 })
    assert.equal('expiry_date' in payload, false)
    assert.equal('user_id' in payload, false, 'the holder is never named: the server takes it from the login')
  })

  it('an EDIT sends only what changed, and a field the person emptied goes as an explicit null so the server clears it', () => {
    const initial = formFrom(item())
    const payload = payloadFrom({ ...initial, credentialId: 'PMP-9999', expiryDate: '', competencyId: '' }, initial)
    assert.deepEqual(payload, { credential_id: 'PMP-9999', expiry_date: null, competency_id: null })
  })

  it('an edit that changed nothing sends nothing', () => {
    const initial = formFrom(item())
    assert.deepEqual(payloadFrom({ ...initial, name: initial.name + '  ' }, initial), {}, 'trailing spaces are not a change')
  })
})

describe('where a credential stands with HR', () => {
  it('own submission, waiting: says HR will check it and that the person can still change it', () => {
    const s = standingOf(item())
    assert.equal(s.key, 'waiting')
    assert.equal(s.label, 'Waiting for HR to verify')
    assert.equal(s.tone, 'pending')
    assert.match(s.sentence, /You submitted this\. HR will check it\./)
    assert.match(s.sentence, /change or withdraw/)
  })

  it('an entry HR recorded and has not verified is waiting too, without the "you submitted" sentence', () => {
    const s = standingOf(item({ submitted_by_me: false, can_edit: false }))
    assert.equal(s.key, 'waiting')
    assert.match(s.sentence, /HR recorded this credential/)
    assert.doesNotMatch(s.sentence, /You submitted/)
  })

  it('verified: names the day HR verified it', () => {
    const s = standingOf(item({ verification_status: 'verified', can_edit: false, verified_on: '2026-12-07 10:15:00' }))
    assert.deepEqual([s.key, s.label, s.tone], ['verified', 'Verified', 'success'])
    assert.equal(s.sentence, 'Verified by HR on 7 Dec 2026.')
    assert.equal(standingOf(item({ verification_status: 'verified', verified_on: null })).sentence, 'Verified by HR.')
  })

  it('rejected: shows HR\'s reason, and when HR left none says so instead of inventing one', () => {
    const withReason = standingOf(item({ verification_status: 'rejected', can_edit: false, rejection_reason: 'The certificate belongs to a different person.' }))
    assert.deepEqual([withReason.key, withReason.label, withReason.tone], ['rejected', 'Rejected', 'error'])
    assert.equal(withReason.sentence, 'Rejected: The certificate belongs to a different person.')

    assert.equal(standingOf(item({ verification_status: 'rejected', rejection_reason: null })).sentence, NO_REASON_SENTENCE)
    assert.equal(standingOf(item({ verification_status: 'rejected', rejection_reason: '   ' })).sentence, NO_REASON_SENTENCE)
  })

  it('a missing verification state reads as waiting - the register\'s own word for it', () => {
    assert.equal(standingOf(item({ verification_status: null })).key, 'waiting')
  })
})

describe('what the person may still do', () => {
  it('edit, attach and withdraw only when the server says can_edit; an older server says nothing and nothing is offered', () => {
    assert.equal(canChange(item()), true)
    assert.equal(canChange(item({ can_edit: false })), false)
    const older: Partial<MyCertificationItem> = { ...item() }
    delete older.can_edit
    assert.equal(canChange(older as MyCertificationItem), false)
  })

  it('a locked credential says why in one sentence; a changeable one and an older server say nothing', () => {
    assert.equal(lockReason(item()), null)
    assert.match(lockReason(item({ can_edit: false, verification_status: 'verified' })) ?? '', /verified this credential, so it can no longer be changed/)
    assert.match(lockReason(item({ can_edit: false, verification_status: 'rejected' })) ?? '', /Add it again with the right details/)
    assert.match(lockReason(item({ can_edit: false, submitted_by_me: false })) ?? '', /Only HR can change a credential HR recorded for you/)
    const older: Partial<MyCertificationItem> = { ...item() }
    delete older.can_edit
    assert.equal(lockReason(older as MyCertificationItem), null)
  })

  it('counts the credentials still waiting for HR', () => {
    assert.equal(waitingCount([item(), item({ verification_status: 'verified' }), item({ verification_status: 'rejected' }), item({ verification_status: null })]), 2)
    assert.equal(waitingCount([]), 0)
  })
})
