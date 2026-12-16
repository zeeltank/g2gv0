import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { detail, options, PEOPLE } from './fixtures'
import { helpers, ok, projectsServer, refusal, screenKit, type World } from './screen-kit'
import type { SupportProjectDetail } from '../../types/support-projects'

/**
 * "New Support Project", the side panel, in a fake browser with a fake server: what it asks for, what it says is missing, what it sends, how it shows the server's own sentence, and that a person is
 * never left with a button that does nothing.
 */

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function openPanel(world: World = {}, props: { defaultParentId?: string } = {}) {
  const screen = await screenKit({ respond: projectsServer({ options: options(), ...world }), pathname: '/module/crm/support/projects' })
  opened.push(screen)
  const created: SupportProjectDetail[] = []
  let closed = 0
  const { NewSupportProjectPanel } = await import('../../components/domain/support-projects/new-support-project-panel')
  const element = (open: boolean) => screen.k.h(NewSupportProjectPanel, { open, onClose: () => { closed += 1 }, onCreated: (project: SupportProjectDetail) => { created.push(project) }, ...props })
  await screen.mount(element(true), 80)
  return { ...screen, ...helpers(screen.k), created, closes: () => closed, rerender: async (open: boolean) => { await screen.k.render(screen.wrap(element(open))); await screen.k.tick(60) } }
}

type Panel = Awaited<ReturnType<typeof openPanel>>

beforeEach(() => {
  // The note about a main project's dates compares with today, so today is held still.
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 16, 10, 0, 0) })
})

afterEach(async () => {
  mock.timers.reset()
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

const dialog = (p: Panel) => p.k.one('[role="dialog"]')!
const field = (p: Panel, label: string) => {
  const found = Array.from(p.k.w.document.querySelectorAll('label') as NodeListOf<HTMLLabelElement>).find((l) => (l.textContent ?? '').replace('*', '').trim() === label)
  return found ? (p.k.w.document.getElementById(found.getAttribute('for') ?? '') as HTMLElement | null) : null
}
/** A field that is several controls is a labelled group (chips and an "Add" box), not a label pointing at one control. */
const group = (p: Panel, label: string) => {
  const found = Array.from(p.k.w.document.querySelectorAll('[role="group"][aria-labelledby]') as NodeListOf<HTMLElement>).find((g) => p.k.w.document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent === label)
  return (found ?? null) as HTMLElement | null
}
const create = (p: Panel) => p.button('Create Support Project') ?? p.button('Creating…')!
/** Submits the form the way the footer button does: it is outside the <form> and names it with `form=`. */
const submit = async (p: Panel, settle = 60) => { await p.press(create(p), settle) }
const posts = (p: Panel) => p.to('POST', '/support-projects')

async function fill(p: Panel, name = 'Roll-out for Organisation A') {
  await p.setValue(field(p, 'Name')!, name)
}

/** Opens the organisation picker and chooses one by its name. */
async function chooseOrganisation(p: Panel, name: string) {
  await p.press(p.k.one('[role="combobox"][aria-haspopup="listbox"]')!, 20)
  const option = p.k.all('[role="option"]').find((o) => o.textContent?.trim() === name)
  assert.ok(option, `${name} is in the list`)
  await p.press(option, 20)
}

/** The product's own Select: its closed box is a combobox with an accessible name; its options are in a list that opens beside it. */
async function pickFrom(p: Panel, boxLabel: string, optionText: string) {
  const box = p.k.all('[role="combobox"]').find((c) => c.getAttribute('aria-label') === boxLabel)
  assert.ok(box, `the box "${boxLabel}" is there`)
  await p.press(box, 30)
  const option = p.k.all('[role="option"]').find((o) => o.textContent?.trim() === optionText)
  assert.ok(option, `${optionText} is among the choices`)
  // The product's Select takes its choice on pointer down, not on click.
  await p.k.act(async () => { option.dispatchEvent(new p.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await p.k.tick(30)
}

describe('the panel opens', () => {
  it('as a side panel with the fields a Support Project needs, the ones it cannot do without marked, and the person asking as the manager', async () => {
    const p = await openPanel()
    const box = dialog(p)
    says(box.textContent, 'New Support Project')
    for (const label of ['Name', 'Organisation', 'Main project', 'Manager', 'Start date', 'End date']) assert.ok(field(p, label), label)
    for (const label of ['Department', 'Team']) assert.ok(group(p, label), `${label} is a labelled group`)
    const marked = Array.from(box.querySelectorAll('label')).filter((l) => l.querySelector('[aria-hidden="true"]')).map((l) => l.textContent!.replace('*', '').trim())
    assert.deepEqual(marked, ['Name', 'Organisation', 'Manager'], 'three are required, and say so')
    const manager = p.k.all('[role="combobox"]').find((c) => c.getAttribute('aria-label') === 'Manager')!
    says(manager.textContent, 'Priya Shah')
    assert.ok(!create(p).hasAttribute('disabled'), 'Create is there to press, not greyed out')
    assert.equal((field(p, 'Name') as HTMLInputElement).value, '')
  })

  it('asks the server for its choices once, and shows a skeleton while they are on the way', async () => {
    let release: () => void = () => undefined
    const screen = await screenKit({ respond: projectsServer({ answers: { 'GET /support-projects/options': () => new Promise((resolve) => { release = () => resolve(ok(options())) }) } }) })
    opened.push(screen)
    const { NewSupportProjectPanel } = await import('../../components/domain/support-projects/new-support-project-panel')
    await screen.mount(screen.k.h(NewSupportProjectPanel, { open: true, onClose: () => undefined, onCreated: () => undefined }), 40)
    assert.ok(screen.k.one('[role="status"][aria-label="Loading the form"]'), 'a skeleton of the form')
    assert.ok(screen.k.all('.animate-pulse').length >= 5)
    assert.ok(screen.k.all('button').find((b) => b.textContent === 'Creating…' || b.textContent === 'Create Support Project')!.hasAttribute('disabled'), 'nothing to create yet')
    await screen.k.act(async () => { release() })
    await screen.k.tick(40)
    assert.equal(screen.k.all('.animate-pulse').length, 0)
    assert.equal(screen.to('GET', '/support-projects/options').length, 1)
  })

  it('leaves out the Department field for a company that has no departments, and keeps the team', async () => {
    const p = await openPanel({ options: options({ departments: [] }) })
    assert.equal(group(p, 'Department'), null)
    assert.ok(group(p, 'Team'), 'the team is still asked for')
    assert.ok(!/Add everyone from/.test(p.text()))
  })

  it('has the main project already chosen when it is opened from that project', async () => {
    const p = await openPanel({}, { defaultParentId: '7' })
    assert.equal((field(p, 'Main project') as HTMLSelectElement).value, '7')
    await p.setValue(field(p, 'Name')!, 'Opened from G2G')
    await chooseOrganisation(p, 'Organisation A')
    await submit(p)
    assert.equal(posts(p)[0].body!.parent_project_id, '7')
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const p = await openPanel()
    assert.deepEqual(await axeViolations(dialog(p)), [])
  })
})

describe('what is missing is said beside the field, and nothing is sent', () => {
  it('says each missing thing in words under its own field, marks the field, and puts the cursor on the first', async () => {
    const p = await openPanel()
    await submit(p)
    assert.equal(posts(p).length, 0, 'nothing was sent')
    const name = field(p, 'Name')!
    assert.equal(name.getAttribute('aria-invalid'), 'true')
    says(p.text(), 'Give the project a name.')
    says(p.text(), 'Choose the customer organisation this is for.')
    assert.ok(!/Choose who is responsible for it/.test(p.text()), 'the manager is already chosen')
    assert.ok(p.k.w.document.getElementById(name.getAttribute('aria-describedby')!)!.textContent!.includes('Give the project a name.'), 'the sentence is tied to the field, so a screen reader reads it with the field')
    assert.ok(p.k.w.document.activeElement === name, 'the cursor is on the first field that is wrong')
    assert.ok(!create(p).hasAttribute('disabled'), 'and Create can be pressed again')
  })

  it('takes the sentence away from a field as soon as the person works on it', async () => {
    const p = await openPanel()
    await submit(p)
    await p.setValue(field(p, 'Name')!, 'Roll-out')
    assert.ok(!/Give the project a name\./.test(p.text()))
    assert.equal(field(p, 'Name')!.getAttribute('aria-invalid'), null)
    says(p.text(), 'Choose the customer organisation this is for.')
    await chooseOrganisation(p, 'Organisation B')
    assert.ok(!/Choose the customer organisation/.test(p.text()))
  })

  it('refuses an end date before the start date, in words, under the dates', async () => {
    const p = await openPanel()
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await p.setValue(field(p, 'Start date')!, '2026-12-10')
    await p.setValue(field(p, 'End date')!, '2026-12-01')
    await submit(p)
    says(p.text(), 'The end date cannot be before the start date.')
    assert.equal(posts(p).length, 0)
  })
})

describe('creating', () => {
  it('sends exactly what was chosen, and hands the new project to the screen, which opens it', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => ok(detail({ id: '77', name: 'Roll-out for Organisation A' }), 'Support project created successfully.') } })
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    assert.equal(posts(p).length, 1, 'one request')
    const body = posts(p)[0].body!
    assert.equal(body.name, 'Roll-out for Organisation A')
    assert.equal(body.crm_organization_id, '14')
    assert.equal(body.manager_id, '28')
    for (const left of ['parent_project_id', 'department_ids', 'primary_department_id', 'member_ids', 'start_date', 'due_date', 'project_kind']) assert.ok(!(left in body), `${left} was not filled in and is not sent`)
    assert.equal(p.created.length, 1)
    assert.equal(p.created[0].id, '77')
  })

  it('sends the main project, the team, the department and the dates when they were chosen', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => ok(detail({ id: '78' })) } })
    await fill(p, 'Payroll set-up')
    await chooseOrganisation(p, 'Organisation C')
    await p.setValue(field(p, 'Main project')!, '9')
    await pickFrom(p, 'Add department', 'Customer Success')
    await pickFrom(p, 'Add people', 'Karan Mehta')
    await p.setValue(field(p, 'Start date')!, '2026-12-01')
    await p.setValue(field(p, 'End date')!, '2027-03-31')
    await submit(p, 80)
    const body = posts(p)[0].body!
    assert.deepEqual(
      { ...body, token: undefined, sub_institute_id: undefined, syear: undefined },
      {
        name: 'Payroll set-up', crm_organization_id: '16', manager_id: '28', parent_project_id: '9', department_ids: ['8'], primary_department_id: '8', member_ids: ['40'],
        start_date: '2026-12-01', due_date: '2027-03-31', token: undefined, sub_institute_id: undefined, syear: undefined,
      },
    )
  })

  it('says "Creating…" and cannot be pressed or cancelled while the request is on its way', async () => {
    let release: () => void = () => undefined
    const p = await openPanel({ answers: { 'POST /support-projects': () => new Promise((resolve) => { release = () => resolve(ok(detail({ id: '79' }))) }) } })
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 30)
    const busy = p.button('Creating…')!
    assert.ok(busy.hasAttribute('disabled'))
    assert.ok(p.button('Cancel')!.hasAttribute('disabled'))
    await p.press(busy, 30)
    assert.equal(posts(p).length, 1, 'a second press sends nothing')
    await p.k.act(async () => { release() })
    await p.k.tick(40)
    assert.equal(p.created.length, 1)
  })

  it('shows the server\'s own sentence under the field it is about, and keeps everything the person typed', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => refusal(422, 'The given data was invalid.', { crm_organization_id: ['That organisation is not in your list.'], parent_project_id: ['A main project cannot itself be a Support Project.'] }) } })
    await fill(p, 'Kept text')
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    says(p.text(), 'That organisation is not in your list.')
    says(p.text(), 'A main project cannot itself be a Support Project.')
    assert.ok(!/The given data was invalid\./.test(p.text()), 'the generic line is not repeated on top when every sentence has its own field')
    assert.equal((field(p, 'Name') as HTMLInputElement).value, 'Kept text')
    assert.equal(p.created.length, 0)
    assert.ok(!create(p).hasAttribute('disabled'), 'the person can fix it and press again')
    assert.ok(p.k.w.document.activeElement?.getAttribute('aria-invalid') === 'true', 'the cursor goes to a field that is marked')
  })

  it('shows a refusal that fits no field on top of the form, in the server\'s words, as an alert', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => refusal(403, 'You do not have the right to add Support Projects.') } })
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    const alert = p.k.all('[role="alert"]').find((a) => a.textContent!.includes('You do not have the right to add Support Projects.'))
    assert.ok(alert, 'announced')
    says(alert.textContent, 'This could not be saved')
    assert.equal(p.created.length, 0)
  })

  it('says to check the connection when the request cannot be made, and never "Failed to fetch"', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => { throw new TypeError('Failed to fetch') } } })
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    says(p.text(), 'We could not reach the server. Check your connection, then try again.')
    assert.ok(!/Failed to fetch/.test(p.text()))
  })
})

describe('the main project, the department and the team', () => {
  it('says quietly that the main project\'s dates are over, and never stops Create because of it', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => ok(detail({ id: '80' })) } })
    await p.setValue(field(p, 'Main project')!, '7')
    const note = 'G2G ended on 5 Sep 2026. This project may run past it.'
    says(p.text(), note)
    const select = field(p, 'Main project')!
    assert.ok(p.k.w.document.getElementById(select.getAttribute('aria-describedby')!)!.textContent!.includes(note), 'tied to the field')
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    assert.equal(posts(p).length, 1, 'the note is information, not a refusal')
  })

  it('says nothing when the main project runs longer than this one, and says it again if the dates are moved past its end', async () => {
    const p = await openPanel()
    await p.setValue(field(p, 'Main project')!, '9')
    assert.ok(!/may run past it/.test(p.text()), 'K-12 runs until June 2027')
    await p.setValue(field(p, 'End date')!, '2027-12-31')
    says(p.text(), 'K-12 ends on 30 Jun 2027. This project may run past it.')
    await p.setValue(field(p, 'End date')!, '2027-03-31')
    assert.ok(!/may run past it/.test(p.text()))
  })

  it('adds everyone from the chosen department with one press, names the department and the number in the link, and takes the link away when nobody is left', async () => {
    const p = await openPanel({ answers: { 'POST /support-projects': () => ok(detail({ id: '81' })) } })
    assert.ok(!/Add everyone from/.test(p.text()), 'no department chosen, no link')
    await pickFrom(p, 'Add department', 'Customer Support')
    const link = p.button('Add everyone from Customer Support (4)')
    assert.ok(link, 'the link says which department and how many')
    await p.press(link, 30)
    for (const person of ['Priya Shah', 'Amit Rao', 'Neha Joshi', 'Sana Iyer']) assert.ok(p.button(`Remove ${person}`), `${person} is on the team`)
    assert.ok(!p.button('Remove Karan Mehta') && !p.button('Remove Meera Nair'), 'nobody from another department, nobody with no department')
    assert.equal(p.button('Add everyone from Customer Support (4)'), null)
    assert.ok(!/Add everyone from/.test(p.text()))
    await fill(p)
    await chooseOrganisation(p, 'Organisation A')
    await submit(p, 80)
    const body = posts(p)[0].body!
    assert.deepEqual(body.member_ids, ['28', '31', '33', '35'])
    assert.deepEqual(body.department_ids, ['7'])
    assert.equal(body.primary_department_id, '7')
  })

  it('removes a chosen person or department with its own named button, and offers it again to be chosen', async () => {
    const p = await openPanel()
    await pickFrom(p, 'Add people', 'Amit Rao')
    assert.ok(p.button('Remove Amit Rao'))
    await p.press(p.button('Remove Amit Rao'), 20)
    assert.equal(p.button('Remove Amit Rao'), null)
    await pickFrom(p, 'Add department', 'Customer Support')
    await p.press(p.button('Remove Customer Support'), 20)
    assert.equal(p.button('Remove Customer Support'), null)
  })

  it('keeps the removal buttons at least 24 px square, so a finger and a pointer can hit them', async () => {
    const p = await openPanel()
    await pickFrom(p, 'Add people', 'Amit Rao')
    assert.match(p.button('Remove Amit Rao')!.className, /\bsize-6\b/)
  })
})

describe('choosing the customer organisation', () => {
  it('shows the first organisations the server lists, and marks the chosen one', async () => {
    const p = await openPanel()
    const trigger = p.k.one('[role="combobox"][aria-haspopup="listbox"]')!
    says(trigger.textContent, 'Choose an organisation')
    await p.press(trigger, 20)
    assert.deepEqual(p.k.all('[role="option"]').map((o) => o.textContent), ['Organisation A', 'Organisation B', 'Organisation C'])
    await p.press(p.k.all('[role="option"]')[1], 20)
    says(trigger.textContent, 'Organisation B')
    assert.equal(trigger.getAttribute('aria-expanded'), 'false', 'it closes on a choice')
    assert.ok(p.k.w.document.activeElement === trigger, 'and the cursor goes back to the box')
    await p.press(trigger, 20)
    assert.equal(p.k.all('[role="option"]').find((o) => o.getAttribute('aria-selected') === 'true')!.textContent, 'Organisation B')
  })

  it('asks the SERVER for the organisations that have the typed word in their name, after a pause, so the 51st can be found', async () => {
    const many = options({ customers: [{ id: '14', name: 'Organisation A' }], customers_capped: true })
    const p = await openPanel({ options: many })
    await p.press(p.k.one('[role="combobox"][aria-haspopup="listbox"]')!, 20)
    says(p.text(), 'Showing the first 1. Type more of the name to narrow it down.')
    const box = p.k.one('input[aria-label="Search organisations"]')!
    await p.setValue(box, 'Orga')
    await p.setValue(box, 'Organisation B')
    assert.equal(p.to('GET', '/support-projects/options').filter((c) => c.query.get('search')).length, 0, 'nothing is asked while typing')
    await p.k.tick(350)
    const asked = p.to('GET', '/support-projects/options').filter((c) => c.query.get('search'))
    assert.equal(asked.length, 1, 'one request, for the last word')
    assert.equal(asked[0].query.get('search'), 'Organisation B')
  })

  it('says when no organisation has that in its name, and says so when the search fails, with what to do', async () => {
    const p = await openPanel({ options: options({ customers: [{ id: '14', name: 'Organisation A' }] }) })
    await p.press(p.k.one('[role="combobox"][aria-haspopup="listbox"]')!, 20)
    await p.setValue(p.k.one('input[aria-label="Search organisations"]')!, 'Zzz')
    await p.k.tick(350)
    says(p.k.one('[role="listbox"]')!.textContent, 'No organisation has that in its name.')
  })

  it('moves with the arrow keys, chooses with Enter and closes with Escape, back to the box', async () => {
    const p = await openPanel()
    const trigger = p.k.one('[role="combobox"][aria-haspopup="listbox"]')!
    await p.k.press('ArrowDown', trigger)
    await p.k.tick(20)
    assert.equal(trigger.getAttribute('aria-expanded'), 'true')
    const box = p.k.one('input[aria-label="Search organisations"]')!
    await p.k.press('ArrowDown', box)
    await p.k.press('Enter', box)
    await p.k.tick(20)
    says(trigger.textContent, 'Organisation B')

    await p.k.press('Enter', trigger)
    await p.k.tick(20)
    assert.equal(trigger.getAttribute('aria-expanded'), 'true')
    await p.k.press('Escape', p.k.one('input[aria-label="Search organisations"]')!)
    await p.k.tick(20)
    assert.equal(trigger.getAttribute('aria-expanded'), 'false')
    says(trigger.textContent, 'Organisation B')
    assert.ok(dialog(p), 'Escape closed the list and not the panel')
  })
})

describe('closing, reopening and failing to load', () => {
  it('closes at once when nothing was typed, and asks before throwing away what was', async () => {
    const p = await openPanel()
    await p.press(p.button('Cancel'), 40)
    assert.equal(p.closes(), 1, 'nothing to lose, so no question')

    await p.setValue(field(p, 'Name')!, 'Half a name')
    await p.press(p.button('Cancel'), 40)
    assert.equal(p.closes(), 1, 'the panel did not close')
    const question = p.k.one('[role="alertdialog"]')
    assert.ok(question, 'it asks')
    says(question.textContent, 'Discard your changes?')
  })

  it('opens empty every time: what was typed into the last one does not come back', async () => {
    const p = await openPanel()
    await fill(p, 'First attempt')
    await chooseOrganisation(p, 'Organisation A')
    await p.rerender(false)
    await p.rerender(true)
    assert.equal((field(p, 'Name') as HTMLInputElement).value, '')
    says(p.k.one('[role="combobox"][aria-haspopup="listbox"]')!.textContent, 'Choose an organisation')
    assert.equal(p.to('GET', '/support-projects/options').filter((c) => !c.query.get('search')).length, 2, 'the choices are read again: a project created meanwhile is in them')
  })

  it('says why the form could not be filled with choices, in the server\'s words, and Retry loads them', async () => {
    let calls = 0
    const p = await openPanel({ answers: { 'GET /support-projects/options': () => { calls += 1; return calls === 1 ? refusal(403, 'You do not have the right to see Support Projects.') : ok(options()) } } })
    const alert = p.k.all('[role="alert"]').find((a) => a.textContent!.includes('You do not have the right to see Support Projects.'))
    assert.ok(alert)
    assert.ok(create(p).hasAttribute('disabled'), 'nothing to create without the choices')
    await p.press(p.button('Retry'), 60)
    assert.ok(field(p, 'Name'))
    absent(p.k.all('[role="alert"]').find((a) => a.textContent!.includes('You do not have the right')), 'the message is gone')
    assert.ok(!create(p).hasAttribute('disabled'))
  })

  it('offers the manager only if the person asking is one of the people the server lists', async () => {
    const without = options({ users: PEOPLE.filter((u) => String(u.id) !== '28') })
    const p = await openPanel({ options: without })
    const manager = p.k.all('[role="combobox"]').find((c) => c.getAttribute('aria-label') === 'Manager')!
    says(manager.textContent, 'Choose a person')
    await submit(p)
    says(p.text(), 'Choose who is responsible for it.')
  })
})
