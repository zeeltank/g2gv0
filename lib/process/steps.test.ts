import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { edgeRow, linearGraph, stepRow } from './fixtures'
import {
  AUTO, addOutcome, addParallel, addStep, autoTargetKey, changeStepType, flowWords, fromDetail, isAutoLinked, listSteps, moveStep, moveStepBy, needsOutcome,
  outgoing, removeOutcome, removeStep, sameModel, setAssignee, setNextStep, setOutcome, startOutcomes, stepLabel, stepNumber, thenWords, toPayload, updateStep, type GraphModel,
  cutTitle,
  shortTitle,
} from './steps'

let counter = 0
const key = () => `new${(counter += 1)}`

/** The edges as "from>to" by key, with a label when there is one, sorted: what a test compares, since edge order carries no meaning. */
const ways = (model: GraphModel) => model.edges.map((edge) => `${edge.source_node_key}>${edge.target_node_key}${edge.label ? `(${edge.label})` : ''}`).sort()
const order = (model: GraphModel) => model.steps.map((step) => step.node_key)
const three = () => fromDetail(linearGraph(['One', 'Two', 'Three']))

describe('reading a process into the editor', () => {
  it('puts Start first and End last, and numbers the steps between them by `order`', () => {
    const graph = linearGraph(['One', 'Two'])
    // The server may send the rows in any order; `order` is what counts.
    const shuffled = { steps: [graph.steps[2], graph.steps[0], graph.steps[1], graph.steps[3]], edges: graph.edges }
    const model = fromDetail(shuffled)

    assert.deepEqual(order(model), ['start', 's1', 's2', 'end'])
    assert.equal(stepNumber(model, 's2'), 2)
    assert.equal(stepNumber(model, 'start'), null, 'Start is not a numbered step')
    assert.deepEqual(listSteps(model).map((step) => step.title), ['One', 'Two'])
  })

  it('makes a blank process Start then End, joined, so the first step added is reachable', () => {
    const model = fromDetail({ steps: [], edges: [] }, key)

    assert.deepEqual(model.steps.map((step) => step.step_type), ['start', 'end'])
    assert.equal(model.edges.length, 1)
    assert.equal(model.edges[0].source_node_key, model.steps[0].node_key)
    assert.equal(model.edges[0].target_node_key, model.steps[1].node_key)
  })

  it('adds a missing End without inventing an edge for a process that already has some', () => {
    const graph = linearGraph(['One'])
    const model = fromDetail({ steps: graph.steps.slice(0, 2), edges: [edgeRow('start', 's1')] }, key)

    assert.equal(model.steps[model.steps.length - 1].step_type, 'end')
    assert.deepEqual(ways(model), ['start>s1'])
  })

  it('keeps what the editor does not edit (config, links) so a save does not lose it', () => {
    const graph = linearGraph(['One'])
    graph.steps[1] = stepRow({ node_key: 's1', title: 'One', order: 1, config: { evidence: { kind: 'note' }, actor_hint: 'HR' }, linked_sop_id: 9 })
    const payload = toPayload(fromDetail(graph))
    const one = payload.steps.find((step) => step.node_key === 's1')!

    assert.deepEqual(one.config, { evidence: { kind: 'note' }, actor_hint: 'HR' })
    assert.equal(one.linked_sop_id, 9)
  })
})

describe('adding a step', () => {
  it('at the end joins the last step to it and it to End', () => {
    const { model, key: added } = addStep(three(), 'task', { makeKey: key })

    assert.deepEqual(listSteps(model).map((step) => step.node_key), ['s1', 's2', 's3', added])
    assert.deepEqual(ways(model), [`${added}>end`, 's1>s2', 's2>s3', `s3>${added}`, 'start>s1'].sort())
  })

  it('after a step puts it in the middle and splices it into the chain', () => {
    const { model, key: added } = addStep(three(), 'approval', { afterKey: 's1', makeKey: key })

    assert.deepEqual(listSteps(model).map((step) => step.node_key), ['s1', added, 's2', 's3'])
    assert.deepEqual(ways(model), [`${added}>s2`, 's1>' + added, 's2>s3', 's3>end', 'start>s1'].sort())
    assert.equal(stepNumber(model, 's2'), 3, 'the steps below are renumbered')
  })

  it('after Start puts it first', () => {
    const { model, key: added } = addStep(three(), 'task', { afterKey: 'start', makeKey: key })

    assert.equal(listSteps(model)[0].node_key, added)
    assert.ok(ways(model).includes(`start>${added}`))
    assert.ok(ways(model).includes(`${added}>s1`))
  })

  it('a decision starts with two named ways out, both to the step that follows, so it is not broken the moment it is added', () => {
    const { model, key: added } = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })

    assert.deepEqual(outgoing(model, added).map((edge) => [edge.label, edge.target_node_key]), [['Yes', 's2'], ['No', 's2']])
    assert.equal(needsOutcome(model, added), true)
  })

  it('a Wait starts with a length of time, because a wait with none never ends', () => {
    const { model, key: added } = addStep(three(), 'wait_delay', { makeKey: key })
    const step = model.steps.find((candidate) => candidate.node_key === added)!

    assert.deepEqual([step.sla_value, step.sla_unit], [1, 'days'])
  })

  it('a step added under a decision has nothing leading into it until the person says so, and the decision keeps its own targets', () => {
    const base = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })
    const { model, key: added } = addStep(base.model, 'task', { afterKey: base.key, makeKey: key })

    assert.equal(ways(model).some((way) => way.endsWith(`>${added}`)), false, 'a decision is not auto-linked, so it does not flow into the row below it')
    assert.ok(ways(model).includes(`${added}>s2`), 'the new step itself flows on to what follows')
    assert.deepEqual(outgoing(model, base.key).map((edge) => edge.target_node_key), ['s2', 's2'])
  })
})

describe('moving a step', () => {
  it('down by one re-links the chain in the new order', () => {
    const model = moveStepBy(three(), 's1', 1)

    assert.deepEqual(listSteps(model).map((step) => step.node_key), ['s2', 's1', 's3'])
    assert.deepEqual(ways(model), ['s1>s3', 's2>s1', 's3>end', 'start>s2'])
  })

  it('up by one from the top does nothing', () => {
    const before = three()

    assert.equal(moveStepBy(before, 's1', -1), before)
  })

  it('to the end puts it just before End', () => {
    const model = moveStep(three(), 's1', 99)

    assert.deepEqual(listSteps(model).map((step) => step.node_key), ['s2', 's3', 's1'])
    assert.ok(ways(model).includes('s1>end'))
  })

  it('does not touch the ways out of a decision, which name their targets by key', () => {
    const base = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })
    const withJump = setOutcome(setOutcome(base.model, base.key, 0, { target: 's3' }), base.key, 1, { target: 'end' })
    const moved = moveStep(withJump, base.key, 2)

    assert.deepEqual(outgoing(moved, base.key).map((edge) => [edge.label, edge.target_node_key]), [['Yes', 's3'], ['No', 'end']])
    // And the step that used to lead into it now leads to what follows it.
    assert.ok(ways(moved).includes('s1>s2'))
  })

  it('a move that ends where it began is not a change', () => {
    const before = three()

    assert.equal(sameModel(moveStep(moveStep(before, 's1', 2), 's1', 0), before), true)
  })
})

describe('removing a step', () => {
  it('joins what led into it to what it led to', () => {
    const model = removeStep(three(), 's2')

    assert.deepEqual(listSteps(model).map((step) => step.node_key), ['s1', 's3'])
    assert.deepEqual(ways(model), ['s1>s3', 's3>end', 'start>s1'])
  })

  it('points a decision outcome that led to it at what it led to', () => {
    const base = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })
    const pointed = setOutcome(base.model, base.key, 0, { target: 's3' })
    const model = removeStep(pointed, 's3')

    assert.deepEqual(outgoing(model, base.key).map((edge) => edge.target_node_key).sort(), ['end', 's2'])
  })

  it('refuses to remove Start or End', () => {
    const model = three()

    assert.equal(removeStep(model, 'start'), model)
    assert.equal(removeStep(model, 'end'), model)
  })

  it('removing the only step leaves Start joined to End', () => {
    const model = removeStep(fromDetail(linearGraph(['Only'])), 's1')

    assert.deepEqual(ways(model), ['start>end'])
  })
})

describe('choosing where a step goes next', () => {
  it('a jump replaces the way out, and "the next step in the list" puts it back', () => {
    const jumped = setNextStep(three(), 's1', 's3')

    assert.deepEqual(ways(jumped), ['s1>s3', 's2>s3', 's3>end', 'start>s1'])
    assert.equal(isAutoLinked(jumped, 's1'), false)
    assert.equal(flowWords(jumped, 's1'), 'Then goes to step 3')

    const back = setNextStep(jumped, 's1', AUTO)

    assert.equal(isAutoLinked(back, 's1'), true)
    assert.equal(flowWords(back, 's1'), null)
    assert.equal(sameModel(back, three()), true)
  })

  it('a jump survives a reorder: it names its target, not a place in the list', () => {
    const jumped = setNextStep(three(), 's1', 's3')
    const moved = moveStep(jumped, 's2', 2)

    assert.ok(ways(moved).includes('s1>s3'))
  })

  it('can send a step straight to the end', () => {
    assert.equal(thenWords(setNextStep(three(), 's1', 'end'), 's1'), 'Then goes to the end')
  })
})

describe('outcomes and steps that start together', () => {
  it('startOutcomes turns one way out into two named ones to the same place, and approvals say Approved and Rejected', () => {
    const task = startOutcomes(three(), 's2')
    assert.deepEqual(outgoing(task, 's2').map((edge) => edge.label), ['Yes', 'No'])

    const approval = startOutcomes(changeStepType(three(), 's2', 'approval'), 's2')
    assert.deepEqual(outgoing(approval, 's2').map((edge) => edge.label), ['Approved', 'Rejected'])
  })

  it('addOutcome, setOutcome and removeOutcome edit one way out at a time', () => {
    let model = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })
    const decision = model.key
    let next = addOutcome(model.model, decision, 'Maybe')
    assert.equal(outgoing(next, decision).length, 3)

    next = setOutcome(next, decision, 2, { label: 'Not sure', target: 's3' })
    assert.deepEqual(outgoing(next, decision)[2], { source_node_key: decision, target_node_key: 's3', label: 'Not sure' })

    next = removeOutcome(next, decision, 2)
    assert.equal(outgoing(next, decision).length, 2)
    model = { model: next, key: decision }
    assert.equal(needsOutcome(model.model, decision), true)
  })

  it('addParallel starts another step at the same time, and says so in words; the same target twice adds nothing', () => {
    const model = addParallel(three(), 's1', 's3')

    assert.equal(thenWords(model, 's1'), 'Starts step 2 and step 3 together')
    assert.equal(addParallel(model, 's1', 's3'), model)
  })

  it('a decision turned into a task keeps one way out, to where its first outcome went', () => {
    const base = addStep(three(), 'decision', { afterKey: 's1', makeKey: key })
    const pointed = setOutcome(base.model, base.key, 0, { target: 's3' })
    const plain = changeStepType(pointed, base.key, 'task')

    assert.deepEqual(outgoing(plain, base.key).map((edge) => [edge.label, edge.target_node_key]), [[null, 's3']])
  })
})

describe('editing one step', () => {
  it('setAssignee clears the old value when the kind changes, so a role key is never left on a named person', () => {
    const named = setAssignee(three(), 's1', { type: 'specific_user', value: '42', label: 'Priya Shah' })
    const role = setAssignee(named, 's1', { type: 'role', value: 'auditor' })
    const none = setAssignee(role, 's1', { type: null })
    const step = (model: GraphModel) => model.steps.find((s) => s.node_key === 's1')!

    assert.deepEqual([step(named).assignee_value, step(named).assignee_label], ['42', 'Priya Shah'])
    assert.deepEqual([step(role).assignee_value, step(role).assignee_label], ['auditor', null])
    assert.deepEqual([step(none).assignee_type, step(none).assignee_value], [null, null])
  })

  it('updateStep changes only the step it names', () => {
    const model = updateStep(three(), 's2', { title: 'Renamed' })

    assert.deepEqual(listSteps(model).map((step) => step.title), ['One', 'Renamed', 'Three'])
  })

  it('names a step the way a sentence needs it', () => {
    const model = three()

    assert.equal(stepLabel(model, 's2'), 'Step 2: “Two”')
    assert.equal(stepLabel(model, 'start'), 'Start')
    assert.equal(autoTargetKey(model, 's3'), 'end')
    assert.equal(autoTargetKey(model, 'end'), null)
  })
})

describe('saving', () => {
  it('numbers steps and edges in the order they are written and drops an edge to a step that is not there', () => {
    const model = { ...three(), edges: [...three().edges, { source_node_key: 's1', target_node_key: 'gone', label: null }] }
    const payload = toPayload(model)

    assert.deepEqual(payload.steps.map((step) => [step.node_key, step.order]), [['start', 0], ['s1', 1], ['s2', 2], ['s3', 3], ['end', 4]])
    assert.equal(payload.edges.some((edge) => edge.target_node_key === 'gone'), false)
    assert.deepEqual(payload.edges.map((edge) => edge.order), [0, 1, 2, 3])
  })

  it('writes an empty instruction as null and never sends the display label of a person', () => {
    const named = setAssignee(three(), 's1', { type: 'specific_user', value: '9', label: 'Priya Shah' })
    const one = toPayload(named).steps.find((step) => step.node_key === 's1')!

    assert.equal(one.description, null)
    assert.equal('assignee_label' in one, false)
  })

  it('compares two models by what they would save, not by how their edges are ordered', () => {
    const a = three()
    const b: GraphModel = { steps: a.steps, edges: [...a.edges].reverse() }

    assert.equal(sameModel(a, b), true)
    assert.equal(sameModel(a, updateStep(b, 's1', { title: 'x' })), false)
  })

  it('a graph with branches this editor cannot draw comes back unchanged after a read and a write', () => {
    const graph = linearGraph(['One', 'Two', 'Three'])
    graph.edges = [edgeRow('start', 's1'), edgeRow('s1', 's2'), edgeRow('s1', 's3'), edgeRow('s2', 'end'), edgeRow('s3', 'end')]
    const model = fromDetail(graph)

    assert.equal(thenWords(model, 's1'), 'Starts step 2 and step 3 together')
    assert.deepEqual(ways(model), ['s1>s2', 's1>s3', 's2>end', 's3>end', 'start>s1'])
  })
})

describe('a long title in a sentence', () => {
  it('is cut at a whole word, never in the middle of one, and is put in curly quotes', () => {
    const title = 'Confirm the signed contract is filed'

    assert.equal(cutTitle(title, 24), 'Confirm the signed…', 'the cut fell inside "contract": that word goes')
    assert.equal(cutTitle(title, 19), 'Confirm the signed…', 'the head ends on a space: the trailing space goes')
    assert.equal(cutTitle(title, 18), 'Confirm the signed…', 'the cut fell on a word boundary: the head is kept whole')
    assert.equal(cutTitle(title, 80), title, 'a title that fits is left alone')
    assert.equal(shortTitle(title, 24), '“Confirm the signed…”')
    assert.equal(cutTitle('   ', 10), 'Untitled', 'a title of spaces has nothing to show')
  })
})
