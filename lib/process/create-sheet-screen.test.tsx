import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { catalog, summary } from './fixtures'
import { mountWorld, says, type World } from './screen-kit'

/**
 * "New process" in a fake browser: the four inputs, what is sent to the server, where the person is taken afterwards, and what the sheet says when something is missing or the
 * server refuses. The paste-a-list dialog is here too, since it is one of the four ways to start.
 */

async function open(world: World = { processes: [summary()] }, props: Record<string, unknown> = {}) {
  const m = await mountWorld(world)
  const { ProcessHub } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true, importDelayMs: 0, ...props })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)
  await m.press(m.button('New process'))

  const created = () => m.calls.filter((call) => call.method === 'POST' && call.path === '/process-builder/processes')
  const radio = (label: string) => m.k.all('label').find((l) => (l.textContent ?? '').trim() === label)!.querySelector('input')!

  return { ...m, created, radio }
}

describe('the New process sheet', () => {
  afterEach(disposeAll)

  it('asks four things, makes the process from a template under a module and a part of it, and opens it', async () => {
    const s = await open()

    assert.ok(s.dialog(), 'the sheet is open')
    says(s.text(), 'Where it belongs')
    says(s.text(), 'Start from')
    assert.ok(s.button('Create and edit steps'), 'expected: s.button("Create and edit steps")')
    assert.equal(s.created().length, 0, 'nothing is made until the button is pressed')

    await s.setValue(s.input('Name')!, 'Onboard a new joiner')
    await s.press(s.radio('One module'))
    await s.choose('Module', 'HRMS')
    await s.choose('Part of the module', 'Recruitment')
    await s.choose('Group', 'Onboarding')
    await s.press(s.radio('A template'))
    await s.press(s.k.all('label').find((l) => (l.textContent ?? '').includes('New joiner onboarding'))!.querySelector('input'))

    assert.ok(s.text().includes('Collect documents'), 'the steps of the chosen template are shown before it is chosen for good')
    await s.press(s.button('Create and edit steps'))

    assert.deepEqual(s.created()[0].body, { name: 'Onboard a new joiner', scope_type: 'module', module_key: 'hrit-solutions', submodule_key: 'hrit-solutions/recruitment', group_key: 'onboarding', from: { kind: 'template', key: 'hr-onboarding' } })
    assert.deepEqual(s.router.written, ['/platform-services/add-process/501'], 'the person is taken to the new process')
    s.assertVocabulary()
  })

  it('a blank process for the whole organisation needs only a name', async () => {
    const s = await open()
    await s.setValue(s.input('Name')!, 'Yearly review')
    await s.press(s.button('Create and edit steps'))

    assert.deepEqual(s.created()[0].body, { name: 'Yearly review', scope_type: 'organization', from: { kind: 'blank' } })
  })

  it('starts from the place the person was looking at', async () => {
    const m = await mountWorld({ processes: [summary()] }, 'where=s%3Ahrit-solutions%2Fleave')
    const { ProcessHub } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true, query: { q: '', page: 1, where: 's:hrit-solutions/leave', group: '', status: '' }, onQueryChange: () => undefined })))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    await m.press(m.button('New process'))

    assert.equal(m.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Module')!.textContent!.trim(), 'HRMS')
    assert.equal(m.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Part of the module')!.textContent!.trim(), 'Leave')
  })

  it('refuses a missing name before it asks the server, and says so next to the name', async () => {
    const s = await open()
    await s.press(s.button('Create and edit steps'))

    assert.equal(s.created().length, 0)
    says(s.text(), 'Give the process a name.')
    assert.equal(s.input('Name')!.getAttribute('aria-invalid'), 'true')
  })

  it('refuses a module that was not chosen, and a template that was not picked', async () => {
    const s = await open()
    await s.setValue(s.input('Name')!, 'X')
    await s.press(s.radio('One module'))
    await s.press(s.button('Create and edit steps'))
    says(s.text(), 'Choose a module.')
    assert.equal(s.created().length, 0)

    await s.press(s.radio('Whole organisation'))
    await s.press(s.radio('A template'))
    await s.press(s.button('Create and edit steps'))
    says(s.text(), 'Choose a template.')
    assert.equal(s.created().length, 0)
  })

  it('a module the person may not add to is listed, and cannot be chosen', async () => {
    const base = catalog()
    const world: World = { processes: [summary()], catalog: { ...base, modules: base.modules.map((module) => (module.key === 'crm' ? { ...module, can: { view: true, add: false, edit: false, delete: false } } : module)) } }
    const s = await open(world)
    await s.press(s.radio('One module'))
    await s.press(s.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Module'))

    const option = s.k.all('[role="option"]').find((el) => (el.textContent ?? '').startsWith('Sales and marketing'))!
    says(option.textContent!, 'you cannot add here')
    await s.press(option, 5)
    assert.equal(s.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Module')!.textContent!.trim(), 'Choose a module', 'it was not chosen')
  })

  it('shows what the server refused next to the field it is about', async () => {
    const s = await open({ processes: [summary()], answers: { 'POST /processes': { __status: 422, message: 'The name is taken.', errors: { name: ['That name is already used in this place.'] } } } })
    await s.setValue(s.input('Name')!, 'Duplicate')
    await s.press(s.button('Create and edit steps'))

    says(s.text(), 'That name is already used in this place.')
    assert.deepEqual(s.router.written, [], 'nobody is taken anywhere')
    assert.ok(s.button('Create and edit steps'), 'the sheet stays open and can be tried again')
  })

  it('says a refusal that belongs to no field, once, at the top', async () => {
    const s = await open({ processes: [summary()], answers: { 'POST /processes': { __status: 403, message: 'You may not add processes to this module.' } } })
    await s.setValue(s.input('Name')!, 'X')
    await s.press(s.button('Create and edit steps'))

    says(s.text(), 'The process could not be created')
    says(s.text(), 'You may not add processes to this module.')
  })
})

describe('a group, made without leaving the form', () => {
  afterEach(disposeAll)

  it('"Create a group" asks for a name, makes the group, chooses it, and the process is filed under it', async () => {
    const s = await open()
    await s.setValue(s.input('Name')!, 'Vendor audit')
    await s.press(s.button('Create a group'))
    await s.setValue(s.input('Name of the new group')!, 'Vendor checks')
    await s.press(s.button('Create group'))

    const made = s.calls.find((call) => call.method === 'POST' && call.path === '/process-builder/groups')!
    assert.deepEqual(made.body, { label: 'Vendor checks' })
    assert.equal(s.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Group')!.textContent!.trim(), 'Vendor checks', 'the new group is chosen')
    assert.ok(s.button('Create group') === null, 'the line to make one has closed')

    await s.press(s.button('Create and edit steps'))
    assert.equal(s.created()[0].body!.group_key, 'u_vendor_checks')
  })

  it('a group that was refused says why and stays open for another try', async () => {
    const s = await open({ processes: [summary()], answers: { 'POST /groups': { __status: 422, message: 'A group with that name already exists.' } } })
    await s.press(s.button('Create a group'))
    await s.setValue(s.input('Name of the new group')!, 'Onboarding')
    await s.press(s.button('Create group'))

    says(s.text(), 'A group with that name already exists.')
    assert.ok(s.input('Name of the new group'), 'the field is still there')
  })

  it('the groups offered are the standard ones and the person\'s own, and one made for another module is not offered', async () => {
    const s = await open()
    await s.press(s.radio('One module'))
    await s.choose('Module', 'Task management')
    await s.press(s.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Group'))

    const names = s.k.all('[role="option"]').map((el) => (el.textContent ?? '').trim())
    assert.ok(names.some((name) => name.startsWith('Vendor checks')), 'expected: names.some((name) => name.startsWith("Vendor checks"))')
    assert.equal(names.some((name) => name.startsWith('HR only')), false, 'a group made for HRMS is not offered to Task management')
  })
})

describe('a screen pinned to a module or a department', () => {
  afterEach(disposeAll)

  it('a module tab fixes where it belongs, and the process is made in that module', async () => {
    const s = await open({ processes: [summary()] }, { scope: 'module', moduleKey: 'hrms' })

    assert.equal(s.k.all('input[name="where-kind"]').length, 0, 'there is nothing to choose')
    const place = s.k.all('p').find((line) => line.textContent === 'HRMS')
    assert.ok(place !== undefined, 'the place is said once, in a line of its own')
    const boxy = [place!, place!.parentElement!].flatMap((el) => Array.from(el.classList)).filter((name) => name === 'border' || name.startsWith('border-') || name.startsWith('bg-'))
    assert.deepEqual(boxy, [], 'plain text: no border and no tint, which is what a field looks like and a person tries to click')
    assert.ok(place!.parentElement!.querySelector('input, select, button, [role="combobox"]') === null, 'and nothing in it can be chosen')
    says(s.dialog()!.textContent!, 'HRMS')
    await s.setValue(s.input('Name')!, 'Leave approval')
    await s.press(s.button('Create and edit steps'))

    assert.deepEqual(s.created()[0].body, { name: 'Leave approval', scope_type: 'module', module_key: 'hrit-solutions', from: { kind: 'blank' } })
  })

  it('a department tab makes the process in that department', async () => {
    const s = await open({ processes: [summary({ scope_type: 'department', department_id: 12 })] }, { scope: 'department', departmentId: 12 })

    says(s.dialog()!.textContent!, 'People operations')
    await s.setValue(s.input('Name')!, 'Exit interview')
    await s.press(s.button('Create and edit steps'))

    assert.deepEqual(s.created()[0].body, { name: 'Exit interview', scope_type: 'department', department_id: 12, from: { kind: 'blank' } })
  })

  it('a starter template on the empty screen opens the sheet with that template chosen and its name filled in', async () => {
    const m = await mountWorld({ processes: [] })
    const { ProcessHub } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'module', moduleKey: 'hrms', canManage: true })))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    await m.press(m.button('Use this template: Exit interview'))

    assert.equal(m.input('Name')!.getAttribute('value'), 'Exit interview')
    await m.press(m.button('Create and edit steps'))
    const body = m.calls.find((call) => call.method === 'POST')!.body
    assert.deepEqual([body!.from, body!.group_key], [{ kind: 'template', key: 'hr-exit' }, 'offboarding'])
  })
})

describe('paste a list', () => {
  afterEach(disposeAll)

  const LIST = '1. Collect the signed contract (HR)\n2. [approval] Approve the seat (Facilities head)\nsee the form for the rest\n3. Send the welcome email (HR)'

  it('shows each step as it was read and every line it could not read, with its number and a plain sentence, then opens it in the editor', async () => {
    const s = await open()
    await s.setValue(s.input('Name')!, 'Welcome a joiner')
    await s.press(s.radio('Paste a list'))
    await s.setValue(s.input('Your list')!, LIST)
    await s.k.tick(30)
    await s.k.tick(30)

    const dialogs = s.k.all('[role="dialog"]')
    const text = dialogs[dialogs.length - 1].textContent!
    says(text, '3 steps read')
    says(text, '1 line not read')
    assert.ok(text.includes('Collect the signed contract · HR'), 'the actor is read from the brackets')
    says(text, 'Approve the seat · Approval · Facilities head')
    assert.ok(text.includes('Line 3'), 'the unread line is marked by its number')
    assert.ok(text.includes('see the form for the rest'), 'and by what it said')
    assert.ok(text.includes('Start a step with a number or a dash.'), 'and by a plain sentence')

    await s.press(s.button('Open in the editor'))

    assert.deepEqual(s.created()[0].body, { name: 'Welcome a joiner', scope_type: 'organization', from: { kind: 'import', spec: LIST } })
    assert.deepEqual(s.router.written, ['/platform-services/add-process/501'])
    s.assertVocabulary()
  })

  it('cannot be opened until at least one step was read, and says nothing is wrong with an empty box', async () => {
    const s = await open()
    await s.setValue(s.input('Name')!, 'X')
    await s.press(s.radio('Paste a list'))

    assert.equal(s.button('Open in the editor')!.hasAttribute('disabled'), true)
    await s.setValue(s.input('Your list')!, 'nothing usable here')
    await s.k.tick(30)
    await s.k.tick(30)
    assert.ok(s.dialog() && s.k.all('[role="dialog"]').pop()!.textContent!.includes('No steps could be read yet'), 'expected: s.dialog() && s.k.all("[role="dialog"]").pop()!.textContent!.includ...')
    assert.equal(s.button('Open in the editor')!.hasAttribute('disabled'), true)
  })

  it('asks for a name inside the dialog, which is the same name as in the sheet', async () => {
    const s = await open()
    await s.press(s.radio('Paste a list'))
    await s.setValue(s.input('Your list')!, '1. One step')
    await s.k.tick(30)
    await s.k.tick(30)

    assert.equal(s.button('Open in the editor')!.hasAttribute('disabled'), true, 'a process without a name cannot be made')
    await s.setValue(s.input('Name of the process')!, 'Named in the dialog')
    assert.equal(s.button('Open in the editor')!.hasAttribute('disabled'), false)
  })
})

describe('the four ways to start', () => {
  afterEach(disposeAll)

  it('are a blank process, a template, a pasted list and a copy of another process', async () => {
    const s = await open()
    const legend = s.k.all('legend').find((el) => el.textContent === 'Start from')!
    const labels = Array.from(legend.parentElement!.querySelectorAll('label')).map((label) => (label.textContent ?? '').trim())

    assert.deepEqual(labels, ['A blank process', 'A template', 'Paste a list', 'A copy of another process'])
    s.assertVocabulary()
  })

  it('open the place to paste the moment "Paste a list" is chosen, and the sheet’s own button opens it again', async () => {
    const s = await open()
    assert.ok(s.input('Your list') === null, 'nothing is open before it is chosen')
    await s.press(s.radio('Paste a list'))

    assert.ok(s.input('Your list') !== null, 'the box to paste into is already open: there is one click between a person and the list')
    await s.press(s.button('Cancel', s.k.all('[role="dialog"]').pop()!))
    assert.ok(s.input('Your list') === null, 'it closes')
    says(s.text(), 'Paste a list of steps and see how each line is read.')
    await s.press(s.k.all('button').find((b) => (b.textContent ?? '').trim() === 'Paste a list'))
    assert.ok(s.input('Your list') !== null, 'and the button beside the chip opens it again')
  })
})

describe('what the list reader says about each line', () => {
  afterEach(disposeAll)

  const steps = [
    { title: 'Collect the signed contract', step_type: 'task', actor_hint: 'HR' },
    { title: 'Approve the seat', step_type: 'approval', actor_hint: null },
    { title: 'Send the welcome email', step_type: 'task', actor_hint: 'HR' },
  ]
  const note = { line: 2, text: '[aproval] Approve the seat', message: 'The tag “[aproval]” looks like “[approval]”, so the step is read as an approval.', severity: 'note' }
  const problem = { line: 4, text: 'see the form for the rest', message: 'Start a step with a number or a dash.', severity: 'problem' }

  const paste = async (issues: unknown[]) => {
    const s = await open({ processes: [summary()], answers: { 'POST /import-preview': { steps, issues } } })
    await s.setValue(s.input('Name')!, 'Welcome a joiner')
    await s.press(s.radio('Paste a list'))
    await s.setValue(s.input('Your list')!, '1. Collect the signed contract (HR)')
    await s.k.tick(30)
    await s.k.tick(30)

    return { ...s, dialogText: () => s.k.all('[role="dialog"]').pop()!.textContent!, notice: () => s.k.all('[role="dialog"]').pop()!.querySelector('[role="status"]') }
  }

  it('counts only the lines that were not read as steps: a line read with a caveat was read', async () => {
    const s = await paste([note, problem])

    says(s.dialogText(), '3 steps read, 1 line not read')
    assert.equal(s.dialogText().includes('2 lines not read'), false, 'the line that was read, with a caveat, is not counted as one that was not')
  })

  it('shows a caveat in a quiet notice of its own, apart from the lines that were not read', async () => {
    const s = await paste([note, problem])
    const notice = s.notice()

    assert.ok(notice !== null, 'there is an info notice')
    says(notice!.textContent!, 'Line 2')
    says(notice!.textContent!, 'looks like')
    assert.equal(notice!.textContent!.includes('Line 4'), false, 'a line that was not read is not in the notice')
    says(s.dialogText(), 'Line 4')
  })

  it('says nothing is wrong, and lets the list be opened, when every line was read and some only with a caveat', async () => {
    const s = await paste([note])

    says(s.dialogText(), '3 steps read')
    assert.equal(s.dialogText().includes('not read'), false, 'no line was left out')
    assert.equal(s.button('Open in the editor')!.hasAttribute('disabled'), false)
    s.assertVocabulary()
  })

  it('reads a line the server did not give a severity to as one that was not read', async () => {
    const bare = { line: 4, text: 'see the form for the rest', message: 'Start a step with a number or a dash.' }
    const s = await paste([bare])

    says(s.dialogText(), '3 steps read, 1 line not read')
  })
})
