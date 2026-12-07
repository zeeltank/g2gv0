import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deleteImpactView, isDeleteBlocked, type DeleteImpact } from './library-delete-impact'

/**
 * QF27 - what the library delete dialog says, from the shapes the server really returns (dev, tenant 6, 5 Dec): a knowledge row used by one competency, one used by two,
 * a free row, and a skill that other records point at but no competency is built from.
 */
const usedByOne: DeleteImpact = {
  total: 1, breakdown: [{ label: 'competency items', count: 1 }],
  blocking: { count: 1, competencies: [{ id: 443, name: 'Secure Software Engineering' }] },
}
const usedByTwo: DeleteImpact = {
  total: 2, breakdown: [{ label: 'competency items', count: 2 }],
  blocking: { count: 2, competencies: [{ id: 1, name: 'Customer support management' }, { id: 2, name: 'Software Configuration Management' }] },
}

describe('deleteImpactView', () => {
  it('a row a competency is built from is blocked, names the competency and says what to do', () => {
    const v = deleteImpactView('idle', usedByOne)
    assert.deepEqual(v, {
      kind: 'blocked',
      headline: 'Used by 1 competency (Secure Software Engineering)',
      detail: 'It cannot be deleted while that competency uses it. Remove it from that competency first.',
    })
  })

  it('two competencies: both are named, the wording is plural', () => {
    const v = deleteImpactView('idle', usedByTwo)
    assert.equal(v.kind, 'blocked')
    if (v.kind !== 'blocked') return
    assert.equal(v.headline, 'Used by 2 competencies (Customer support management, Software Configuration Management)')
    assert.equal(v.detail, 'It cannot be deleted while they use it. Remove it from them first.')
  })

  it('more competencies than names sent: the rest are counted', () => {
    const v = deleteImpactView('idle', {
      total: 7, breakdown: [],
      blocking: { count: 7, competencies: ['A', 'B', 'C', 'D', 'E'].map((name, i) => ({ id: i, name })) },
    })
    assert.equal(v.kind === 'blocked' && v.headline, 'Used by 7 competencies (A, B, C, D, E and 2 more)')
  })

  it('records that merely point at the row do not block: they are counted, as before', () => {
    const v = deleteImpactView('idle', { total: 3, breakdown: [{ label: 'job role mappings', count: 2 }, { label: 'competency items', count: 0 }, { label: 'other', count: 1 }], blocking: null })
    assert.deepEqual(v, { kind: 'used', headline: '3 records depend on it', breakdown: '2 job role mappings, 1 other' })
    assert.equal(deleteImpactView('idle', { total: 1, breakdown: [{ label: 'job role mappings', count: 1 }] }).kind, 'used')
  })

  it('nothing depends on it', () => {
    assert.deepEqual(deleteImpactView('idle', { total: 0, breakdown: [], blocking: null }), { kind: 'free' })
  })

  it('a count that failed to load is an error, never "nothing depends on it"', () => {
    assert.deepEqual(deleteImpactView('error', null), { kind: 'error' })
    assert.deepEqual(deleteImpactView('idle', null), { kind: 'error' })
    assert.deepEqual(deleteImpactView('loading', null), { kind: 'loading' })
  })
})

describe('isDeleteBlocked', () => {
  it('is on only when a competency is built from the row', () => {
    assert.equal(isDeleteBlocked('idle', usedByOne), true)
    assert.equal(isDeleteBlocked('idle', { total: 3, breakdown: [{ label: 'x', count: 3 }], blocking: null }), false)
    assert.equal(isDeleteBlocked('idle', { total: 0, breakdown: [] }), false)
  })

  it('a failed or pending check does not switch the button off (the server still refuses)', () => {
    assert.equal(isDeleteBlocked('error', null), false)
    assert.equal(isDeleteBlocked('loading', null), false)
  })
})
