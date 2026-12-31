import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BOOKING_HOME, isBookingPath } from './booking-paths'
import { isGuestInterviewPath } from './interview-guest-paths'

/**
 * The public "Book a call" page is a bare page: components/portal/portal-boundary.tsx asks this one question to decide that no employee provider, AI assistant or analytics is mounted for it.
 */
describe('isBookingPath', () => {
  it('is true for the booking page and for anything under it', () => {
    assert.equal(BOOKING_HOME, '/book')
    assert.equal(isBookingPath('/book'), true)
    assert.equal(isBookingPath('/book/'), true)
    assert.equal(isBookingPath('/book/abc.def-ghi'), true)
    assert.equal(isBookingPath('/book/abc/anything/else'), true)
  })

  it('is false for every other address, including ones that only start with the same letters', () => {
    for (const path of ['/', '', '/books', '/booking', '/booking/abc', '/bookmarks', '/dashboard', '/signals', '/interview', '/portal', '/login', '/module/crm/book']) {
      assert.equal(isBookingPath(path), false, path)
    }
  })

  it('does not take over the interview guest page, and the interview guest page does not take over this one', () => {
    assert.equal(isGuestInterviewPath('/book/abc'), false)
    assert.equal(isBookingPath('/interview'), false)
  })
})
