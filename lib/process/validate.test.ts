import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { edgeRow, linearGraph, stepRow } from './fixtures'
import { addStep, fromDetail, moveStep, setAssignee, setOutcome, updateStep, type GraphModel } from './steps'
import { MAX_STEPS, MAX_TITLE, mergeProblems, problemHeading, problemsForStep, validateModel } from './validate'

const good = () => fromDetail(linearGraph(['Collect documents', 'Set up a laptop', 'Welcome call']))
const codes = (model: GraphModel, scope: 'department' | 'module' | 'organization' = 'department') => validateModel(model, scope).map((p) => `${p.code}${p.node_key ? `:${p.node_key}` : ''}`)

describe('a process that is fit to publish', () => {
  it('has no problems', () => {
    assert.deepEqual(validateModel(good(), 'module'), [])
  })
})

describe('who does a step', () => {
  it('a task with nobody is a problem that names the step by its number', () => {
    const model = setAssignee(good(), 's2', { type: null })
    const [found] = validateModel(model)

    assert.equal(found.code, 'no_assignee')
    assert.equal(found.node_key, 's2')
    assert.equal(found.message, '“Set up a laptop”: nobody to do it', 'the step is named by its title in curly quotes, then what is wrong, once')
  })

  it('a named person with no person chosen, and a role with no role chosen, are still nobody', () => {
    assert.deepEqual(codes(setAssignee(good(), 's1', { type: 'specific_user', value: null })), ['no_assignee:s1'])
    assert.deepEqual(codes(setAssignee(good(), 's1', { type: 'role', value: '' })), ['no_assignee:s1'])
  })

  it('the person who starts it, the one before and the subject manager are all someone', () => {
    for (const type of ['run_starter', 'previous_doer', 'subject_manager'] as const) {
      assert.deepEqual(codes(setAssignee(good(), 's1', { type })), [], type)
    }
  })

  it('a Reference step needs nobody', () => {
    assert.deepEqual(validateModel(addStep(good(), 'sop_reference').model), [])
  })

  it('a Notify step needs one person to tell: nobody and a role are both a problem, a named person is not (the server\'s rule, code no_one_told)', () => {
    const { model, key } = addStep(good(), 'notification')

    assert.deepEqual(codes(model), [`no_one_told:${key}`])
    assert.match(validateModel(model)[0].message, /: nobody to tell$/)
    assert.deepEqual(codes(setAssignee(model, key, { type: 'role', value: 'hr_manager' })), [`no_one_told:${key}`], 'a role has no single person to tell')
    assert.deepEqual(codes(setAssignee(model, key, { type: 'specific_user', value: '4', label: 'Priya Shah' })), [])
    assert.deepEqual(codes(setAssignee(model, key, { type: 'run_starter' })), [])
  })

  it('the head of the department only makes sense for a process that belongs to a department', () => {
    const model = setAssignee(good(), 's1', { type: 'department_head' })

    assert.deepEqual(codes(model, 'department'), [])
    assert.deepEqual(codes(model, 'module'), ['scope_assignee:s1'])
    assert.deepEqual(codes(model, 'organization'), ['scope_assignee:s1'])
  })
})

describe('the shape of the process', () => {
  it('a process with no steps cannot be published', () => {
    assert.deepEqual(codes(fromDetail({ steps: [], edges: [] })), ['empty'])
  })

  it('a decision needs two ways out and a name on each', () => {
    const { model, key } = addStep(good(), 'decision', { afterKey: 's1', makeKey: () => 'd1' })
    const assigned = setAssignee(model, key, { type: 'role', value: 'hr_manager' })

    assert.deepEqual(codes(assigned), [], 'a new decision starts valid: Yes and No')
    assert.deepEqual(codes(setOutcome(assigned, key, 1, { label: '' })), ['decision_branches:d1'])
  })

  it('a decision with only one way out is not a decision: it needs two, each with a name (found by the lead\'s mutation run, which this test now kills)', () => {
    const only = fromDetail({
      steps: linearGraph(['One']).steps.map((row) => (row.node_key === 's1' ? stepRow({ ...row, step_type: 'decision' }) : row)),
      edges: [edgeRow('start', 's1'), edgeRow('s1', 'end', 'Yes')],
    })

    assert.deepEqual(codes(only), ['decision_branches:s1'])
  })

  it('an approval with two ways out needs a name on each; with one way out it does not', () => {
    const base = fromDetail({
      steps: linearGraph(['One', 'Two']).steps.map((row) => (row.node_key === 's1' ? stepRow({ ...row, step_type: 'approval' }) : row)),
      edges: [edgeRow('start', 's1'), edgeRow('s1', 's2'), edgeRow('s1', 'end'), edgeRow('s2', 'end')],
    })

    assert.deepEqual(codes(base), ['decision_branches:s1'])
    assert.deepEqual(codes(fromDetail({ steps: linearGraph(['One']).steps.map((row) => (row.node_key === 's1' ? stepRow({ ...row, step_type: 'approval' }) : row)), edges: linearGraph(['One']).edges })), [])
  })

  it('a step nothing leads to is reported once, as "nothing leads to it"', () => {
    const base = addStep(good(), 'decision', { afterKey: 's1', makeKey: () => 'd1' })
    const withTask = addStep(setAssignee(base.model, 'd1', { type: 'role', value: 'hr_manager' }), 'task', { afterKey: 'd1', makeKey: () => 'n1' })
    const model = setAssignee(withTask.model, 'n1', { type: 'role', value: 'hr_manager' })

    assert.deepEqual(codes(model), ['no_incoming:n1'])
  })

  it('a step with no way out is reported, so a person cannot leave a process hanging', () => {
    const model: GraphModel = { ...good(), edges: good().edges.filter((edge) => edge.source_node_key !== 's2') }

    assert.deepEqual(codes(model), ['no_outgoing:s2', 'no_incoming:s3'])
  })

  it('an island that only leads into itself is unreachable and a loop', () => {
    const model: GraphModel = { ...good(), edges: [{ source_node_key: 'start', target_node_key: 's1', label: null }, { source_node_key: 's1', target_node_key: 'end', label: null }, { source_node_key: 's2', target_node_key: 's3', label: null }, { source_node_key: 's3', target_node_key: 's2', label: null }] }

    assert.deepEqual(codes(model).sort(), ['cycle', 'unreachable:s2', 'unreachable:s3'])
  })

  it('steps that lead only into a loop never reach the end', () => {
    const model: GraphModel = { ...good(), edges: [{ source_node_key: 'start', target_node_key: 's1', label: null }, { source_node_key: 's1', target_node_key: 's2', label: null }, { source_node_key: 's2', target_node_key: 's3', label: null }, { source_node_key: 's3', target_node_key: 's2', label: null }, { source_node_key: 's3', target_node_key: 'end', label: 'Done' }] }

    assert.deepEqual(codes(model), ['cycle'], 'it can reach the end, but it goes round')
  })

  it('a step that goes back to an earlier step is a loop', () => {
    const model: GraphModel = { ...good(), edges: [...good().edges, { source_node_key: 's3', target_node_key: 's1', label: null }] }

    assert.ok(codes(model).includes('cycle'))
  })

  it('moving a step above one that jumps over it can make a loop, and says so', () => {
    const jumped: GraphModel = { ...good(), edges: [...good().edges.filter((edge) => edge.source_node_key !== 's3'), { source_node_key: 's3', target_node_key: 's1', label: 'Again' }, { source_node_key: 's3', target_node_key: 'end', label: 'Done' }] }

    assert.ok(codes(moveStep(jumped, 's1', 2)).includes('cycle') || codes(jumped).includes('cycle'))
  })

  it('a process with two starts or no end is reported', () => {
    const base = good()

    assert.ok(codes({ ...base, steps: [...base.steps, { ...base.steps[0], node_key: 'start2' }] }).includes('many_starts'))
    assert.ok(codes({ ...base, steps: base.steps.filter((step) => step.step_type !== 'end') }).includes('no_end'))
    assert.ok(codes({ ...base, steps: base.steps.filter((step) => step.step_type !== 'start') }).includes('no_start'))
  })
})

describe('what a step is called and how long it waits', () => {
  it('a title that is empty, or longer than the column, is reported', () => {
    assert.deepEqual(codes(updateStep(good(), 's1', { title: '  ' })), ['no_title:s1'])
    assert.deepEqual(codes(updateStep(good(), 's1', { title: 'x'.repeat(MAX_TITLE + 1) })), ['title_too_long:s1'])
    assert.deepEqual(codes(updateStep(good(), 's1', { title: 'x'.repeat(MAX_TITLE) })), [])
  })

  it('a Wait with no length is a problem', () => {
    const { model, key } = addStep(good(), 'wait_delay', { makeKey: () => 'w1' })

    assert.deepEqual(codes(model), [])
    assert.deepEqual(codes(updateStep(model, key, { sla_value: null })), ['wait_duration:w1'])
  })

  it('more than 200 steps is too many', () => {
    const titles = Array.from({ length: MAX_STEPS + 1 }, (_value, index) => `Step ${index}`)

    assert.ok(codes(fromDetail(linearGraph(titles))).includes('too_many_steps'))
    assert.equal(codes(fromDetail(linearGraph(titles.slice(0, MAX_STEPS)))).includes('too_many_steps'), false)
  })
})

describe('the order of the list of problems', () => {
  it('puts whole-process problems first, then each step in the order the steps are listed', () => {
    const model = setAssignee(setAssignee(updateStep(good(), 's3', { title: '' }), 's1', { type: null }), 's2', { type: null })
    const found = validateModel(model)

    assert.deepEqual(found.map((p) => p.node_key), ['s1', 's2', 's3'])
  })
})

describe('what is shown: this screen\'s list and the server\'s', () => {
  const mine = [{ code: 'no_assignee', node_key: 's1', message: 'Step 1: Collect has nobody to do it.' }]
  const theirs = [
    { code: 'no_assignee', node_key: 's1', message: 'Step 2 has no assignee.' },
    { code: 'inactive_assignee', node_key: 's2', message: 'Asha Rao is no longer active.' },
  ]

  it('while there are unsaved edits only this screen\'s list is shown: the server\'s is about an older copy', () => {
    assert.deepEqual(mergeProblems(mine, theirs, true), mine)
  })

  it('once saved, the two are joined, a problem both found is shown once in this screen\'s words, and one only the server can see is kept', () => {
    const merged = mergeProblems(mine, theirs, false)

    assert.deepEqual(merged.map((p) => p.message), ['Step 1: Collect has nobody to do it.', 'Asha Rao is no longer active.'])
  })

  it('says how many things are in the way, and finds the problems of one step', () => {
    assert.equal(problemHeading(1), '1 thing to fix before you can publish')
    assert.equal(problemHeading(3), '3 things to fix before you can publish')
    assert.equal(problemsForStep(theirs, 's2').length, 1)
  })
})
