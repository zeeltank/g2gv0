import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { edgeRow, linearGraph, run, runStep, stepRow } from './fixtures'
import {
  canCancelRun, currentSteps, deriveState, isYourTurn, needsOutcomeChoice, noteRequired, outcomeChoices, progressWords, stepActions, waitingOnWords,
} from './run-state'

const NOW = new Date('2026-12-15T06:00:00Z')
const now = () => run().steps.find((step) => step.state === 'now')!

describe('a step\'s state', () => {
  it('is the one the server sent, and is read from the status when only that is there', () => {
    assert.equal(deriveState({ state: 'done' }), 'done')
    assert.equal(deriveState({ status: 'in_progress' }), 'now')
    assert.equal(deriveState({ status: 'completed' }), 'done')
    assert.equal(deriveState({ status: 'pending' }), 'next')
    assert.equal(deriveState({ status: 'skipped' }), 'skipped')
    assert.equal(deriveState({ state: 'nonsense', status: 'cancelled' }), 'cancelled')
    assert.equal(deriveState({}), 'upcoming')
  })

  it('finds the current steps of a run', () => {
    assert.deepEqual(currentSteps(run()).map((step) => step.node_key), ['s2'])
  })
})

describe('the line at the top of a run', () => {
  it('says who is waited on and when it is due', () => {
    assert.equal(waitingOnWords(run(), NOW), 'Waiting on Ravi Nair, due 19 Dec')
  })

  it('says a step is late in the same sentence', () => {
    const late = run({ waiting_on: [{ node_key: 's2', title: 'Set up laptop', assignee_id: 7, assignee_name: 'Ravi Nair', due_at: '2026-12-12T06:00:00Z', task_id: 301 }] })

    assert.equal(waitingOnWords(late, NOW), 'Waiting on Ravi Nair, overdue by 3 days')
  })

  it('says when nobody holds the step yet', () => {
    const open = run({ waiting_on: [], steps: [runStep({ node_key: 's2', title: 'Set up laptop', state: 'now' })] })

    assert.equal(waitingOnWords(open, NOW), 'Waiting for someone to take “Set up laptop”')
  })

  it('names two people, and counts when there are more', () => {
    const two = run({ waiting_on: [{ node_key: 'a', title: 'A', assignee_id: 1, assignee_name: 'Asha', due_at: null, task_id: null }, { node_key: 'b', title: 'B', assignee_id: 2, assignee_name: 'Ravi', due_at: null, task_id: null }] })
    const three = run({ waiting_on: ['a', 'b', 'c'].map((key, i) => ({ node_key: key, title: key, assignee_id: i, assignee_name: `P${i}`, due_at: null, task_id: null })) })

    assert.equal(waitingOnWords(two, NOW), 'Waiting on Asha and Ravi')
    assert.equal(waitingOnWords(three, NOW), 'Waiting on 3 steps at once')
  })

  it('says a run is finished or cancelled instead of waiting', () => {
    assert.equal(waitingOnWords(run({ status: 'completed', completed_at: '2026-12-20T06:00:00Z' }), NOW), 'Finished on 20 Dec')
    assert.equal(waitingOnWords(run({ status: 'cancelled' }), NOW), 'Cancelled')
  })

  it('counts what is done', () => {
    assert.equal(progressWords(run()), '1 of 4 steps done')
    assert.equal(progressWords(run({ progress: { done: 1, total: 1 } })), '1 of 1 step done')
  })
})

describe('the line at the top of a run, for the person it is waiting on', () => {
  const waitingOn = (id: number | null, name: string | null, due: string | null = null) => ({ node_key: `k${id}`, title: `Step of ${name}`, assignee_id: id, assignee_name: name, due_at: due, task_id: null })
  const ravi = waitingOn(7, 'Ravi Nair', '2026-12-18T06:00:00Z')

  it('says "you" instead of the name, with the due date, to the person it is waiting on', () => {
    assert.equal(waitingOnWords(run({ waiting_on: [ravi] }), NOW, 7), 'Waiting on you, due 18 Dec')
  })

  it('says "you" first, then the other person, when it is waiting on two', () => {
    const both = run({ waiting_on: [waitingOn(8, 'Meera Joshi'), ravi] })

    assert.equal(waitingOnWords(both, NOW, 7), 'Waiting on you and Meera Joshi')
    assert.equal(waitingOnWords(both, NOW, 8), 'Waiting on you and Ravi Nair')
  })

  it('counts the others when it is waiting on more than two, and still says "you" first', () => {
    const three = run({ waiting_on: [waitingOn(1, 'Asha'), waitingOn(2, 'Ravi'), waitingOn(3, 'Priya')] })

    assert.equal(waitingOnWords(three, NOW, 2), 'Waiting on you and 2 others')
    assert.equal(waitingOnWords(three, NOW, 99), 'Waiting on 3 steps at once', 'to somebody it is not waiting on, as before')
  })

  it('everybody else, and a person nobody knows, sees the names as before', () => {
    assert.equal(waitingOnWords(run({ waiting_on: [ravi] }), NOW, 99), 'Waiting on Ravi Nair, due 18 Dec')
    assert.equal(waitingOnWords(run({ waiting_on: [ravi] }), NOW, null), 'Waiting on Ravi Nair, due 18 Dec')
    assert.equal(waitingOnWords(run({ waiting_on: [ravi] }), NOW), 'Waiting on Ravi Nair, due 18 Dec')
  })

  it('reads the current steps when the run lists nobody, and does not say "you" about a step nobody holds', () => {
    const steps = [runStep({ node_key: 's2', title: 'Set up laptop', state: 'now', assignee_user_id: 7, assignee_name: 'Ravi Nair', due_at: '2026-12-18T06:00:00Z' })]
    assert.equal(waitingOnWords(run({ waiting_on: [], steps }), NOW, 7), 'Waiting on you, due 18 Dec')

    const open = [runStep({ node_key: 's2', title: 'Set up laptop', state: 'now', assignee_user_id: null })]
    assert.equal(waitingOnWords(run({ waiting_on: [], steps: open }), NOW, 7), 'Waiting for someone to take “Set up laptop”')
  })

  it('does not say "you" when it is also waiting for someone to take another step', () => {
    const mixed = run({ waiting_on: [ravi, waitingOn(null, null)] })

    assert.equal(waitingOnWords(mixed, NOW, 7), 'Waiting on 2 steps at once')
  })

  it('a run that is over says so to everybody, whoever is looking', () => {
    assert.equal(waitingOnWords(run({ status: 'completed', completed_at: '2026-12-20T06:00:00Z' }), NOW, 7), 'Finished on 20 Dec')
    assert.equal(waitingOnWords(run({ status: 'cancelled' }), NOW, 7), 'Cancelled')
  })
})

describe('whose turn a step is', () => {
  const holder = { id: 7 }
  const current = () => run().steps.find((step) => step.state === 'now')!

  it('is the current step of a run that is going, held by the person looking', () => {
    assert.equal(isYourTurn(run(), current(), holder), true)
  })

  it('is nobody else\'s, and nobody\'s when nobody is known', () => {
    assert.equal(isYourTurn(run(), current(), { id: 99 }), false)
    assert.equal(isYourTurn(run(), current(), { id: null }), false)
    assert.equal(isYourTurn(run(), runStep({ node_key: 's2', state: 'now', assignee_user_id: null }), holder), false)
  })

  it('is not a step that is done, next or upcoming, even when it is theirs', () => {
    for (const state of ['done', 'next', 'upcoming', 'skipped', 'cancelled'] as const) assert.equal(isYourTurn(run(), { ...current(), state }, holder), false, state)
  })

  it('is not a step of a run that has finished or been cancelled', () => {
    for (const status of ['completed', 'cancelled'] as const) assert.equal(isYourTurn(run({ status }), current(), holder), false, status)
  })
})

describe('which buttons a step shows', () => {
  const holder = { id: 7 }
  const starter = { id: 5 }
  const other = { id: 99 }

  it('the person who holds the current step may complete it, and nobody is offered a button they cannot use', () => {
    assert.deepEqual(stepActions(run(), now(), holder), { complete: true, override: false, claim: false, skip: false, reassign: false, openTask: true })
  })

  it('the person who started the run may skip and reassign it, but not complete it for the holder, and the link to the task is the holder\'s alone', () => {
    assert.deepEqual(stepActions(run(), now(), starter), { complete: false, override: false, claim: false, skip: true, reassign: true, openTask: false })
  })

  it('somebody else is offered nothing at all: the link to a task is the link to the viewer\'s own list, so it belongs to the person whose task it is', () => {
    assert.deepEqual(stepActions(run(), now(), other), { complete: false, override: false, claim: false, skip: false, reassign: false, openTask: false })
  })

  it('a step nobody holds offers "take it"', () => {
    const open = runStep({ node_key: 's2', state: 'now', assignee_user_id: null })

    assert.equal(stepActions(run(), open, other).claim, true)
    assert.equal(stepActions(run(), open, other).complete, false)
  })

  it('a step that is done, next or upcoming offers nothing, whoever looks', () => {
    for (const step of run().steps.filter((candidate) => candidate.state !== 'now')) {
      assert.deepEqual({ ...stepActions(run(), step, starter), openTask: false }, { complete: false, override: false, claim: false, skip: false, reassign: false, openTask: false }, step.node_key)
    }
  })

  it('a run that is finished or cancelled offers nothing', () => {
    for (const status of ['completed', 'cancelled'] as const) {
      const actions = stepActions(run({ status }), now(), holder)

      assert.deepEqual([actions.complete, actions.claim, actions.skip, actions.reassign], [false, false, false, false], status)
    }
  })

  it('what the server says about the person wins over what the screen would guess', () => {
    const told = runStep({ node_key: 's2', state: 'now', assignee_user_id: 7, can: { complete: false, skip: true, reassign: false } })

    assert.deepEqual(stepActions(run(), told, holder), { complete: false, override: false, claim: false, skip: true, reassign: false, openTask: false })
  })

  it('an administrator the server marks may finish a step on the holder\'s behalf, with a reason', () => {
    const actions = stepActions(run({ can: { override: true } }), now(), other)

    assert.equal(actions.override, true)
    assert.equal(actions.complete, false)
  })

  it('cancelling a run is for the person who started it, or whoever the server says', () => {
    assert.equal(canCancelRun(run(), starter), true)
    assert.equal(canCancelRun(run(), other), false)
    assert.equal(canCancelRun(run({ can: { cancel: true } }), other), true)
    assert.equal(canCancelRun(run({ status: 'completed' }), starter), false)
  })
})

describe('finishing a decision', () => {
  const decisionRun = () => {
    const graph = linearGraph(['Check', 'Decide', 'Close'])
    graph.steps[2] = stepRow({ node_key: 's2', step_type: 'decision', title: 'Decide', order: 2 })
    graph.edges = [edgeRow('start', 's1'), edgeRow('s1', 's2'), edgeRow('s2', 's3', 'Approved'), edgeRow('s2', 'end', 'Rejected'), edgeRow('s2', 'end', 'Rejected'), edgeRow('s3', 'end')]

    return run({ definition: graph })
  }

  it('offers the names of its ways out, once each', () => {
    assert.deepEqual(outcomeChoices(decisionRun(), 's2'), ['Approved', 'Rejected'])
    assert.deepEqual(outcomeChoices(decisionRun(), 's1'), [])
  })

  it('needs a choice only for a decision or an approval with more than one way out', () => {
    assert.equal(needsOutcomeChoice(decisionRun(), 's2'), true)
    assert.equal(needsOutcomeChoice(decisionRun(), 's1'), false)
    assert.equal(needsOutcomeChoice(run(), 's2'), false)
  })

  it('asks for a note only when the step was written to', () => {
    const graph = linearGraph(['One'])
    graph.steps[1] = stepRow({ node_key: 's1', order: 1, config: { evidence: { kind: 'note' } } })

    assert.equal(noteRequired(run({ definition: graph }), 's1'), true)
    assert.equal(noteRequired(run(), 's1'), false)
  })
})
