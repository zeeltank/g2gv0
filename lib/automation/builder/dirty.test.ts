import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { blankCondition } from './conditions'
import { addStep, blankDraft, changeKind, draftFromTemplate, moveStep, setStepParam, updateStep, type BuilderDraft, type DraftContext } from './draft'
import { isDirty, snapshotOf } from './dirty'
import { CREATE_TASK, NOTIFY, registryFixture } from './test-fixtures'
import { changeFrequency } from './schedule'

/** Hand-written expectations: the form is dirty when its MEANING has changed, not when its plumbing has. */

const ctx: DraftContext = { registry: registryFixture(), today: '2026-12-14' }
const reminder = () => draftFromTemplate(registryFixture().templates[0], ctx)

describe('isDirty', () => {
  it('is clean when nothing has been touched', () => {
    const draft = reminder()
    assert.equal(isDirty(snapshotOf(draft), draft), false)
    assert.equal(isDirty(snapshotOf(blankDraft(ctx)), blankDraft(ctx)), false)
  })

  it('is dirty after typing a name, a description, or changing the scope', () => {
    const saved = snapshotOf(reminder())
    assert.equal(isDirty(saved, { ...reminder(), name: 'Another' }), true)
    assert.equal(isDirty(saved, { ...reminder(), description: 'Why' }), true)
    assert.equal(isDirty(saved, { ...reminder(), scopeType: 'tenant' }), true)
    assert.equal(isDirty(saved, { ...reminder(), scopeRef: 4 }), true)
  })

  it('is clean again when a change is changed back', () => {
    const saved = snapshotOf(reminder())
    const changed = { ...reminder(), name: 'Other' }
    assert.equal(isDirty(saved, changed), true)
    assert.equal(isDirty(saved, { ...changed, name: 'My weekly reminder' }), false)
  })

  it('ignores spaces round the name and the description', () => {
    const saved = snapshotOf(reminder())
    assert.equal(isDirty(saved, { ...reminder(), name: '  My weekly reminder  ' }), false)
  })

  it('is dirty after a step is added, a detail is typed, a step is moved or how it starts changes', () => {
    const two = addStep(reminder(), CREATE_TASK, 12)
    const saved = snapshotOf(two)
    assert.equal(isDirty(saved, setStepParam(two, 1, 'title', 'x')), true)
    assert.equal(isDirty(saved, moveStep(two, 1, -1)), true)
    assert.equal(isDirty(saved, addStep(two, NOTIFY, 12)), true)
    assert.equal(isDirty(saved, changeKind(two, 'manual')), true)
  })

  it('is dirty after a condition is added, and clean after it is taken off again', () => {
    const base = reminder()
    const saved = snapshotOf(base)
    const withCondition = { ...base, conditions: [blankCondition({ key: 'today', label: 'Today', type: 'date', options: [] })] }
    assert.equal(isDirty(saved, withCondition), true)
    assert.equal(isDirty(saved, { ...withCondition, conditions: [] }), false)
  })

  it('is dirty after a step\'s own condition is added', () => {
    const base = reminder()
    const saved = snapshotOf(base)
    const next = updateStep(base, 0, (s) => ({ ...s, when: [blankCondition(undefined)] }))
    assert.equal(isDirty(saved, next), true)
  })

  it('is dirty after the schedule changes, and after a setting changes', () => {
    const base = reminder()
    const saved = snapshotOf(base)
    assert.equal(isDirty(saved, { ...base, trigger: { ...base.trigger, rule: changeFrequency(base.trigger.rule, 'daily') } }), true)
    assert.equal(isDirty(saved, { ...base, settings: { ...base.settings, retries: '1' } }), true)
  })

  it('ignores the parts of a schedule the chosen frequency does not have', () => {
    const base = reminder()
    const saved = snapshotOf(base)
    const noise = { ...base, trigger: { ...base.trigger, rule: { ...base.trigger.rule, monthDays: [5, 6], position: '2', yearMonth: '3', yearDay: '9' } } }
    assert.equal(isDirty(saved, noise), false)
  })

  it('ignores a schedule that is not the way it starts, and the schedule settings of a workflow that is not on a schedule', () => {
    const manual = changeKind(reminder(), 'manual')
    const saved = snapshotOf(manual)
    const noise = { ...manual, trigger: { ...manual.trigger, rule: changeFrequency(manual.trigger.rule, 'daily') }, settings: { ...manual.settings, overlap: 'allow' as const, graceMin: '5' } }
    assert.equal(isDirty(saved, noise), false)
  })

  it('ignores a step\'s name and a detail that is only spaces', () => {
    const base = reminder()
    const saved = snapshotOf(base)
    const renamed: BuilderDraft = { ...base, steps: base.steps.map((s) => ({ ...s, key: 's9', params: { ...s.params, extra: '   ' } })) }
    assert.equal(isDirty(saved, renamed), false)
  })

  it('does not depend on the order a step\'s details were typed in', () => {
    const base = reminder()
    const a = { ...base, steps: [{ ...base.steps[0], params: { to: 'owner', title: 'T' } }] }
    const b = { ...base, steps: [{ ...base.steps[0], params: { title: 'T', to: 'owner' } }] }
    assert.equal(isDirty(snapshotOf(a), b), false)
  })
})
