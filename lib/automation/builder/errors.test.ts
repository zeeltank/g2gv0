import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterRemoval, afterSwap, ids, keyFor, keys, locate, remapStepKeys, sortKeys, thingsToFix } from './errors'

/** Hand-written expectations: the server's dotted keys land on the right section and control, and come back unchanged. */

describe('locate: which section and control a sentence belongs to', () => {
  it('files a step parameter under the step, with the step\'s own box as the fallback', () => {
    assert.deepEqual(locate('steps.2.params.title'), {
      kind: 'step_param', section: 'steps', step: 2, part: 'title', targets: ['wfb-step-2-param-title', 'wfb-step-2-type', 'wfb-step-2'],
    })
  })

  it('files "who a step reaches" under that step\'s Who control', () => {
    const where = locate('steps.0.params.to')
    assert.equal(where.step, 0)
    assert.equal(where.targets[0], 'wfb-step-0-param-to')
  })

  it('files a schedule field under the schedule', () => {
    const where = locate('trigger.rule.time')
    assert.equal(where.section, 'when')
    assert.equal(where.part, 'time')
    assert.equal(where.targets[0], 'wfb-rule-time-hour')
  })

  it('knows the same rule field can be two controls: weekday buttons or the weekday of "the first Monday"', () => {
    assert.deepEqual(locate('trigger.rule.byweekday').targets.slice(0, 2), ['wfb-rule-weekdays', 'wfb-rule-monthly-weekday'])
    assert.deepEqual(locate('trigger.rule.bymonthday').targets.slice(0, 2), ['wfb-rule-monthdays', 'wfb-rule-year-day'])
    assert.deepEqual(locate('trigger.rule.until').targets.slice(0, 2), ['wfb-rule-until', 'wfb-rule-end'])
  })

  it('files only the schedule rule fields under the schedule: a three-part key of another trigger part is general', () => {
    assert.equal(locate('trigger.event.zone').kind, 'general')
    assert.equal(locate('trigger.kind.extra').kind, 'general')
    assert.equal(locate('trigger.rule.time').kind, 'rule_part')
  })

  it('files the plain fields and the choice of how it starts', () => {
    assert.deepEqual(locate('name'), { kind: 'name', section: 'name', targets: ['wfb-name'] })
    assert.equal(locate('description').targets[0], 'wfb-description')
    assert.equal(locate('scope_type').section, 'who')
    assert.equal(locate('scope_ref').targets[0], 'wfb-scope-ref')
    assert.equal(locate('trigger.kind').targets[0], 'wfb-kind')
    assert.equal(locate('trigger.event').targets[0], 'wfb-event')
    assert.equal(locate('trigger.subject').section, 'when')
    assert.equal(locate('trigger.rule').targets[0], 'wfb-rule-freq')
  })

  it('files a condition and a step\'s own condition', () => {
    assert.deepEqual(locate('conditions.1.value'), { kind: 'condition', section: 'conditions', condition: 1, part: 'value', targets: ['wfb-cond-1-value', 'wfb-cond-1-field'] })
    assert.deepEqual(locate('steps.3.when.0.op'), {
      kind: 'step_condition', section: 'steps', step: 3, condition: 0, part: 'op', targets: ['wfb-step-3-when-0-op', 'wfb-step-3-when-0-field', 'wfb-step-3'],
    })
  })

  it('files the steps as a whole on the button that adds one', () => {
    assert.deepEqual(locate('steps'), { kind: 'steps', section: 'steps', targets: ['wfb-add-step', 'wfb-steps'] })
    assert.deepEqual(locate('conditions'), { kind: 'conditions', section: 'conditions', targets: ['wfb-add-condition', 'wfb-conditions'] })
  })

  it('files a setting under More options, and falls back to the heading of More options when the box the setting is about is not on the page (R3-15)', () => {
    assert.deepEqual(locate('settings.overlap'), { kind: 'setting', section: 'options', part: 'overlap', targets: ['wfb-set-overlap', 'wfb-options-toggle'] })
    assert.deepEqual(locate('settings.misfire_grace_min').targets, ['wfb-set-misfire_grace_min', 'wfb-options-toggle'])
  })

  it('puts a key this screen has no place for in the general list, where it is still shown', () => {
    assert.equal(locate('module').section, 'general')
    assert.equal(locate('something.new').section, 'general')
    assert.equal(locate('steps.x.type').section, 'general')
    assert.equal(locate('steps.1.params').section, 'general')
    assert.equal(locate('').section, 'general')
  })
})

describe('keyFor: the way back', () => {
  const sample = [
    'name', 'description', 'scope_type', 'scope_ref', 'module', 'trigger.kind', 'trigger.event', 'trigger.subject', 'trigger.rule', 'trigger.rule.interval', 'trigger.rule.tz',
    'conditions', 'conditions.0.field', 'conditions.4.op', 'steps', 'steps.0.key', 'steps.1.type', 'steps.2.params.due_in_days', 'steps.0.when', 'steps.5.when.2.value',
    'settings.retries', 'settings.misfire_grace_min',
  ]

  it('rebuilds every key the server files from where it was put', () => {
    for (const key of sample) assert.equal(keyFor(locate(key)), key, key)
  })

  it('builds the keys the controls read their sentence from, the way the server writes them', () => {
    assert.equal(keys.stepParam(2, 'title'), 'steps.2.params.title')
    assert.equal(keys.rulePart('time'), 'trigger.rule.time')
    assert.equal(keys.condition(0, 'value'), 'conditions.0.value')
    assert.equal(keys.stepCondition(1, 2, 'field'), 'steps.1.when.2.field')
    assert.equal(keys.setting('retries'), 'settings.retries')
  })

  it('builds control ids that locate points at', () => {
    assert.equal(locate(keys.stepParam(4, 'to')).targets[0], ids.stepParam(4, 'to'))
    assert.equal(locate(keys.condition(3, 'op')).targets[0], ids.condition(3, 'op'))
    assert.equal(locate(keys.setting('misfire')).targets[0], ids.setting('misfire'))
  })
})

describe('sortKeys: the order the form is read in', () => {
  it('puts the name before the scope, the scope before how it starts, then conditions, steps and options', () => {
    const unsorted = ['settings.retries', 'steps.0.params.to', 'conditions.0.value', 'trigger.kind', 'scope_ref', 'name']
    assert.deepEqual(sortKeys(unsorted), ['name', 'scope_ref', 'trigger.kind', 'conditions.0.value', 'steps.0.params.to', 'settings.retries'])
  })

  it('orders schedule fields as the schedule draws them, not alphabetically', () => {
    assert.deepEqual(sortKeys(['trigger.rule.start', 'trigger.rule.time', 'trigger.rule.byweekday', 'trigger.rule.interval', 'trigger.rule.tz']), [
      'trigger.rule.interval', 'trigger.rule.byweekday', 'trigger.rule.time', 'trigger.rule.tz', 'trigger.rule.start',
    ])
  })

  it('orders steps by their place, a step\'s kind before its details, and its details in the order they are drawn', () => {
    const unsorted = ['steps.2.params.title', 'steps.1.params.title', 'steps.1.type', 'steps.1.params.to', 'steps']
    const paramRank = (_step: number, param: string) => ['to', 'title'].indexOf(param)
    assert.deepEqual(sortKeys(unsorted, paramRank), ['steps', 'steps.1.type', 'steps.1.params.to', 'steps.1.params.title', 'steps.2.params.title'])
  })

  it('puts a condition\'s field before its way to compare before its value', () => {
    assert.deepEqual(sortKeys(['conditions.0.value', 'conditions.0.field', 'conditions.0.op']), ['conditions.0.field', 'conditions.0.op', 'conditions.0.value'])
  })

  it('puts the things this screen cannot place last', () => {
    assert.deepEqual(sortKeys(['module', 'settings.retries', 'name']), ['name', 'settings.retries', 'module'])
  })

  it('does not change the list it is given', () => {
    const given = ['b', 'a']
    sortKeys(given)
    assert.deepEqual(given, ['b', 'a'])
  })
})

describe('remapStepKeys: sentences follow their step', () => {
  const problems = {
    name: 'A name.',
    steps: 'At least one.',
    'steps.0.params.to': 'First step Who.',
    'steps.1.params.title': 'Second step title.',
    'steps.2.type': 'Third step type.',
    'settings.retries': 'Retries.',
  }

  it('moves the sentences of the steps after a removed step up one, drops the removed step\'s own, and leaves the rest', () => {
    assert.deepEqual(remapStepKeys(problems, afterRemoval(1)), {
      name: 'A name.',
      steps: 'At least one.',
      'steps.0.params.to': 'First step Who.',
      'steps.1.type': 'Third step type.',
      'settings.retries': 'Retries.',
    })
  })

  it('moves the sentences of two steps that swap places', () => {
    assert.deepEqual(remapStepKeys(problems, afterSwap(0, 1)), {
      name: 'A name.',
      steps: 'At least one.',
      'steps.1.params.to': 'First step Who.',
      'steps.0.params.title': 'Second step title.',
      'steps.2.type': 'Third step type.',
      'settings.retries': 'Retries.',
    })
  })

  it('keeps a sentence about a step\'s own condition with the step', () => {
    assert.deepEqual(remapStepKeys({ 'steps.1.when.0.value': 'Enter it.' }, afterRemoval(0)), { 'steps.0.when.0.value': 'Enter it.' })
  })

  it('leaves everything alone when no step is moved', () => {
    assert.deepEqual(remapStepKeys(problems, (i) => i), problems)
  })

  it('says where a step goes', () => {
    const removal = afterRemoval(2)
    assert.deepEqual([0, 1, 2, 3, 4].map(removal), [0, 1, null, 2, 3])
    const swap = afterSwap(3, 4)
    assert.deepEqual([2, 3, 4, 5].map(swap), [2, 4, 3, 5])
  })
})

describe('thingsToFix', () => {
  it('counts in words', () => {
    assert.equal(thingsToFix(1), '1 thing to fix')
    assert.equal(thingsToFix(3), '3 things to fix')
  })
})
