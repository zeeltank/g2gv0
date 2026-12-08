import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { AWAITING_BADGE_TEXT, awaitingSentence, canOfferCertificate, isAwaitingAssessment } from './awaiting-assessment'

/**
 * "AWAITING ASSESSMENT" - WHAT A LEARNER SEES AFTER FINISHING A COURSE THAT HAS NO VALID ASSESSMENT YET (Track EV-B, 7 Dec 2026).
 *
 * Progress is kept, nothing is issued, so the header shows a badge, a banner takes the place of "Course complete", and the Claim button is not offered (the server would answer 422).
 * Which KIND of check this is: pure-rule tests plus rendered tests of the real components in a fake DOM; the whole workspace is not rendered here (it needs the learning hook and a
 * session), so the lead's browser check covers the page; this covers the rule where the button is drawn.
 */

afterEach(disposeAll)

describe('the rule', () => {
  it('reads the flag only when the server says true, so an older server changes nothing', () => {
    assert.equal(isAwaitingAssessment({ awaiting_assessment: true }), true)
    for (const none of [{ awaiting_assessment: false }, {}, null, undefined, { awaiting_assessment: null }]) assert.equal(isAwaitingAssessment(none), false)
  })

  it('uses the server\'s sentence when it sent one, and a plain one when it did not', () => {
    assert.equal(awaitingSentence({ certificate_blocked_reason: 'You have finished the lessons on 3 Dec. The assessment for this course is not ready yet; we will tell you when it is. Your progress is saved.' }), 'You have finished the lessons on 3 Dec. The assessment for this course is not ready yet; we will tell you when it is. Your progress is saved.')
    assert.match(awaitingSentence({}), /not ready yet/)
    assert.match(awaitingSentence({ certificate_blocked_reason: '   ' }), /Your progress is saved/)
  })

  it('offers a certificate once the lessons are done or the server says so - and never while the learner is awaiting an assessment', () => {
    const base = { hasCertificate: false, courseComplete: false, certificateAvailable: false, awaiting: false }
    assert.equal(canOfferCertificate(base), false, 'nothing done')
    assert.equal(canOfferCertificate({ ...base, courseComplete: true }), true, 'the old behaviour for a course with an assessment')
    assert.equal(canOfferCertificate({ ...base, certificateAvailable: true }), true)
    assert.equal(canOfferCertificate({ ...base, courseComplete: true, awaiting: true }), false, 'awaiting: no Claim')
    assert.equal(canOfferCertificate({ ...base, certificateAvailable: true, awaiting: true }), false)
    assert.equal(canOfferCertificate({ ...base, hasCertificate: true, awaiting: true }), true, 'a certificate already held is always downloadable')
  })
})

describe('the header button', () => {
  async function action(props: Record<string, unknown>) {
    const k = await kit()
    const { CertificateAction } = await import('../../components/domain/lms/delivery/awaiting-assessment')
    const clicks: string[] = []
    await k.render(k.h(CertificateAction, { hasCertificate: false, courseComplete: true, certificateAvailable: false, awaiting: false, busy: false, onClick: () => clicks.push('x'), ...props }))
    return { k, clicks, button: () => k.all('button')[0] as HTMLButtonElement | undefined }
  }

  it('shows Claim certificate when the lessons are done and an assessment is not what is missing', async () => {
    const { k, clicks, button } = await action({})
    assert.equal(button()?.textContent?.trim(), 'Claim certificate')
    await k.click(button()!)
    assert.deepEqual(clicks, ['x'])
  })

  it('shows NO button while the learner is awaiting an assessment', async () => {
    const { button } = await action({ awaiting: true })
    assert.ok(!button(), 'no Claim while awaiting')
  })

  it('shows Download certificate for a certificate already held, even if the course is flagged awaiting', async () => {
    const { button } = await action({ hasCertificate: true, awaiting: true })
    assert.equal(button()?.textContent?.trim(), 'Download certificate')
  })

  it('disables itself while it works', async () => {
    const { button } = await action({ busy: true })
    assert.ok(button()!.disabled)
  })
})

describe('the badge and the banner', () => {
  it('say Awaiting assessment and carry the server\'s sentence, in a status region', async () => {
    const k = await kit()
    const { AwaitingAssessmentBadge, AwaitingAssessmentBanner } = await import('../../components/domain/lms/delivery/awaiting-assessment')
    await k.render(k.h('div', null, k.h(AwaitingAssessmentBadge, null), k.h(AwaitingAssessmentBanner, { detail: { certificate_blocked_reason: 'You have finished the lessons on 3 Dec. Your progress is saved.' } })))
    const text = (k.bodyText() || '').replace(/\s+/g, ' ')
    assert.equal((text.match(new RegExp(AWAITING_BADGE_TEXT, 'g')) ?? []).length, 2, 'the badge and the banner heading')
    assert.ok(text.includes('You have finished the lessons on 3 Dec. Your progress is saved.'))
    assert.ok(k.one('[role="status"]'), 'announced politely to assistive technology')
    assert.ok(!/undefined|null/.test(text))
  })
})
