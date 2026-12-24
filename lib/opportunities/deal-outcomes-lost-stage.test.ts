import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CLOSED_LOST,
  CLOSED_WON,
  entersClosedLost,
  isClosedLost,
  lossReasonPayload,
  lostStageOf,
  stageChangePayload,
  withPipelineReasons,
  wonStageOf,
} from './model'
import { pipelineAnswer } from './fixtures'
import { openDealLines } from '../org-accounts/old-sections'
import type { CrmOpportunityPipelineResponse } from '@/types/crm'
import type { OrgDealLine } from '@/services/org-accounts/types'

/**
 * The opportunity screens and the stage an organisation chose for "lost" (Master Setup > Won and lost stages): the pipeline answer says it (`lost`, and `won`) only once the organisation has
 * chosen words that are not `Closed Lost` / `Closed Won`; the model reads it, and every helper keeps its old behaviour when the stage is not given. Pure, without a browser. The board and the form
 * that use these helpers are in deal-outcomes-lost-stage-board.test.tsx.
 */

const data = (over: Record<string, unknown> = {}) => ({ ...pipelineAnswer().data, ...over }) as unknown as CrmOpportunityPipelineResponse['data']

describe('the pipeline answer and the stages an organisation chose', () => {
  it('keeps `won` and `lost` when the server says them, as words', () => {
    const read = withPipelineReasons(data({ won: 'Deal Won', lost: 'Dropped' }))

    assert.equal(read.won, 'Deal Won')
    assert.equal(read.lost, 'Dropped')
    assert.equal(read.lossReasons?.length, 7, 'the reasons are read as they always were')
  })

  it('leaves the keys out when the server did not say them, so the answer of an organisation that chose nothing is what it always was', () => {
    const read = withPipelineReasons(data())

    assert.equal('won' in read, false)
    assert.equal('lost' in read, false)
    assert.deepEqual(Object.keys(read).sort(), ['lossReasons', 'stages'])
  })

  it('leaves out a stage that is not words', () => {
    for (const bad of [7, null, '', '   ', ['Dropped'], { stage: 'Dropped' }]) {
      const read = withPipelineReasons(data({ won: bad, lost: bad }))

      assert.equal('won' in read, false, JSON.stringify(bad))
      assert.equal('lost' in read, false, JSON.stringify(bad))
    }
  })

  it('reads the stages of an older server\'s answer that has no reasons either', () => {
    const read = withPipelineReasons({ stages: [], lost: 'Dropped' } as unknown as CrmOpportunityPipelineResponse['data'])

    assert.equal(read.lost, 'Dropped')
    assert.equal('lossReasons' in read, false)
  })

  it('says the organisation\'s stage, and today\'s word when the answer says none', () => {
    assert.equal(lostStageOf({ lost: 'Dropped' }), 'Dropped')
    assert.equal(wonStageOf({ won: 'Deal Won' }), 'Deal Won')
    assert.equal(lostStageOf({}), CLOSED_LOST)
    assert.equal(wonStageOf({}), CLOSED_WON)
    assert.equal(lostStageOf(null), 'Closed Lost')
    assert.equal(lostStageOf({ lost: '  ' }), 'Closed Lost')
    assert.equal(wonStageOf(undefined), 'Closed Won')
  })
})

describe('is a stage the lost one', () => {
  it('is Closed Lost, without regard to case and spaces, when no stage is given: as it always was', () => {
    assert.equal(isClosedLost('Closed Lost'), true)
    assert.equal(isClosedLost(' closed LOST '), true)
    assert.equal(isClosedLost('Dropped'), false)
    assert.equal(isClosedLost(null), false)
    assert.equal(isClosedLost(undefined), false)
  })

  it('is the organisation\'s stage when one is given, and the old word means nothing then', () => {
    assert.equal(isClosedLost('Dropped', 'Dropped'), true)
    assert.equal(isClosedLost(' dropped ', 'Dropped'), true, 'the server compares without regard to case too')
    assert.equal(isClosedLost('Closed Lost', 'Dropped'), false)
    assert.equal(isClosedLost('Dropped'), false, 'and without the stage it is not')
  })

  it('asks for a reason on the move INTO the lost stage only', () => {
    assert.equal(entersClosedLost('Negotiation/Review', 'Closed Lost'), true)
    assert.equal(entersClosedLost('Closed Lost', 'Closed Lost'), false)
    assert.equal(entersClosedLost('Negotiation/Review', 'Dropped'), false, 'nothing chosen: Dropped is just a stage')

    assert.equal(entersClosedLost('Negotiation/Review', 'Dropped', 'Dropped'), true)
    assert.equal(entersClosedLost('Dropped', 'Dropped', 'Dropped'), false, 'editing a deal that is already lost does not ask again')
    assert.equal(entersClosedLost('Negotiation/Review', 'Closed Lost', 'Dropped'), false, 'the old word is just a stage')
    assert.equal(entersClosedLost(null, 'Dropped', 'Dropped'), true)
  })
})

describe('what a create, an edit and a board move send', () => {
  it('sends the reason code for a deal that ends in the organisation\'s lost stage and for no other', () => {
    assert.deepEqual(lossReasonPayload('Dropped', 'price', null, false, 'Dropped'), { lossReasonCode: 'price' })
    assert.deepEqual(lossReasonPayload('Closed Lost', 'price', null, false, 'Dropped'), {}, 'the old word is just a stage')
    assert.deepEqual(lossReasonPayload('Closed Lost', 'price', null, false), { lossReasonCode: 'price' }, 'as it always was')
    assert.deepEqual(lossReasonPayload('Dropped', 'price', null, false), {}, 'with no stage given it is not the lost one')
  })

  it('leaves an unchanged reason out of an edit and clears a cleared one, for the organisation\'s stage', () => {
    assert.deepEqual(lossReasonPayload('Dropped', 'price', 'price', true, 'Dropped'), {})
    assert.deepEqual(lossReasonPayload('Dropped', '', 'price', true, 'Dropped'), { lossReasonCode: null })
    assert.deepEqual(lossReasonPayload('Dropped', '', null, true, 'Dropped'), {})
  })

  it('puts the reason and the words in the body of a move into the organisation\'s lost stage only', () => {
    assert.deepEqual(stageChangePayload('Dropped', { code: 'price', note: ' too dear ' }, 'Dropped'), { salesStage: 'Dropped', lossReasonCode: 'price', closeReason: 'too dear' })
    assert.deepEqual(stageChangePayload('Closed Lost', { code: 'price', note: '' }, 'Dropped'), { salesStage: 'Closed Lost' })
    assert.deepEqual(stageChangePayload('Dropped', { code: 'price', note: '' }), { salesStage: 'Dropped' })
    assert.deepEqual(stageChangePayload('Closed Lost', { code: 'price', note: '' }), { salesStage: 'Closed Lost', lossReasonCode: 'price' }, 'as it always was')
    assert.deepEqual(stageChangePayload('Dropped', undefined, 'Dropped'), { salesStage: 'Dropped' }, 'no answer, no reason')
  })
})

describe('the open deals of the Organisation 360', () => {
  const line = (id: number, stage: string | null, over: Partial<OrgDealLine> = {}): OrgDealLine => ({ source: 'crm', id, name: `Deal ${id}`, stage, amount: null, currency: null, closing_date: null, ...over })
  const names = (lines: readonly OrgDealLine[]) => openDealLines(lines).map((deal) => deal.name)

  it('judges a line that says nothing by Closed Won and Closed Lost, exactly as before', () => {
    assert.deepEqual(names([line(1, 'Prospecting'), line(2, 'Closed Won'), line(3, 'Closed Lost'), line(4, null), line(5, 'Dropped')]), ['Deal 1', 'Deal 4', 'Deal 5'])
  })

  it('takes the server\'s word for a line that says whether it is closed, whatever the stage is called', () => {
    assert.deepEqual(names([line(1, 'Dropped', { closed: true }), line(2, 'Closed Won', { closed: false }), line(3, 'Deal Won', { closed: true }), line(4, 'Prospecting', { closed: false })]), ['Deal 2', 'Deal 4'])
  })

  it('keeps every GTM deal, whatever it says', () => {
    assert.deepEqual(names([line(1, 'won', { source: 'gtm' }), line(2, 'lost', { source: 'gtm', closed: true })]), ['Deal 1', 'Deal 2'])
  })
})
