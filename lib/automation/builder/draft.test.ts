import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AutomationScopeType } from '@/lib/platform/automations'
import { blankCondition } from './conditions'
import {
  addStep, blankDraft, blankParams, blockingProblems, changeKind, changeScope, changeStepType, draftFromDetail, draftFromTemplate, draftToCreate, draftToDefinition, draftToUpdate,
  localProblems, moveStep, nextStepKey, paramRankOf, previewInputOf, removeStep, setStepParam, updateStep, type BuilderDraft, type DraftContext,
} from './draft'
import { ASSESSED, CREATE_TASK, detailFixture, DUE_SOON, ENROL, HIRED, NOTIFY, registryFixture, withSynthetic, WAIT } from './test-fixtures'

/** Hand-written expectations: what the form starts as, and exactly what the API is sent. */

const ctx = (over: Partial<DraftContext> = {}): DraftContext => ({ registry: registryFixture(), today: '2026-12-14', ...over })

const template = (key: string) => {
  const found = registryFixture().templates.find((t) => t.key === key)
  assert.ok(found, key)

  return found
}

function eventDraft(over: Partial<BuilderDraft> = {}): BuilderDraft {
  const base = blankDraft(ctx({ allowedScopes: ['tenant'] }))

  return { ...base, name: 'Welcome', trigger: { ...base.trigger, kind: 'event', event: 'employee.hired' }, ...over }
}

describe('nextStepKey: step names never collide', () => {
  it('starts at s1 and counts up from the highest in use', () => {
    assert.equal(nextStepKey([]), 's1')
    assert.equal(nextStepKey(['s1', 's2']), 's3')
    assert.equal(nextStepKey(['s2', 'remind']), 's3')
    assert.equal(nextStepKey(['s1', 's3']), 's4')
  })

  it('never hands out the name of a step that was removed while a later one is still there', () => {
    assert.equal(nextStepKey(['s2', 's3']), 's4')
  })

  it('ignores names that are not s plus a number', () => {
    assert.equal(nextStepKey(['tasks', 'told']), 's1')
    assert.equal(nextStepKey(['s1x', 'sx1']), 's1')
  })
})

describe('blankDraft', () => {
  it('starts on the narrowest scope, with nothing chosen for how it starts and the server\'s defaults for the rest', () => {
    const draft = blankDraft(ctx())
    assert.equal(draft.name, '')
    assert.equal(draft.scopeType, 'personal')
    assert.equal(draft.scopeRef, null)
    assert.equal(draft.module, null)
    assert.equal(draft.trigger.kind, '')
    assert.deepEqual(draft.steps, [])
    assert.deepEqual(draft.conditions, [])
    assert.deepEqual(draft.settings, { retries: '3', overlap: 'skip', misfire: 'fire_once', graceMin: '60', pauseAfter: '5' })
  })

  it('starts its schedule on a Monday at 09:00 in the organisation\'s zone, from today', () => {
    const rule = blankDraft(ctx()).trigger.rule
    assert.deepEqual([rule.freq, rule.byweekday, rule.time, rule.tz, rule.start], ['weekly', ['MO'], '09:00', 'Asia/Kolkata', '2026-12-14'])
  })

  it('takes what the host screen has decided: the scope, the department and the module', () => {
    const draft = blankDraft(ctx({ defaults: { scope_type: 'department', scope_ref: 4, module: 'hrms' } }))
    assert.deepEqual([draft.scopeType, draft.scopeRef, draft.module], ['department', 4, 'hrms'])
  })

  it('starts on the first scope the host allows', () => {
    assert.equal(blankDraft(ctx({ allowedScopes: ['tenant', 'role'] })).scopeType, 'role')
  })
})

describe('draftFromTemplate: a template is a complete draft and nothing is saved', () => {
  it('fills the whole form from a weekly reminder', () => {
    const draft = draftFromTemplate(template('personal.reminder'), ctx())
    assert.equal(draft.name, 'My weekly reminder')
    assert.equal(draft.templateKey, 'personal.reminder')
    assert.equal(draft.scopeType, 'personal')
    assert.equal(draft.trigger.kind, 'schedule')
    assert.deepEqual([draft.trigger.rule.freq, draft.trigger.rule.byweekday, draft.trigger.rule.time], ['weekly', ['FR'], '16:00'])
    assert.deepEqual(draft.steps, [{
      key: 'remind', type: 'notify', when: [],
      params: { to: 'owner', title: 'Send the weekly report', body: "It is Friday afternoon: time to send this week's report." },
    }])
  })

  it('reads the numbers of a template as text and keeps its step names', () => {
    const draft = draftFromTemplate(template('department.weekly_review'), ctx())
    assert.deepEqual(draft.steps.map((s) => s.key), ['tasks', 'told'])
    assert.equal(draft.steps[0].params.due_in_days, '2')
  })

  it('takes the server\'s defaults for the settings a template does not carry', () => {
    assert.deepEqual(draftFromTemplate(template('personal.reminder'), ctx()).settings, { retries: '3', overlap: 'skip', misfire: 'fire_once', graceMin: '60', pauseAfter: '5' })
  })

  it('leaves the department empty for a department template, because a template cannot know it, unless the host fixed one', () => {
    assert.equal(draftFromTemplate(template('department.weekly_review'), ctx()).scopeRef, null)
    assert.equal(draftFromTemplate(template('department.weekly_review'), ctx({ defaults: { scope_type: 'department', scope_ref: 9 } })).scopeRef, 9)
  })

  it('fills an event template with its event and its steps; the ready-made workflows of the server carry no conditions and no settings', () => {
    const draft = draftFromTemplate(template('lms.manager_course_due'), ctx())
    assert.deepEqual([draft.trigger.kind, draft.trigger.event, draft.trigger.subject], ['event', 'learning.assignment_due_soon', 'any'])
    assert.deepEqual(draft.conditions, [])
    assert.deepEqual(draft.steps.map((s) => [s.key, s.type, s.params.to]), [['tell_manager', 'notify', 'subject_manager']])
    assert.equal(draft.steps[0].params.title, '{{subject_name}}: {{course_name}} is due in {{days_remaining}} days')
  })

  it('takes the date a template starts on from the template itself', () => {
    assert.equal(draftFromTemplate(template('department.weekly_review'), ctx()).trigger.rule.start, '2026-12-15')
  })

  it('does not change the template it was made from', () => {
    const t = template('personal.reminder')
    const before = JSON.stringify(t)
    const draft = draftFromTemplate(t, ctx())
    draft.steps[0].params.title = 'changed'
    assert.equal(JSON.stringify(t), before)
  })
})

describe('draftFromDetail: a stored workflow as a form', () => {
  it('reads the name, the scope and the whole definition', () => {
    const draft = draftFromDetail(detailFixture({ name: 'Weekly review', description: 'Every Monday' }), ctx())
    assert.deepEqual([draft.name, draft.description, draft.scopeType, draft.templateKey], ['Weekly review', 'Every Monday', 'personal', null])
    assert.equal(draft.trigger.kind, 'schedule')
    assert.deepEqual([draft.trigger.rule.byweekday, draft.trigger.rule.time], [['MO'], '10:00'])
    assert.equal(draft.steps[0].params.title, 'Weekly review')
  })

  it('R3-01: reads the department, the role, the manager and the person from the `scope_ref` the server sends with every workflow', () => {
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'department', scope_label: 'Department: Finance', scope_ref: 4 }), ctx()).scopeRef, 4)
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'role', scope_label: 'Role: HR Manager', scope_ref: 9 }), ctx()).scopeRef, 9)
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'team', scope_label: "Meera Shah's team", scope_ref: 12 }), ctx()).scopeRef, 12)
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'personal', scope_ref: 2 }), ctx()).scopeRef, 2)
  })

  it('R3-01: the whole organisation has no `scope_ref` (the server sends 0), and a department or role that was removed reads as unknown', () => {
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'tenant', scope_label: 'Whole organisation', scope_ref: 0 }), ctx()).scopeRef, null)
    assert.equal(draftFromDetail(detailFixture({ scope_type: 'department', scope_label: 'Department: removed', scope_ref: 0 }), ctx()).scopeRef, null)
  })

  it('reads a draft that was never finished: no way to start, no steps, no settings', () => {
    const detail = detailFixture({ status: 'draft', is_draft: true, definition: { trigger: { kind: '' }, conditions: [], steps: [] } as never })
    const draft = draftFromDetail(detail, ctx())
    assert.equal(draft.trigger.kind, '')
    assert.deepEqual(draft.steps, [])
    assert.equal(draft.settings.retries, '3')
  })

  it('gives a step a new name when the stored one is not allowed or is used twice', () => {
    const definition = { trigger: { kind: 'manual' }, conditions: [], steps: [{ key: 'S 1', type: 'wait', params: {} }, { key: 'a', type: 'wait', params: {} }, { key: 'a', type: 'wait', params: {} }], settings: {} }
    const draft = draftFromDetail(detailFixture({ definition: definition as never }), ctx())
    assert.deepEqual(draft.steps.map((s) => s.key), ['s1', 'a', 's2'])
  })

  it('keeps a step\'s own conditions and its details of every kind as text', () => {
    const definition = {
      trigger: { kind: 'manual' }, conditions: [],
      steps: [{ key: 's1', type: 'create_task', params: { to: 'owner', title: 'T', due_in_days: 5, flag: true, none: null }, when: [{ field: 'today', op: '>', value: '2027-01-01' }] }],
      settings: {},
    }
    const step = draftFromDetail(detailFixture({ definition: definition as never }), ctx()).steps[0]
    assert.deepEqual(step.params, { to: 'owner', title: 'T', due_in_days: '5', flag: 'true', none: '' })
    assert.deepEqual(step.when.map((c) => [c.field, c.op, c.value]), [['today', '>', '2027-01-01']])
  })
})

describe('steps', () => {
  const start = () => blankDraft(ctx())

  it('starts a step with the server\'s usual answers filled in and nothing chosen for who', () => {
    assert.deepEqual(blankParams(CREATE_TASK), { due_in_days: '7', priority: 'Medium' })
    assert.deepEqual(blankParams(WAIT), { unit: 'hours' })
    assert.deepEqual(blankParams(NOTIFY), {})
  })

  it('adds steps with names that count up', () => {
    const draft = addStep(addStep(start(), NOTIFY, 12), CREATE_TASK, 12)
    assert.deepEqual(draft.steps.map((s) => [s.key, s.type]), [['s1', 'notify'], ['s2', 'create_task']])
    assert.deepEqual(draft.steps[1].params, { due_in_days: '7', priority: 'Medium' })
  })

  it('adds no step past the limit', () => {
    const full = addStep(addStep(start(), NOTIFY, 2), NOTIFY, 2)
    assert.equal(addStep(full, NOTIFY, 2), full)
    assert.equal(addStep(full, NOTIFY, 2).steps.length, 2)
  })

  it('gives a step added after one was removed a name nobody has', () => {
    let draft = addStep(addStep(addStep(start(), NOTIFY, 12), NOTIFY, 12), NOTIFY, 12)
    draft = removeStep(draft, 1)
    draft = addStep(draft, NOTIFY, 12)
    assert.deepEqual(draft.steps.map((s) => s.key), ['s1', 's3', 's4'])
    assert.equal(new Set(draft.steps.map((s) => s.key)).size, 3)
  })

  it('takes a step out together with its own conditions, and leaves the others', () => {
    let draft = addStep(addStep(start(), NOTIFY, 12), NOTIFY, 12)
    draft = updateStep(draft, 0, (s) => ({ ...s, when: [blankCondition({ key: 'today', label: 'Today', type: 'date', options: [] })] }))
    const next = removeStep(draft, 0)
    assert.deepEqual(next.steps.map((s) => s.key), ['s2'])
    assert.deepEqual(next.steps[0].when, [])
    assert.equal(removeStep(draft, 5), draft, 'a step that is not there changes nothing')
  })

  it('moves a step one place and not off either end', () => {
    const draft = addStep(addStep(addStep(start(), NOTIFY, 12), CREATE_TASK, 12), WAIT, 12)
    assert.deepEqual(moveStep(draft, 1, -1).steps.map((s) => s.type), ['create_task', 'notify', 'wait'])
    assert.deepEqual(moveStep(draft, 1, 1).steps.map((s) => s.type), ['notify', 'wait', 'create_task'])
    assert.equal(moveStep(draft, 0, -1), draft)
    assert.equal(moveStep(draft, 2, 1), draft)
  })

  it('moves a step together with what was typed into it', () => {
    let draft = addStep(addStep(start(), NOTIFY, 12), CREATE_TASK, 12)
    draft = setStepParam(draft, 1, 'title', 'Second')
    assert.equal(moveStep(draft, 1, -1).steps[0].params.title, 'Second')
  })

  it('carries what was typed into the details a new kind of step shares, and starts the rest fresh', () => {
    let draft = addStep(start(), NOTIFY, 12)
    draft = setStepParam(setStepParam(setStepParam(draft, 0, 'to', 'owner'), 0, 'title', 'Hello'), 0, 'body', 'A message')
    const next = changeStepType(draft, 0, NOTIFY, CREATE_TASK)
    assert.deepEqual(next.steps[0].params, { to: 'owner', title: 'Hello', due_in_days: '7', priority: 'Medium' })
    assert.equal(next.steps[0].type, 'create_task')
    assert.equal(next.steps[0].key, 's1', 'the step keeps its name')
  })

  it('starts a step fresh when it had no kind before', () => {
    const draft = { ...addStep(start(), NOTIFY, 12), steps: [{ key: 's1', type: '', params: {}, when: [] }] }
    assert.deepEqual(changeStepType(draft, 0, null, WAIT).steps[0].params, { unit: 'hours' })
  })
})

describe('draftToDefinition: exactly what the server is sent', () => {
  it('sends a schedule with its rule, its steps typed from the registry, and every setting', () => {
    const draft = draftFromTemplate(template('department.weekly_review'), ctx())
    assert.deepEqual(draftToDefinition(draft, registryFixture()), {
      trigger: {
        kind: 'schedule',
        rule: { freq: 'weekly', interval: 1, byweekday: ['MO'], bymonthday: [], bysetpos: null, month: null, time: '10:00', tz: 'Asia/Kolkata', start: '2026-12-15', until: null, count: null },
      },
      conditions: [],
      steps: [
        { key: 'tasks', type: 'create_task', when: [], params: { to: 'department', title: 'Update your weekly status', description: 'Weekly department review for {{today}}.', due_in_days: 2, priority: 'Medium' } },
        { key: 'told', type: 'notify', when: [], params: { to: 'owner', title: 'Weekly review tasks created', body: "Everyone in the department has this week's status task." } },
      ],
      settings: { retries: 3, pause_after_failures: 5, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60 },
    })
  })

  it('sends an event with its name and no schedule settings, and types a condition from the event\'s own fact (`days_remaining` is a number)', () => {
    const base = draftFromTemplate(template('lms.manager_course_due'), ctx())
    const draft = { ...base, conditions: [{ ...blankCondition({ key: 'days_remaining', label: 'Days left', type: 'number', options: [] }), op: '<=' as const, value: '3' }] }
    const doc = draftToDefinition(draft, registryFixture())
    assert.deepEqual(doc.trigger, { kind: 'event', event: 'learning.assignment_due_soon', subject: 'any' })
    assert.deepEqual(doc.conditions, [{ field: 'days_remaining', op: '<=', value: 3 }])
    assert.deepEqual(doc.settings, { retries: 3, pause_after_failures: 5 })
  })

  it('sends a fact the server types as text (`course_name`) as text, even when it looks like a number', () => {
    const base = draftFromTemplate(template('lms.manager_course_due'), ctx())
    const draft = { ...base, conditions: [{ ...blankCondition({ key: 'course_name', label: 'The course', type: 'string', options: [] }), op: '=' as const, value: '2027' }] }
    assert.deepEqual(draftToDefinition(draft, registryFixture()).conditions, [{ field: 'course_name', op: '=', value: '2027' }])
  })

  it('sends a press-Run workflow as just that, and nothing at all when how it starts is not chosen', () => {
    assert.deepEqual(draftToDefinition(changeKind(blankDraft(ctx()), 'manual'), registryFixture()).trigger, { kind: 'manual' })
    assert.deepEqual(draftToDefinition(blankDraft(ctx()), registryFixture()).trigger, {})
  })

  it('sends "about the owner alone" only for a personal workflow', () => {
    const personal = { ...eventDraft(), scopeType: 'personal' as AutomationScopeType, trigger: { ...eventDraft().trigger, subject: 'self' as const } }
    assert.equal((draftToDefinition(personal, registryFixture()).trigger as { subject: string }).subject, 'self')
    const tenant = { ...personal, scopeType: 'tenant' as AutomationScopeType }
    assert.equal((draftToDefinition(tenant, registryFixture()).trigger as { subject: string }).subject, 'any')
  })

  it('types each detail from the registry: a number, a course number, a yes or no, text', () => {
    let draft = addStep(blankDraft(ctx({ allowedScopes: ['tenant'] })), ENROL, 12)
    draft = setStepParam(setStepParam(setStepParam(draft, 0, 'to', 'user:12'), 0, 'course_id', '34'), 0, 'due_in_days', '14')
    assert.deepEqual(draftToDefinition(draft, registryFixture()).steps?.[0].params, { to: 'user:12', course_id: 34, due_in_days: 14 })
  })

  it('leaves a detail out when its box is empty, so the server fills in its usual answer or says it is needed', () => {
    let draft = addStep(blankDraft(ctx()), CREATE_TASK, 12)
    draft = setStepParam(setStepParam(draft, 0, 'to', 'owner'), 0, 'due_in_days', '  ')
    assert.deepEqual(draftToDefinition(draft, registryFixture()).steps?.[0].params, { to: 'owner', priority: 'Medium' })
  })

  it('sends text as typed and a number that is not one as typed, so the server explains it', () => {
    let draft = addStep(blankDraft(ctx()), CREATE_TASK, 12)
    draft = setStepParam(setStepParam(draft, 0, 'title', '  Call  '), 0, 'due_in_days', 'soon')
    const params = draftToDefinition(draft, registryFixture()).steps?.[0].params
    assert.equal(params?.title, '  Call  ')
    assert.equal(params?.due_in_days, 'soon')
  })

  it('sends a detail the step does not take as typed, so the server says so beside the step', () => {
    let draft = addStep(blankDraft(ctx()), NOTIFY, 12)
    draft = setStepParam(draft, 0, 'old_field', 'x')
    assert.equal(draftToDefinition(draft, registryFixture()).steps?.[0].params?.old_field, 'x')
  })

  it('sends a wait as a number and a unit', () => {
    let draft = addStep(blankDraft(ctx()), WAIT, 12)
    draft = setStepParam(setStepParam(draft, 0, 'amount', '2'), 0, 'unit', 'days')
    assert.deepEqual(draftToDefinition(draft, registryFixture()).steps?.[0].params, { amount: 2, unit: 'days' })
  })

  it('sends a step of a kind the registry no longer has, with its details as typed', () => {
    const draft = { ...blankDraft(ctx()), steps: [{ key: 's1', type: 'gone.step', params: { a: 'b' }, when: [] }] }
    assert.deepEqual(draftToDefinition(draft, registryFixture()).steps, [{ key: 's1', type: 'gone.step', when: [], params: { a: 'b' } }])
  })
})

describe('draftToCreate and draftToUpdate', () => {
  it('makes a new workflow with its scope, its template and its host module, and no empty description', () => {
    const draft = { ...draftFromTemplate(template('personal.reminder'), ctx({ defaults: { module: 'hrms' } })), name: '  Friday report  ' }
    const input = draftToCreate(draft, registryFixture())
    assert.equal(input.name, 'Friday report')
    assert.equal(input.description, null)
    assert.equal(input.scope_type, 'personal')
    assert.equal(input.module, 'hrms')
    assert.equal(input.template_key, 'personal.reminder')
    assert.equal('scope_ref' in input, false)
  })

  it('names the department or role only for the scopes that have one', () => {
    const department = { ...draftFromTemplate(template('department.weekly_review'), ctx()), scopeRef: 4 }
    assert.equal(draftToCreate(department, registryFixture()).scope_ref, 4)
    const tenant = { ...department, scopeType: 'tenant' as AutomationScopeType }
    assert.equal('scope_ref' in draftToCreate(tenant, registryFixture()), false)
    const personal = { ...department, scopeType: 'personal' as AutomationScopeType }
    assert.equal('scope_ref' in draftToCreate(personal, registryFixture()), false)
  })

  it('leaves the template and the module out when there are none', () => {
    const input = draftToCreate({ ...blankDraft(ctx()), name: 'A' }, registryFixture())
    assert.equal('template_key' in input, false)
    assert.equal('module' in input, false)
  })

  it('changes a workflow with a name, a description and a definition, and never sends its scope', () => {
    const update = draftToUpdate({ ...draftFromDetail(detailFixture({ description: 'Each Monday' }), ctx()), name: 'Weekly review 2' }, registryFixture())
    assert.deepEqual(Object.keys(update).sort(), ['definition', 'description', 'name'])
    assert.equal(update.name, 'Weekly review 2')
    assert.equal(update.description, 'Each Monday')
  })
})

describe('previewInputOf', () => {
  it('cannot be asked for a department workflow before a department is chosen', () => {
    assert.equal(previewInputOf({ ...draftFromTemplate(template('department.weekly_review'), ctx()) }, registryFixture()), null)
    const role = { ...blankDraft(ctx()), scopeType: 'role' as AutomationScopeType }
    assert.equal(previewInputOf(role, registryFixture()), null)
  })

  it('treats a department of 0 as not chosen (the server sends 0 for a department that was removed), and a real one as chosen', () => {
    const base = draftFromTemplate(template('department.weekly_review'), ctx())
    assert.equal(previewInputOf({ ...base, scopeRef: 0 }, registryFixture()), null, 'no question for scope_ref 0')
    assert.equal(previewInputOf({ ...base, scopeRef: 1 }, registryFixture())?.scope_ref, 1, 'the smallest real id is chosen')
  })

  it('names the department once it is chosen', () => {
    const draft = { ...draftFromTemplate(template('department.weekly_review'), ctx()), scopeRef: 4 }
    const input = previewInputOf(draft, registryFixture())
    assert.equal(input?.scope_type, 'department')
    assert.equal(input?.scope_ref, 4)
  })

  it('asks for a personal workflow without a department', () => {
    const input = previewInputOf(draftFromTemplate(template('personal.reminder'), ctx()), registryFixture())
    assert.equal(input?.scope_type, 'personal')
    assert.equal('scope_ref' in (input ?? {}), false)
  })

  it('sends a sample person only for an event workflow', () => {
    const event = draftFromTemplate(template('hr.new_hire_welcome'), ctx())
    assert.equal(previewInputOf(event, registryFixture(), 12)?.sample_user_id, 12)
    assert.equal('sample_user_id' in (previewInputOf(event, registryFixture(), null) ?? {}), false)
    const schedule = draftFromTemplate(template('personal.reminder'), ctx())
    assert.equal('sample_user_id' in (previewInputOf(schedule, registryFixture(), 12) ?? {}), false)
  })
})

describe('localProblems: the mistakes the form can name itself, in the server\'s words', () => {
  it('asks for a name', () => {
    assert.equal(localProblems(blankDraft(ctx())).name, 'Give the workflow a name of up to 160 characters.')
    assert.equal(localProblems({ ...blankDraft(ctx()), name: '   ' }).name, 'Give the workflow a name of up to 160 characters.')
    assert.equal(localProblems({ ...blankDraft(ctx()), name: 'x'.repeat(161) }).name, 'Give the workflow a name of up to 160 characters.')
    assert.equal(localProblems({ ...blankDraft(ctx()), name: 'x'.repeat(160) }).name, undefined)
  })

  it('refuses a description over 500 characters', () => {
    assert.equal(localProblems({ ...blankDraft(ctx()), name: 'A', description: 'y'.repeat(501) }).description, 'The description can be at most 500 characters.')
  })

  it('asks for a department or a role', () => {
    const department = { ...blankDraft(ctx()), name: 'A', scopeType: 'department' as AutomationScopeType }
    assert.equal(localProblems(department).scope_ref, 'Choose the department.')
    assert.equal(localProblems({ ...department, scopeType: 'role' }).scope_ref, 'Choose the role.')
    assert.equal(localProblems({ ...department, scopeRef: 3 }).scope_ref, undefined)
    assert.equal(localProblems({ ...department, scopeType: 'tenant' }).scope_ref, undefined)
  })

  it('flags the schedule mistakes the server cannot see, only for a schedule', () => {
    const draft = changeKind({ ...blankDraft(ctx()), name: 'A' }, 'schedule')
    const withEnd = { ...draft, trigger: { ...draft.trigger, rule: { ...draft.trigger.rule, endMode: 'date' as const } } }
    assert.deepEqual(Object.keys(localProblems(withEnd)), ['trigger.rule.until'])
    assert.deepEqual(localProblems({ ...withEnd, trigger: { ...withEnd.trigger, kind: 'manual' } }), {})
  })

  it('flags a wait that is too long or empty, in the unit chosen', () => {
    let draft = { ...addStep(blankDraft(ctx()), WAIT, 12), name: 'A' }
    assert.equal(localProblems(draft)['steps.0.params.amount'], 'Enter how long to wait, as a whole number of 1 or more.')
    draft = setStepParam(setStepParam(draft, 0, 'amount', '31'), 0, 'unit', 'days')
    assert.equal(localProblems(draft)['steps.0.params.amount'], 'A workflow can wait at most 30 days.')
    draft = setStepParam(draft, 0, 'amount', '30')
    assert.equal(localProblems(draft)['steps.0.params.amount'], undefined)
  })

  it('flags catching up with "skip the new run" on a schedule', () => {
    const draft = changeKind({ ...blankDraft(ctx()), name: 'A' }, 'schedule')
    const bad = { ...draft, settings: { ...draft.settings, misfire: 'catch_up' as const, overlap: 'skip' as const } }
    assert.deepEqual(Object.keys(localProblems(bad)), ['settings.overlap'])
  })

  it('says nothing about a workflow that is fine', () => {
    assert.deepEqual(localProblems(draftFromTemplate(template('personal.reminder'), ctx())), {})
  })

  it('R3-01: asks for the department or role only when a workflow is about to be made: a stored one is changed without it, because the server ignores the scope on a change', () => {
    const removed = draftFromDetail(detailFixture({ scope_type: 'department', scope_label: 'Department: removed', scope_ref: 0 }), ctx())
    assert.equal(removed.scopeRef, null)
    assert.equal(localProblems(removed, { creating: true }).scope_ref, 'Choose the department.')
    assert.equal(localProblems(removed, { creating: false }).scope_ref, undefined)
    assert.deepEqual(localProblems(removed, { creating: false }), {}, 'and nothing else is wrong with it')
    const role = draftFromDetail(detailFixture({ scope_type: 'role', scope_label: 'Role: removed', scope_ref: 0 }), ctx())
    assert.equal(localProblems(role, { creating: false }).scope_ref, undefined)
  })

  it('R3-13: a yes/no condition that was left unchosen is a problem, in words, under the key the server uses for a value', () => {
    const registry = withSynthetic()
    const draft = { ...eventDraft({ trigger: { ...eventDraft().trigger, kind: 'event', event: 'synthetic.checked' } }), conditions: [{ ...blankCondition({ key: 'passed', label: 'Passed', type: 'bool', options: [] }) }] }
    assert.equal(localProblems(draft, { registry })['conditions.0.value'], 'Choose yes or no.')
    const chosen = { ...draft, conditions: [{ ...draft.conditions[0], value: 'false' }] }
    assert.equal(localProblems(chosen, { registry })['conditions.0.value'], undefined, 'No is an answer')
    const isEmpty = { ...draft, conditions: [{ ...draft.conditions[0], op: 'is_empty' as const }] }
    assert.equal(localProblems(isEmpty, { registry })['conditions.0.value'], undefined, '"is empty" takes no answer')
  })

  it('R3-13: the same for a yes/no condition on one step, under that step\'s own key', () => {
    const registry = withSynthetic()
    const base = { ...eventDraft({ trigger: { ...eventDraft().trigger, kind: 'event', event: 'synthetic.checked' } }), name: 'A' }
    const withStep = addStep(base, NOTIFY, 12)
    const draft = updateStep(withStep, 0, (step) => ({ ...step, when: [blankCondition({ key: 'passed', label: 'Passed', type: 'bool', options: [] })] }))
    assert.equal(localProblems(draft, { registry })['steps.0.when.0.value'], 'Choose yes or no.')
  })
})

describe('R3-04: what stops each kind of save', () => {
  const everything = {
    name: 'Give the workflow a name of up to 160 characters.',
    description: 'The description can be at most 500 characters.',
    scope_ref: 'Choose the department.',
    'steps.0.params.amount': 'Enter how long to wait, as a whole number of 1 or more.',
    'trigger.rule.until': 'Enter the last date as year-month-day, for example 2027-06-30, and use a real date.',
    'trigger.rule.bymonthday': 'February never has a day 30, so this would never run.',
    'settings.overlap': 'To catch up on missed runs, let runs overlap or wait behind the last one. "Skip" would drop all but the first.',
  }

  it('stops a draft only for what the server refuses in a draft: the name, the description and the department or role', () => {
    assert.deepEqual(Object.keys(blockingProblems(everything, 'draft')).sort(), ['description', 'name', 'scope_ref'])
  })

  it('stops "Save and switch on" and "Save changes" for every one of them', () => {
    assert.deepEqual(Object.keys(blockingProblems(everything, 'on')).sort(), Object.keys(everything).sort())
    assert.deepEqual(Object.keys(blockingProblems(everything, 'changes')).sort(), Object.keys(everything).sort())
  })

  it('gives back what it was given when nothing is in the way', () => {
    assert.deepEqual(blockingProblems({}, 'draft'), {})
    assert.deepEqual(blockingProblems({ 'steps.0.params.amount': 'x' }, 'draft'), {})
  })
})

describe('changing the scope and how it starts', () => {
  it('clears the department chosen for another scope, unless the host fixed one', () => {
    const department = { ...draftFromTemplate(template('department.weekly_review'), ctx()), scopeRef: 4 }
    assert.equal(changeScope(department, 'role').scopeRef, null)
    assert.equal(changeScope(department, 'role', { scope_type: 'role', scope_ref: 8 }).scopeRef, 8)
  })

  it('keeps every other choice when the scope changes', () => {
    const draft = draftFromTemplate(template('personal.reminder'), ctx())
    const next = changeScope(draft, 'tenant')
    assert.deepEqual([next.name, next.steps.length, next.trigger.kind], [draft.name, 1, 'schedule'])
  })

  it('keeps the schedule, the event and the steps when how it starts changes, so a change of mind loses nothing', () => {
    const draft = draftFromTemplate(template('personal.reminder'), ctx())
    const manual = changeKind(draft, 'manual')
    assert.equal(manual.steps.length, 1)
    assert.equal(changeKind(manual, 'schedule').trigger.rule.byweekday[0], 'FR')
  })
})

describe('paramRankOf', () => {
  it('ranks a step\'s details in the order the registry draws them', () => {
    const draft = addStep(blankDraft(ctx()), CREATE_TASK, 12)
    const rank = paramRankOf(draft, registryFixture())
    assert.deepEqual(['to', 'title', 'description', 'due_in_days', 'priority'].map((p) => rank(0, p)), [0, 1, 2, 3, 4])
  })
})

describe('what the fixtures stand for', () => {
  it('has the events the lead listed, with and without a person', () => {
    assert.equal(HIRED.has_subject, true)
    assert.equal(DUE_SOON.has_subject, true)
    assert.equal(ASSESSED.has_subject, true)
    assert.equal(registryFixture().triggers.some((t) => !t.has_subject), true)
  })
})
