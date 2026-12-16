import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linearGraph } from './fixtures'
import { NODE_HEIGHT, layoutMap, mapSentences } from './map-layout'
import { addStep, fromDetail, setAssignee, setOutcome } from './steps'

const three = () => fromDetail(linearGraph(['Collect documents', 'Set up a laptop', 'Welcome call']))

describe('the map of a process', () => {
  it('puts every step on it, top to bottom in the order of the process, with nothing on top of anything else', () => {
    const { nodes, edges } = layoutMap(three())

    assert.deepEqual(nodes.map((node) => node.key), ['start', 's1', 's2', 's3', 'end'])
    assert.equal(edges.length, 4)

    const ys = nodes.map((node) => node.y)
    assert.deepEqual([...ys].sort((a, b) => a - b), ys, 'each step is below the one before')
    for (let i = 1; i < nodes.length; i += 1) assert.ok(nodes[i].y - nodes[i - 1].y >= NODE_HEIGHT / 2, 'no two steps overlap')
  })

  it('numbers the steps the way the list does and leaves Start and End without a number', () => {
    assert.deepEqual(layoutMap(three()).nodes.map((node) => node.number), [null, 1, 2, 3, null])
  })

  it('draws two named ways out to the same step as two edges, not one', () => {
    const { model } = addStep(three(), 'decision', { afterKey: 's1', makeKey: () => 'd1' })
    const { edges } = layoutMap(model)

    assert.deepEqual(edges.filter((edge) => edge.source === 'd1').map((edge) => edge.label), ['Yes', 'No'])
  })

  it('colours the steps of a run by their state, and by nothing without one', () => {
    const states = { s1: 'done', s2: 'now', s3: 'upcoming' } as const

    assert.deepEqual(layoutMap(three(), states).nodes.map((node) => node.state), [null, 'done', 'now', 'upcoming', null])
    assert.ok(layoutMap(three()).nodes.every((node) => node.state === null))
  })

  it('drops an edge to a step that is not there instead of failing', () => {
    const model = { ...three(), edges: [...three().edges, { source_node_key: 's1', target_node_key: 'gone', label: null }] }

    assert.equal(layoutMap(model).edges.length, 4)
  })
})

describe('the same map as text', () => {
  it('says each step, who does it and where it goes next', () => {
    const model = setAssignee(three(), 's2', { type: 'specific_user', value: '4', label: 'Priya Shah' })

    assert.deepEqual(mapSentences(model), [
      'Step 1: “Collect documents”. Anyone who is an HR manager. Then goes to step 2.',
      'Step 2: “Set up a laptop”. Priya Shah. Then goes to step 3.',
      'Step 3: “Welcome call”. Anyone who is an HR manager. Then goes to the end.',
    ])
  })

  it('says the ways out of a decision, and says "Nobody yet" for a step with nobody', () => {
    const { model, key } = addStep(three(), 'decision', { afterKey: 's1', makeKey: () => 'd1' })
    const sentences = mapSentences(setOutcome(model, key, 1, { target: 'end' }))

    assert.equal(sentences[1], 'Step 2: “New decision”. Nobody yet. Yes: step 3, No: the end.')
  })
})
