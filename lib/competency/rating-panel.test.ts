import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ratingPanelFor } from './rating-panel'

/**
 * QF7 - which rating panel the Employee Profiles tab draws, for each kind of viewer (owner point 20 / DEC8).
 * The people are the real test accounts: 63 an Employee, 42 an Employee-profile project manager, 28 an Admin.
 */
describe('ratingPanelFor', () => {
  it('an employee on their own profile gets the self-rating panel, not a permission error', () => {
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: '63', canRateOthers: false }), 'self')
  })

  it('a project manager on their own profile gets the self-rating panel', () => {
    assert.equal(ratingPanelFor({ viewerId: '42', subjectId: '42', canRateOthers: false }), 'self')
  })

  it('HR / admin on their OWN profile also get the self-rating panel (they do not rate themselves through the HR path)', () => {
    assert.equal(ratingPanelFor({ viewerId: '28', subjectId: '28', canRateOthers: true }), 'self')
  })

  it('HR / admin looking at someone else get the HR rating panel', () => {
    assert.equal(ratingPanelFor({ viewerId: '28', subjectId: '63', canRateOthers: true }), 'others')
  })

  it('an employee who ends up on someone else\'s record gets a plain sentence, not the HR panel', () => {
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: '42', canRateOthers: false }), 'none')
  })

  it('numbers and strings are the same person (ids arrive both ways)', () => {
    assert.equal(ratingPanelFor({ viewerId: 63, subjectId: '63', canRateOthers: false }), 'self')
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: 63, canRateOthers: false }), 'self')
  })

  it('nobody selected means nothing to draw', () => {
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: '', canRateOthers: true }), 'none')
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: null, canRateOthers: true }), 'none')
    assert.equal(ratingPanelFor({ viewerId: '63', subjectId: undefined, canRateOthers: true }), 'none')
  })

  it('an unknown viewer never matches an empty subject and is never treated as the owner of a record', () => {
    assert.equal(ratingPanelFor({ viewerId: undefined, subjectId: '63', canRateOthers: false }), 'none')
    assert.equal(ratingPanelFor({ viewerId: undefined, subjectId: '63', canRateOthers: true }), 'others')
  })
})
