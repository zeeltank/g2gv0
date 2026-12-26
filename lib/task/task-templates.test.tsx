import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { buildTemplatePayload, dayAfterToday, dueInDays, planTemplateFill, readTemplatePayload, resolvePlace, templateNameProblem, type TemplatePayload } from './task-template'

/**
 * Task templates of the Assign Task form (Chain C2 / W9, 25 Dec 2026).
 *
 * A template is a saved set of the fields that make a task worth repeating by hand. It holds no person: applying one never changes who the task is for, and saving one never keeps
 * who it was for. The real form and the real task service client in a fake browser; only the network is replaced.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const open = async (...args: Parameters<typeof import('./create-task-harness').openCreateTask>) => {
  const { openCreateTask } = await import('./create-task-harness')
  const form = await openCreateTask(...args)
  active = form

  return form
}

const TODAY = new Date(2026, 11, 25)

const payload = (over: Partial<TemplatePayload> = {}): TemplatePayload => ({
  v: 1, title: 'Count the stock', description: 'Count every shelf.', priority: 'Urgent', kra: 'Stock accuracy', kpa: '99% match', observation_point: 'Photos of each shelf',
  repeat_days: null, due_in_days: 28, ...over,
})

describe('what a template holds', () => {
  it('holds the fields of the task and no person: no assignee, no observer, no attachment', () => {
    const built = buildTemplatePayload({
      title: '  Count the stock ', description: ' Count every shelf. ', priority: 'Urgent', kra: ' Stock accuracy', kpa: '99% match', observation: 'Photos',
      departmentId: '6', jobRoleId: '21', repeatDays: 7, dueDate: '2027-01-22', today: TODAY,
    })

    assert.deepEqual(built, {
      v: 1, title: 'Count the stock', description: 'Count every shelf.', priority: 'Urgent', kra: 'Stock accuracy', kpa: '99% match', observation_point: 'Photos',
      department_id: '6', job_role_id: '21', repeat_days: 7, due_in_days: 28,
    })
    assert.deepEqual(Object.keys(built).sort(), ['department_id', 'description', 'due_in_days', 'job_role_id', 'kpa', 'kra', 'observation_point', 'priority', 'repeat_days', 'title', 'v'])
  })

  it('leaves the department and job role out when the form had none', () => {
    const built = buildTemplatePayload({
      title: 'Call', description: '', priority: 'Medium', kra: '', kpa: '', observation: '', departmentId: '', jobRoleId: '', repeatDays: null, dueDate: '', today: TODAY,
    })

    assert.equal('department_id' in built, false)
    assert.equal('job_role_id' in built, false)
    assert.equal(built.repeat_days, null)
    assert.equal(built.due_in_days, null, 'no due date was set')
  })

  it('counts the due date in days from today, and gives up on a day in the past or absurdly far off', () => {
    assert.equal(dueInDays('2026-12-25', TODAY), 0)
    assert.equal(dueInDays('2027-01-04', TODAY), 10)
    assert.equal(dueInDays('2026-12-24', TODAY), null, 'yesterday')
    assert.equal(dueInDays('2100-01-01', TODAY), null)
    assert.equal(dueInDays('', TODAY), null)
    assert.equal(dueInDays('soon', TODAY), null)
    assert.equal(dayAfterToday(10, TODAY), '2027-01-04')
    assert.equal(dayAfterToday(0, TODAY), '2026-12-25')
  })

  it('reads a saved payload safely, and not one it does not know', () => {
    assert.equal(readTemplatePayload(null), null)
    assert.equal(readTemplatePayload('text'), null)
    assert.equal(readTemplatePayload([]), null)
    assert.equal(readTemplatePayload({ title: 'No version' }), null)
    assert.equal(readTemplatePayload({ v: 2, title: 'A later shape' }), null)
    assert.equal(readTemplatePayload({ v: 1, title: '   ' }), null, 'a template with no title is no use')
    // A server turns an empty string into null before it stores it.
    assert.deepEqual(readTemplatePayload({ v: 1, title: 'Call', description: null, priority: null, kra: null, kpa: null, observation_point: null, repeat_days: null, due_in_days: null }), {
      v: 1, title: 'Call', description: '', priority: '', kra: '', kpa: '', observation_point: '', repeat_days: null, due_in_days: null,
    })
    assert.equal(readTemplatePayload({ v: 1, title: 'X', repeat_days: 30 })?.repeat_days, null, 'the form offers 14 days at most')
    assert.equal(readTemplatePayload({ v: 1, title: 'X', repeat_days: '3' })?.repeat_days, 3)
    assert.equal(readTemplatePayload({ v: 1, title: 'X', due_in_days: -2 })?.due_in_days, null)
    assert.equal(readTemplatePayload({ v: 1, title: 'X', department_id: 6, job_role_id: '21' })?.department_id, '6')
  })

  it('asks for a name', () => {
    assert.equal(templateNameProblem(''), 'Give the template a name.')
    assert.equal(templateNameProblem('   '), 'Give the template a name.')
    assert.equal(templateNameProblem('x'.repeat(192)), 'The name can have at most 191 characters.')
    assert.equal(templateNameProblem('Weekly stock count'), '')
  })
})

describe('what applying a template changes', () => {
  const form = { today: TODAY, priorityKeys: ['Urgent', 'High', 'Medium', 'Low'], repeatBlocker: '', hasPlaceOrPeople: false }

  it('fills the task\'s own fields and has no field for a person', () => {
    const fill = planTemplateFill(payload({ repeat_days: 7 }), form)

    assert.deepEqual(
      { title: fill.title, description: fill.description, priority: fill.priority, kra: fill.kra, kpa: fill.kpa, observation: fill.observation, dueDate: fill.dueDate, repeatDays: fill.repeatDays },
      { title: 'Count the stock', description: 'Count every shelf.', priority: 'Urgent', kra: 'Stock accuracy', kpa: '99% match', observation: 'Photos of each shelf', dueDate: '2027-01-22', repeatDays: 7 },
    )
    assert.deepEqual(Object.keys(fill).sort(), ['description', 'dueDate', 'kpa', 'kra', 'notes', 'observation', 'priority', 'repeatDays', 'title'], 'no assignees, no observer')
  })

  it('keeps the priority the form has when the template\'s is no longer offered, and says so', () => {
    const fill = planTemplateFill(payload({ priority: 'Retired' }), form)

    assert.equal(fill.priority, undefined)
    assert.deepEqual(fill.notes, ['Its priority is no longer offered, so the priority was left as it is.'])
  })

  it('does not turn Repeat on where the form cannot repeat, and says why', () => {
    const fill = planTemplateFill(payload({ repeat_days: 3 }), { ...form, repeatBlocker: 'Repeat is not available with a project: the repeated tasks would not be linked to it.' })

    assert.equal(fill.repeatDays, undefined)
    assert.deepEqual(fill.notes, ['Repeat was left off. Repeat is not available with a project: the repeated tasks would not be linked to it.'])
  })

  it('leaves the due date alone when the template had none', () => {
    assert.equal(planTemplateFill(payload({ due_in_days: null }), form).dueDate, undefined)
  })

  it('offers the department and job role only while the form has no place, no person and no observer', () => {
    const withPlace = payload({ department_id: '6', job_role_id: '21' })

    assert.deepEqual(planTemplateFill(withPlace, form).place, { departmentId: '6', jobRoleId: '21' })
    assert.equal(planTemplateFill(withPlace, { ...form, hasPlaceOrPeople: true }).place, undefined, 'choosing them would clear the people already picked')
    assert.equal(planTemplateFill(payload(), form).place, undefined, 'a template with neither')
  })

  it('finds the department and job role in the directory, by the job role first', () => {
    const directory = { Operations: [{ id: '11', departmentId: '5' }], Finance: [{ id: '21', departmentId: '6' }, { id: '22', departmentId: '6' }] }

    assert.deepEqual(resolvePlace({ departmentId: '6', jobRoleId: '22' }, directory), { departmentName: 'Finance', jobRoleId: '22' })
    assert.deepEqual(resolvePlace({ departmentId: '', jobRoleId: '11' }, directory), { departmentName: 'Operations', jobRoleId: '11' }, 'the role gives the department')
    assert.deepEqual(resolvePlace({ departmentId: '6', jobRoleId: '' }, directory), { departmentName: 'Finance', jobRoleId: '' })
    assert.equal(resolvePlace({ departmentId: '9', jobRoleId: '99' }, directory), null, 'an organisation that no longer has them')
  })
})

const TEMPLATES = [
  {
    id: '1', name: 'Weekly stock count', created_by: 'Ann Assignee', created_at: '2026-12-01T09:00:00+00:00',
    payload: { v: 1, title: 'Count the stock', description: 'Count every shelf.', priority: 'Urgent', kra: 'Stock accuracy', kpa: '99% match', observation_point: 'Photos of each shelf', repeat_days: 7, due_in_days: 28, department_id: '6', job_role_id: '21' },
  },
  {
    id: '2', name: 'Plain follow-up', created_by: 'Bob Colleague', created_at: '2026-12-02T09:00:00+00:00',
    payload: { v: 1, title: 'Call the supplier', description: null, priority: 'Retired', kra: null, kpa: null, observation_point: null, repeat_days: null, due_in_days: null },
  },
]

/** The server with these templates; `canDelete` is what it says about the viewer. */
function templateServer(canDelete: boolean, extra: (call: { method: string; path: string; body?: unknown }) => unknown = () => undefined, templates: unknown[] = TEMPLATES) {
  return (call: { method: string; path: string; body?: unknown }) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/templates')) return { status: 1, message: 'ok', data: { templates, can_delete: canDelete } }
    return extra(call)
  }
}

describe('the template bar of the Assign Task form', () => {
  it('reads the templates when the form opens, once, and offers them by name', async () => {
    const form = await open(templateServer(false))

    assert.equal(form.sent('/task-management/templates', 'GET').length, 1)
    assert.equal(form.shown('Use a template'), 'Choose a template')
    const trigger = form.trigger('Use a template')
    await form.k.click(trigger)
    await form.k.tick(20)
    assert.deepEqual(form.k.all('[role="option"]').map((option) => textOf(option)), ['Weekly stock count', 'Plain follow-up'])
  })

  it('says so when there are none, and when they could not be read', async () => {
    const none = await open(templateServer(false, () => undefined, []))
    assert.equal(none.shown('Use a template'), 'No templates saved yet')
    assert.ok((none.trigger('Use a template') as HTMLButtonElement).disabled)
    await disposeAll()
    none.restore()
    active = null

    const failed = await open((call) => (call.path.endsWith('/task-management/templates') ? { __status: 500, status: 0, message: 'The server is busy.' } : undefined))
    assert.equal(failed.shown('Use a template'), 'Templates could not be loaded')
    assert.ok((failed.trigger('Use a template') as HTMLButtonElement).disabled)
  })

  it('fills in the fields of the task from a template: title, description, priority key, key results, due date and repeat', async () => {
    const form = await open(templateServer(false))
    await form.choose('Use a template', 'Weekly stock count')

    assert.equal(form.valueOf('Task Title *', 'input[placeholder="Describe the task to be done"]'), 'Count the stock')
    assert.equal(form.valueOf('Task Description', 'textarea'), 'Count every shelf.')
    assert.equal(form.priority(), 'P1', 'the key Urgent, shown as the organisation\'s own word')
    assert.equal(form.valueOf('Repeat until *', 'input[type="date"]'), dayFromToday(28), 'today plus the 28 days the template says; it repeats, so this is the Repeat until date')
    assert.equal(form.shown('Repeat'), 'Every 7 days')
    assert.match(form.text(), /Template applied\./)

    const measures = form.k.all('button').find((button) => /^Capability & measurement/.test(textOf(button)))
    assert.ok(measures)
    await form.k.click(measures)
    assert.equal(form.valueOf('Key Result Areas (KRAs)', 'input'), 'Stock accuracy')
    assert.equal(form.valueOf('Performance Indicators (KPIs)', 'input'), '99% match')
    assert.equal(form.valueOf('Monitoring Points', 'textarea'), 'Photos of each shelf')
  })

  it('never changes who the task is for: the assignees and the observer stay, and so do the department and job role', async () => {
    const form = await open(templateServer(false))
    await form.fill({ department: 'Operations', people: ['Ann Assignee', 'Bob Colleague'], observer: 'Dan Giver', title: 'Something else', due: dayFromToday(5) })
    assert.equal(form.shown('Department *'), 'Operations')

    // The template names the Finance department and the Accountant role: it is not applied, because choosing them would clear the people.
    await form.choose('Use a template', 'Weekly stock count')

    assert.equal(form.shown('Department *'), 'Operations', 'the department stays')
    assert.match(form.text(), /Ann Assignee× Bob Colleague×/, 'the people stay')
    assert.equal(form.shown('Observer *'), 'Dan Giver', 'and so does the observer')
    assert.equal(form.valueOf('Task Title *', 'input[placeholder="Describe the task to be done"]'), 'Count the stock', 'while the task\'s own fields are filled in')
    assert.equal(form.sent('/getSupervisor').length, 2, 'no person was looked up again: only the two the people were ticked for')
  })

  it('leaves the observer alone: choosing the template\'s job role would clear it, so the department and job role are not taken', async () => {
    const form = await open(templateServer(false))
    await form.choose('Observer *', 'Dan Giver')
    await form.choose('Use a template', 'Weekly stock count')

    assert.equal(form.shown('Observer *'), 'Dan Giver', 'the observer stays')
    assert.notEqual(form.shown('Department *'), 'Finance', 'the department was not taken')
    assert.equal(form.valueOf('Task Title *', 'input[placeholder="Describe the task to be done"]'), 'Count the stock', 'the task\'s own fields are filled in')
  })

  it('takes the department and job role of the template only while the form has none, and still no person', async () => {
    const form = await open(templateServer(false))
    await form.choose('Use a template', 'Weekly stock count')
    await form.k.tick(60)

    assert.equal(form.shown('Department *'), 'Finance')
    assert.equal(form.shown('Job Role'), 'Accountant')
    assert.doesNotMatch(form.text(), /Dan Giver×|Ann Assignee×/, 'nobody is picked')
    assert.equal(form.shown('Observer *'), 'Select Observer')
    assert.equal(form.valueOf('Task Title *', 'input[placeholder="Describe the task to be done"]'), 'Count the stock', 'the title survives the job role being chosen')
  })

  it('keeps the priority it has, and says so, when the template\'s is no longer offered', async () => {
    const form = await open(templateServer(false))
    assert.equal(form.priority(), 'Medium')
    await form.choose('Use a template', 'Plain follow-up')

    assert.equal(form.priority(), 'Medium')
    assert.match(form.text(), /Its priority is no longer offered, so the priority was left as it is\./)
    assert.equal(form.valueOf('Task Title *', 'input[placeholder="Describe the task to be done"]'), 'Call the supplier')
    assert.equal(form.shown('Repeat'), "Doesn't repeat")
  })

  it('saves what is on the form as a template, with the priority KEY and no person', async () => {
    const form = await open(templateServer(false, (call) => (call.method === 'POST' && call.path.endsWith('/task-management/templates') ? { status: 1, message: 'Template saved.', data: { id: '9' } } : undefined)))
    await form.fill({ people: ['Ann Assignee'], observer: 'Dan Giver', title: 'Water the plants', due: dayFromToday(14) })
    const priorityButton = form.k.all('[role="group"][aria-label="Task priority"] button').find((button) => textOf(button) === 'P1')
    assert.ok(priorityButton)
    await form.k.click(priorityButton)
    await form.choose('Repeat', 'Every 2 days')

    const save = form.k.withText('Save as template')
    assert.ok(save)
    await form.k.click(save)
    const name = form.k.one('input[aria-label="Template name"]') as HTMLInputElement | null
    assert.ok(name, 'asks for a name')
    assert.equal(name.value, 'Water the plants', 'starting from the title')
    await typeInto(form.k, name, 'Water rota')
    await form.k.click(form.k.withText('Save') as Element)
    await form.k.tick(80)

    const posts = form.sent('/task-management/templates', 'POST')
    assert.equal(posts.length, 1)
    const body = posts[0].body as { name: string; payload: Record<string, unknown> }
    assert.equal(body.name, 'Water rota')
    assert.deepEqual(body.payload, {
      v: 1, title: 'Water the plants', description: '', priority: 'Urgent', kra: '', kpa: '', observation_point: '', department_id: '5', repeat_days: 2, due_in_days: 14,
    })
    assert.equal(body.payload.priority, 'Urgent', 'the key, never the word "P1"')
    for (const person of ['assignee', 'assignees', 'assignee_id', 'assigneeIds', 'observer', 'observer_id', 'manageby', 'TASK_ALLOCATED_TO', 'attachment']) assert.equal(person in body.payload, false, `no ${person}`)
    assert.equal(form.sent('/task-management/templates', 'GET').length, 2, 'the list was read again')
    assert.match(form.text(), /Template saved\./)
  })

  it('does not offer Save as template until the form has a title, and asks for a name', async () => {
    const form = await open(templateServer(false))
    const save = form.k.withText('Save as template') as HTMLButtonElement | null
    assert.ok(save)
    assert.ok(save.disabled, 'no title yet')

    await form.fill({ people: ['Ann Assignee'], title: 'Water the plants' })
    assert.ok(!(form.k.withText('Save as template') as HTMLButtonElement).disabled)
    await form.k.click(form.k.withText('Save as template') as Element)
    await typeInto(form.k, form.k.one('input[aria-label="Template name"]') as Element, '   ')
    await form.k.click(form.k.withText('Save') as Element)
    await form.k.tick(40)

    assert.equal(textOf(form.k.one('[role="alert"]')), 'Give the template a name.')
    assert.equal(form.sent('/task-management/templates', 'POST').length, 0)
  })

  it('shows the server\'s sentence when a template is not saved', async () => {
    const form = await open(templateServer(false, (call) => (call.method === 'POST' && call.path.endsWith('/task-management/templates') ? { __status: 422, status: 0, message: 'The name has already been taken.' } : undefined)))
    await form.fill({ people: ['Ann Assignee'], title: 'Water the plants' })
    await form.k.click(form.k.withText('Save as template') as Element)
    await form.k.click(form.k.withText('Save') as Element)
    await form.k.tick(60)

    assert.equal(textOf(form.k.one('[role="alert"]')), 'The name has already been taken.')
  })

  it('offers Delete only when the server says the viewer may, and asks before it deletes', async () => {
    const may = await open(templateServer(true, (call) => (call.method === 'DELETE' && call.path.endsWith('/task-management/templates/1') ? { status: 1, message: 'Template deleted.' } : undefined)))
    assert.ok(may.k.withText('Delete template') === null, 'nothing is picked yet')
    await may.choose('Use a template', 'Weekly stock count')

    const remove = may.k.withText('Delete template')
    assert.ok(remove, 'a manager is offered it')
    await may.k.click(remove)
    assert.match(may.text(), /Delete “Weekly stock count” for everyone\?/)
    assert.equal(may.sent('/task-management/templates/1', 'DELETE').length, 0, 'nothing is deleted until it is confirmed')
    await may.k.click(may.k.withText('Keep') as Element)
    assert.equal(may.sent('/task-management/templates/1', 'DELETE').length, 0)

    await may.k.click(may.k.withText('Delete template') as Element)
    await may.k.click(may.k.withText('Delete') as Element)
    await may.k.tick(80)
    assert.equal(may.sent('/task-management/templates/1', 'DELETE').length, 1)
    assert.match(may.text(), /Template deleted\./)
    assert.equal(may.sent('/task-management/templates', 'GET').length, 2, 'the list was read again')
  })

  it('does not offer Delete to somebody the server says may not', async () => {
    const may = await open(templateServer(false))
    await may.choose('Use a template', 'Weekly stock count')

    assert.ok(may.k.withText('Delete template') === null, 'no delete control for somebody the server says may not')
    assert.equal(may.k.all('button').filter((button) => /Delete/.test(textOf(button))).length, 0)
    assert.equal(may.sent('/task-management/templates', 'DELETE').length, 0)
  })

  it('shows the server\'s sentence when a delete is refused', async () => {
    const form = await open(templateServer(true, (call) => (call.method === 'DELETE' ? { __status: 403, status: 0, message: 'Only managers and administrators can delete a template.' } : undefined)))
    await form.choose('Use a template', 'Weekly stock count')
    await form.k.click(form.k.withText('Delete template') as Element)
    await form.k.click(form.k.withText('Delete') as Element)
    await form.k.tick(80)

    assert.equal(textOf(form.k.one('[role="alert"]')), 'Only managers and administrators can delete a template.')
  })

  it('is part of a new assignment only, not of an edit', async () => {
    const task = {
      id: '55', title: 'Old task', description: '', assignee_id: '2', owner_id: '9', owner: 'Dan Giver', priority: 'Medium', due_date: '2027-02-01', planned_start_date: '2027-01-30',
      department: 'Operations', project_id: null, can: { set_due_date: true, update_status: true, manage: true },
    }
    const form = await open((call) => (call.method === 'GET' && call.path.endsWith('/task-management/workspace/55') ? { status: 1, message: 'ok', data: task } : undefined), { editTaskId: '55' })
    await form.k.tick(200)

    assert.doesNotMatch(form.text(), /Use a template/)
    assert.equal(form.sent('/task-management/templates').length, 0, 'the library is not even read')
  })
})

describe('how the form is wired for templates', () => {
  const source = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'create-task-modal.tsx'), 'utf8')
  const bar = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'task-template-bar.tsx'), 'utf8')

  it('shows the bar on a new assignment only', () => {
    assert.match(source, /\{!isEdit && \(\s*<TaskTemplateBar/)
  })

  it('shows the delete control on the server\'s word, and not on a guess from the person\'s role', () => {
    assert.match(bar, /setCanDelete\(response\.data\?\.can_delete === true\)/)
    assert.match(bar, /\{canDelete && picked && !confirming && \(/)
    assert.doesNotMatch(bar, /profile|role_key|isPrivileged|user_profile/i, 'the bar does not look at who the person is')
  })
})

/** `YYYY-MM-DD` on the browser's calendar, `days` after today. */
function dayFromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
