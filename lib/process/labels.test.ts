import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ADDABLE_TYPES, ASSIGNEE_CHOICES, ATTENTION_LABEL, DEFAULT_DUE_DAYS, assigneeWords, dueWords, durationWords, forbiddenWordIn, hasNobody, plural, roleName, runStateLabel,
  runStatusLabel, sentenceCase, statusLabel, stepTypeLabel,
} from './labels'

describe('the words that must not reach a first-time user', () => {
  it('finds each of them, whole words only, in any case', () => {
    assert.equal(forbiddenWordIn('Convert the procedure'), 'convert')
    assert.equal(forbiddenWordIn('Open the canvas'), 'canvas')
    assert.equal(forbiddenWordIn('A node on the map'), 'node')
    assert.equal(forbiddenWordIn('Workflows'), 'workflows')
    assert.equal(forbiddenWordIn('Procedures'), 'procedures')
  })

  it('leaves everyday words alone', () => {
    assert.equal(forbiddenWordIn('Step 3: Interview, in progress'), null)
    assert.equal(forbiddenWordIn('Anyone who is an HR manager'), null)
    assert.equal(forbiddenWordIn('The process starts here; a run is one use of it'), null)
  })

  it('is true of every label this file offers, so the screens cannot introduce one', () => {
    const everyLabel = [
      ...ADDABLE_TYPES.flatMap((item) => [item.label, item.hint]),
      ...ASSIGNEE_CHOICES.map((item) => item.label),
      ...['start', 'end', 'task', 'approval', 'decision', 'milestone', 'wait_delay', 'notification', 'sop_reference', 'policy_reference', 'rule_reference', 'sub_process'].map(stepTypeLabel),
      ...['draft', 'active', 'archived'].map(statusLabel),
      ...['running', 'completed', 'cancelled'].map(runStatusLabel),
      ...(['done', 'now', 'next', 'upcoming', 'skipped', 'cancelled'] as const).map(runStateLabel),
      ...Object.values(ATTENTION_LABEL),
    ]

    for (const label of everyLabel) assert.equal(forbiddenWordIn(label), null, label)
  })
})

describe('the seven things a person can add', () => {
  it('are Task, Approval, Decision, Milestone, Wait, Notify and Reference, in that order, each with a line that says what it is for', () => {
    assert.deepEqual(ADDABLE_TYPES.map((item) => item.label), ['Task', 'Approval', 'Decision', 'Milestone', 'Wait', 'Notify', 'Reference'])
    assert.ok(ADDABLE_TYPES.every((item) => item.hint.length > 10 && !item.hint.endsWith('.')))
  })
})

describe('who does a step, in words', () => {
  it('says "Nobody yet" for a step with nobody, so the cell is never empty', () => {
    assert.equal(assigneeWords({ assignee_type: null, assignee_value: null }), 'Nobody yet')
    assert.equal(assigneeWords({ assignee_type: 'specific_user', assignee_value: null }), 'Nobody yet')
    assert.equal(assigneeWords({ assignee_type: 'role', assignee_value: '' }), 'Nobody yet')
    assert.equal(hasNobody({ assignee_type: 'role', assignee_value: 'auditor' }), false)
  })

  it('names a person, and says a role as a person says it', () => {
    assert.equal(assigneeWords({ assignee_type: 'specific_user', assignee_value: '4', assignee_label: 'Priya Shah' }), 'Priya Shah')
    assert.equal(assigneeWords({ assignee_type: 'role', assignee_value: 'hr_manager' }), 'Anyone who is an HR manager')
    assert.equal(assigneeWords({ assignee_type: 'role', assignee_value: 'auditor' }), 'Anyone who is an auditor')
    assert.equal(assigneeWords({ assignee_type: 'role', assignee_value: 'reporting_manager' }), 'Anyone who is a reporting manager')
  })

  it('says the other kinds in plain words', () => {
    assert.equal(assigneeWords({ assignee_type: 'department_head', assignee_value: null }), 'Head of the department')
    assert.equal(assigneeWords({ assignee_type: 'run_starter', assignee_value: null }), 'The person who starts the process')
    assert.equal(assigneeWords({ assignee_type: 'previous_doer', assignee_value: null }), 'Whoever did the step before')
    assert.equal(assigneeWords({ assignee_type: 'subject_manager', assignee_value: null }), 'The manager of the person it is about')
  })

  it('uses the catalogue\'s name for a role it knows and makes an unknown key readable', () => {
    assert.equal(roleName('x_ray_lead', [{ value: 'x_ray_lead', label: 'X-ray Lead' }]), 'X-ray lead')
    assert.equal(roleName('field_agent'), 'Field agent')
  })

  it('writes sentence case and keeps a short acronym', () => {
    assert.equal(sentenceCase('Reporting Manager'), 'Reporting manager')
    assert.equal(sentenceCase('HR Executive'), 'HR executive')
  })
})

describe('when a step is due, in words', () => {
  it('says what the time is counted from, with the right singular and plural', () => {
    assert.equal(dueWords({ step_type: 'task', sla_value: 3, sla_unit: 'days' }), 'Due 3 days after it starts')
    assert.equal(dueWords({ step_type: 'task', sla_value: 1, sla_unit: 'days' }), 'Due 1 day after it starts')
    assert.equal(dueWords({ step_type: 'approval', sla_value: 2, sla_unit: 'hours' }), 'Due 2 hours after it starts')
  })

  it('says the default when nothing is written, because the engine does use one', () => {
    assert.equal(dueWords({ step_type: 'task', sla_value: null, sla_unit: null }), `Due ${DEFAULT_DUE_DAYS} days after it starts (default)`)
  })

  it('says how long a Wait waits, and that one with no length is not finished', () => {
    assert.equal(dueWords({ step_type: 'wait_delay', sla_value: 2, sla_unit: 'days' }), 'Waits 2 days')
    assert.equal(dueWords({ step_type: 'wait_delay', sla_value: null, sla_unit: null }), 'Needs a length of time')
  })

  it('says nothing for a step nobody is waiting on', () => {
    assert.equal(dueWords({ step_type: 'notification', sla_value: null, sla_unit: null }), '')
    assert.equal(dueWords({ step_type: 'sop_reference', sla_value: 5, sla_unit: 'days' }), '')
  })

  it('counts', () => {
    assert.equal(plural(1, 'step'), '1 step')
    assert.equal(plural(0, 'step'), '0 steps')
    assert.equal(durationWords(4, 'hours'), '4 hours')
  })
})
