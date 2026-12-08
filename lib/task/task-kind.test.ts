import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isOngoing, onlyOngoing, ongoingLast, sourceKind, taskKind, withoutOngoing } from './task-kind'

/**
 * Is a task an ongoing responsibility (Track F2, 8 Dec 2026, CONTRACT C9/C10.1)?
 *
 * The ONLY signal is `source.kind === 'ongoing'`. A task with no due date is not ongoing (legacy rows with no date exist and are somebody's forgotten date), and a task from a CRM
 * record is an ordinary action unless the server says otherwise. The same word has to mean the same thing on every screen, so every screen asks this one function.
 */

const ongoing = { id: 'o1', source: { type: 'organization', id: 7, label: 'Organization responsibility', url: '/module/crm/organizations/7', kind: 'ongoing' } }
const action = { id: 'a1', source: { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' } }
const plain = { id: 'p1', source: null }

describe('isOngoing', () => {
  it('is true only for a source whose kind is ongoing', () => {
    assert.equal(isOngoing(ongoing), true)
  })

  it('is false for an action source, no source, and a missing source key', () => {
    assert.equal(isOngoing(action), false)
    assert.equal(isOngoing(plain), false)
    assert.equal(isOngoing({ id: 'x' }), false)
    assert.equal(isOngoing(null), false)
    assert.equal(isOngoing(undefined), false)
  })

  it('does not treat a missing date as ongoing: that is how a forgotten date looks', () => {
    assert.equal(isOngoing({ id: 'd', due_date: null, planned_start_date: null, source: null }), false)
    assert.equal(isOngoing({ id: 'd', due_date: null, source: { type: 'lead', id: 1, label: 'Lead', url: null } }), false)
  })

  it('does not guess from the label, the type or the casing of the kind', () => {
    assert.equal(isOngoing({ source: { type: 'organization', id: 1, label: 'Ongoing', url: null } }), false)
    assert.equal(isOngoing({ source: { type: 'ongoing', id: 1, label: 'x', url: null } }), false)
    assert.equal(isOngoing({ source: { type: 'organization', id: 1, label: 'x', url: null, kind: 'Ongoing' } }), false)
    assert.equal(isOngoing({ source: { type: 'organization', id: 1, label: 'x', url: null, kind: true } }), false)
  })

  it('survives a source that is not an object', () => {
    assert.equal(isOngoing({ source: 'ongoing' }), false)
    assert.equal(isOngoing({ source: ['ongoing'] }), false)
    assert.equal(isOngoing({ source: 7 }), false)
  })
})

describe('sourceKind and taskKind', () => {
  it('reads the kind the server sent, and nothing for a source without one', () => {
    assert.equal(sourceKind(ongoing.source), 'ongoing')
    assert.equal(sourceKind(action.source), 'action')
    assert.equal(sourceKind({ type: 'lead', id: 1 }), null)
    assert.equal(sourceKind(null), null)
    assert.equal(sourceKind('ongoing'), null)
  })

  it('calls every task that is not ongoing an action (contract C9: a task with no link is an action)', () => {
    assert.equal(taskKind(ongoing), 'ongoing')
    assert.equal(taskKind(action), 'action')
    assert.equal(taskKind(plain), 'action')
    assert.equal(taskKind(null), 'action')
  })
})

describe('splitting a list', () => {
  const rows = [plain, ongoing, action, { id: 'o2', source: { type: 'organization', id: 8, label: 'x', url: null, kind: 'ongoing' } }]

  it('withoutOngoing and onlyOngoing keep the order and partition the list', () => {
    assert.deepEqual(withoutOngoing(rows).map((r) => r.id), ['p1', 'a1'])
    assert.deepEqual(onlyOngoing(rows).map((r) => r.id), ['o1', 'o2'])
  })

  it('ongoingLast moves responsibilities after the dated work and changes nothing else', () => {
    assert.deepEqual(ongoingLast(rows).map((r) => r.id), ['p1', 'a1', 'o1', 'o2'])
  })

  it('ongoingLast hands back a new array and leaves the input alone', () => {
    const input = [...rows]
    const out = ongoingLast(input)
    assert.notEqual(out, input)
    assert.deepEqual(input.map((r) => r.id), rows.map((r) => r.id))
  })

  it('an empty list stays empty', () => {
    assert.deepEqual(ongoingLast([]), [])
    assert.deepEqual(onlyOngoing([]), [])
    assert.deepEqual(withoutOngoing([]), [])
  })
})
