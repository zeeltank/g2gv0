import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changeSummary, diffGraphs } from './diff'
import { edgeRow, linearGraph, stepRow } from './fixtures'
import type { StepRow } from './types'

const base = () => linearGraph(['Collect documents', 'Set up a laptop', 'Welcome call'])
const withStep = (graph: ReturnType<typeof base>, key: string, over: Partial<StepRow>) => ({ ...graph, steps: graph.steps.map((row) => (row.node_key === key ? { ...row, ...over } : row)) })

describe('what changed between two versions', () => {
  it('nothing, when nothing did', () => {
    assert.deepEqual(diffGraphs(base(), base()), [])
    assert.equal(changeSummary([]), 'No changes')
  })

  it('a step that is new, by its number in the new version, and the steps below it are not "moved"', () => {
    const next = base()
    next.steps.splice(2, 0, stepRow({ node_key: 'new', title: 'Book a desk', order: 2 }))
    next.steps.forEach((row, index) => { row.order = index })
    next.edges = next.steps.slice(0, -1).map((row, index) => edgeRow(row.node_key, next.steps[index + 1].node_key, null, index))

    assert.deepEqual(diffGraphs(base(), next).map((c) => [c.kind, c.text]), [['added', 'Added Step 2: “Book a desk”']])
  })

  it('a step taken out, by its number in the old version', () => {
    const without = { steps: base().steps.filter((row) => row.node_key !== 's2').map((row, index) => ({ ...row, order: index })), edges: [edgeRow('start', 's1', null, 0), edgeRow('s1', 's3', null, 1), edgeRow('s3', 'end', null, 2)] }

    assert.deepEqual(diffGraphs(base(), without).map((c) => [c.kind, c.text]), [['removed', 'Removed Step 2: “Set up a laptop”']])
  })

  it('a step whose title, who or due time changed says each, with before and after', () => {
    const next = withStep(base(), 's2', { title: 'Order a laptop', assignee_type: 'specific_user', assignee_value: '4', assignee_label: 'Priya Shah', sla_value: 5 })
    const [change] = diffGraphs(base(), next)

    assert.equal(change.kind, 'changed')
    assert.equal(change.key, 's2')
    assert.ok(change.text.startsWith('Step 2: “Order a laptop” changed: title “Set up a laptop” → “Order a laptop”'), change.text)
    assert.ok(change.text.includes('who: Anyone who is an HR manager → Priya Shah'), change.text)
    assert.ok(change.text.includes('due: Due 3 days after it starts → Due 5 days after it starts'), change.text)
  })

  it('a step whose instructions changed says so without printing them', () => {
    const [change] = diffGraphs(base(), withStep(base(), 's1', { description: 'Collect the offer letter and the ID' }))

    assert.ok(change.text.includes('instructions'))
    assert.ok(!change.text.includes('offer letter'))
  })

  it('two steps that swapped places are two moves, and nothing else', () => {
    const graph = base()
    const moved = { steps: [graph.steps[0], graph.steps[2], graph.steps[1], graph.steps[3], graph.steps[4]].map((row, index) => ({ ...row, order: index })), edges: [edgeRow('start', 's2'), edgeRow('s2', 's1', null, 1), edgeRow('s1', 's3', null, 2), edgeRow('s3', 'end', null, 3)] }
    const kinds = diffGraphs(graph, moved).map((c) => c.kind)

    assert.deepEqual(kinds, ['moved', 'moved'], 'two steps swapped places')
  })

  it('a new way out of a step, but not the re-linking that a move or an insert causes', () => {
    const jump = { ...base(), edges: base().edges.map((edge) => (edge.source_node_key === 's1' ? { ...edge, target_node_key: 's3' } : edge)) }
    const [change] = diffGraphs(base(), jump)

    assert.equal(change.kind, 'flow')
    assert.equal(change.text, 'What happens after Step 1: “Collect documents” changed')
  })

  it('a rename of the process', () => {
    const [change] = diffGraphs({ ...base(), name: 'Onboarding' }, { ...base(), name: 'New joiner onboarding' })

    assert.equal(change.kind, 'renamed')
    assert.equal(change.text, 'The process was renamed from “Onboarding” to “New joiner onboarding”')
  })

  it('with no earlier version, every step is new', () => {
    const changes = diffGraphs(null, base())

    assert.deepEqual(changes.map((c) => c.kind), ['added', 'added', 'added'])
    assert.equal(changes[0].text, 'Added Step 1: “Collect documents”')
  })
})

describe('a summary of the changes', () => {
  const some = (kind: 'added' | 'removed' | 'changed' | 'moved' | 'flow' | 'renamed', count: number) => Array.from({ length: count }, (_value, index) => ({ kind, key: kind === 'renamed' ? null : `${kind}-${index}`, text: '' }))

  it('counts each kind in words', () => {
    const changes = [...some('added', 2), ...some('removed', 1), ...some('changed', 3), ...some('moved', 1), ...some('flow', 1), ...some('renamed', 1)]

    assert.equal(changeSummary(changes), '2 steps added, 1 removed, 3 changed, 1 moved, 1 with a new way out and the process was renamed')
    assert.equal(changeSummary(changes.slice(0, 2)), '2 steps added')
    assert.equal(changeSummary(some('added', 1)), '1 step added')
  })

  it('says "steps" with the first count, whichever kind that is, so "3 changed" is never all a person is told', () => {
    assert.equal(changeSummary(some('changed', 3)), '3 steps changed')
    assert.equal(changeSummary(some('changed', 1)), '1 step changed')
    assert.equal(changeSummary(some('removed', 2)), '2 steps removed')
    assert.equal(changeSummary(some('moved', 2)), '2 steps moved')
    assert.equal(changeSummary(some('flow', 1)), '1 step with a new way out')
  })

  it('joins two parts with "and" and the rest with commas, and says the step once', () => {
    assert.equal(changeSummary([...some('added', 1), ...some('removed', 2)]), '1 step added and 2 removed')
    assert.equal(changeSummary([...some('removed', 1), ...some('changed', 2)]), '1 step removed and 2 changed')
    assert.equal(changeSummary([...some('added', 1), ...some('removed', 2), ...some('changed', 1)]), '1 step added, 2 removed and 1 changed')
  })

  it('a rename alone is a sentence of its own, and beside steps it is the last part', () => {
    assert.equal(changeSummary(some('renamed', 1)), 'The process was renamed')
    assert.equal(changeSummary([...some('changed', 2), ...some('renamed', 1)]), '2 steps changed and the process was renamed')
  })

  it('still counts a kind it was never taught, rather than failing', () => {
    assert.equal(changeSummary([{ kind: 'reshuffled' as never, key: null, text: '' }, { kind: 'reshuffled' as never, key: null, text: '' }]), '2 changes')
  })
})
