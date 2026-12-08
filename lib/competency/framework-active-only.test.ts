import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { adoptionOfferFor } from './framework-active-only'

/**
 * "USE FOR A ROLE" IS OFFERED FOR AN ACTIVE FRAMEWORK ONLY (P1, 7 Dec 2026; owner decision 4). Pure: the Framework Structure tab asks this for the selected framework's status.
 * The words match the back end's sentences (FrameworkController::notActiveSentence), which the dialog shows when the server refuses.
 */
describe('adoptionOfferFor', () => {
  it('offers the action for an active framework and gives no reason', () => {
    assert.deepEqual(adoptionOfferFor('active'), { offered: true, reason: null })
    assert.deepEqual(adoptionOfferFor(' Active '), { offered: true, reason: null }, 'case and spaces do not matter')
  })

  it('does not offer it for a draft, and says what to do', () => {
    const offer = adoptionOfferFor('draft')
    assert.equal(offer.offered, false)
    assert.match(offer.reason ?? '', /still a draft/)
    assert.match(offer.reason ?? '', /active first/)
  })

  it('does not offer it for an archived framework, nor for one with no status', () => {
    assert.equal(adoptionOfferFor('archived').offered, false)
    assert.match(adoptionOfferFor('archived').reason ?? '', /archived/)
    for (const none of [null, undefined, '', 'pending']) {
      const offer = adoptionOfferFor(none)
      assert.equal(offer.offered, false, String(none))
      assert.match(offer.reason ?? '', /no status set/, String(none))
    }
  })
})
