import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  confirmSentence,
  disabledReason,
  initialSelection,
  isAdoptionUnavailable,
  offersAdoption,
  orderRoles,
  peopleSentence,
  readyRows,
  resultSentence,
  selectionToSend,
  type AdoptionPreview,
  type AdoptionProposal,
} from './framework-adoption'

/**
 * The pure parts of "a role adopts a framework" (FO9): who is offered the action, when the back end is taken to have no such routes, which rows can be sent, and the sentences.
 */

const row = (id: number, status: AdoptionProposal['status'], level: number | null, reason: string | null = null): AdoptionProposal => ({
  competency_id: id, name: `Competency ${id}`, proposed_level: level, status, reason,
})

const preview = (proposals: AdoptionProposal[]): AdoptionPreview => ({
  framework: { id: 1, name: 'Analytics model', status: 'active', jobrole_id: 10 },
  role: { id: 10, name: 'Analyst' },
  people_in_role: 3,
  adoptable: true,
  message: null,
  members: proposals.length,
  proposals,
  already_required: [],
  archived_skipped: 0,
  counts: { ready: proposals.filter((p) => p.status === 'ready').length, no_default: 0, blocked: 0, already_required: 0 },
})

describe('adoption - is the action offered', () => {
  it('only HR and administrators, and never once the back end has said it has no such routes', () => {
    assert.equal(offersAdoption(true, null), true, 'not known yet: offered')
    assert.equal(offersAdoption(true, true), true)
    assert.equal(offersAdoption(true, false), false, 'an older back end: simply absent')
    assert.equal(offersAdoption(false, null), false, 'an employee never sees it')
    assert.equal(offersAdoption(false, true), false)
  })

  it('a 404 that is not the server\'s own "not found" sentence means the routes are missing; nothing else does', () => {
    const err = (status: number, message: string) => Object.assign(new Error(message), { status })
    assert.equal(isAdoptionUnavailable(err(404, 'The route api/competency/frameworks/1/adopt-preview could not be found.')), true)
    assert.equal(isAdoptionUnavailable(err(404, 'API Error: 404 Not Found')), true)
    assert.equal(isAdoptionUnavailable(err(404, 'Framework not found')), false, 'a real answer from a back end that has the routes')
    assert.equal(isAdoptionUnavailable(err(404, 'Job role not found.')), false)
    assert.equal(isAdoptionUnavailable(err(403, 'Your role does not have add rights on Competency Framework.')), false)
    assert.equal(isAdoptionUnavailable(err(422, 'Choose the job role that should adopt this framework.')), false)
    assert.equal(isAdoptionUnavailable(new Error('Failed to fetch')), false)
    assert.equal(isAdoptionUnavailable(null), false)
  })
})

describe('adoption - which rows can be sent', () => {
  const p = preview([row(1, 'ready', 3), row(2, 'ready', 4), row(3, 'no_default', null, 'x'), row(4, 'blocked', 2, 'Not approved: waiting for approval.')])

  it('only rows with a default level that nothing blocks can be ticked, and they start ticked', () => {
    assert.deepEqual(readyRows(p).map((r) => r.competency_id), [1, 2])
    assert.deepEqual(initialSelection(p), [1, 2])
    assert.deepEqual(initialSelection(null), [])
  })

  it('what is sent is the ticked ready rows in table order, whatever else was ticked', () => {
    assert.deepEqual(selectionToSend(p, new Set([2, 1])), [1, 2])
    assert.deepEqual(selectionToSend(p, new Set([2])), [2])
    assert.deepEqual(selectionToSend(p, new Set([3, 4, 99])), [], 'a row with no level, a blocked row and an unknown id are never sent')
    assert.deepEqual(selectionToSend(null, new Set([1])), [])
  })

  it('a row that cannot be added says why in one line', () => {
    assert.equal(disabledReason(row(1, 'ready', 3)), null)
    assert.match(disabledReason(row(3, 'no_default', null)) ?? '', /No default level: choose one in Role requirements\./)
    assert.equal(disabledReason(row(4, 'blocked', 2, 'Not approved: waiting for approval.')), 'Not approved: waiting for approval.')
  })
})

describe('adoption - the sentences', () => {
  it('the confirm step names how many, to whom, and whom it reaches', () => {
    assert.equal(
      confirmSentence(3, 'Analyst', 12),
      'Add 3 requirements to Analyst at the levels shown. 12 people hold this role and will be measured against them from now on. Requirements the role already has are not changed.',
    )
    assert.equal(
      confirmSentence(1, 'Analyst', 1),
      'Add 1 requirement to Analyst at the levels shown. 1 person holds this role and will be measured against it from now on. Requirements the role already has are not changed.',
    )
    assert.match(confirmSentence(2, 'Analyst', 0), /Nobody holds this role yet\./)
  })

  it('the people line, the result line and the role order', () => {
    assert.equal(peopleSentence(3, 'Analyst'), '3 people hold Analyst. Their gap will include what you add.')
    assert.equal(peopleSentence(0, 'Analyst'), 'Nobody holds Analyst yet, so no gap changes today.')
    const base = { framework: { id: 1, name: 'Analytics model' }, role: { id: 10, name: 'Analyst' }, already_there: [], people_in_role: 3 }
    assert.equal(resultSentence({ ...base, added: [{ id: 1, competency_id: 1, name: 'A', level: 3 }, { id: 2, competency_id: 2, name: 'B', level: 4 }] }), 'Added 2 requirements to Analyst from "Analytics model".')
    assert.equal(resultSentence({ ...base, added: [] }), 'Nothing was added: Analyst already requires these competencies.')
    assert.deepEqual(orderRoles([{ id: 1 }, { id: 2 }, { id: 3 }], 3).map((r) => r.id), [3, 1, 2], 'the framework\'s own role first')
    assert.deepEqual(orderRoles([{ id: 1 }, { id: 2 }], null).map((r) => r.id), [1, 2])
  })
})
