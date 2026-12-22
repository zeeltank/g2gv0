import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, JOB_CREATOR, NOT_ALLOWED, RAVI, fakeBulkBackend, mountScreen } from './recruitment-bulk-kit'
import { failure } from './my-talent-kit'

/**
 * The bulk bar on the REAL Recruitment screen (the real hooks, services, API client, table, filters, board, panel and the three dialogs), with only `fetch`
 * replaced by a stand-in that answers in the contract's shapes. Pinned: the three buttons work only with something ticked; the recruiter and the tags show in the
 * table, on the board and in the panel; a success asks the list again; the filters by recruiter and by tag; and a server that has not been given the fields.
 */

let active: Awaited<ReturnType<typeof open>> | null = null

afterEach(async () => {
  active?.screen.restore()
  active = null
  await disposeAll()
})

async function open(options: Parameters<typeof mountScreen>[0] = {}) {
  const opened = await mountScreen(options)
  active = opened
  return opened
}

type Opened = Awaited<ReturnType<typeof open>>

async function showTable(opened: Opened) {
  const toggle = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Table')
  assert.ok(toggle, 'the Table view is offered')
  await opened.k.click(toggle)
  await opened.k.tick(40)
}

const tick = async (opened: Opened, name: string) => {
  const box = opened.k.one(`input[aria-label="${name}"]`)
  assert.ok(box, `a box "${name}"`)
  await opened.k.click(box)
  await opened.k.tick(20)
}
const rowOf = (opened: Opened, name: string) => opened.k.all('tbody tr').find((row) => opened.ui.textOf(row).includes(name))
const bar = ['Assign Recruiter', 'Send Email', 'Add Tag'] as const
const barButton = (opened: Opened, label: string) => opened.k.all('button').find((button) => opened.ui.textOf(button) === label)
const listLoads = (opened: Opened) => opened.screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/job-applications')).length

describe('the three buttons', () => {
  it('are off while nothing is ticked, and say why; on when something is; off again when it is unticked', async () => {
    const opened = await open()
    await showTable(opened)

    for (const label of bar) {
      const button = barButton(opened, label)
      assert.ok(button, `"${label}" is on the screen`)
      assert.equal(button.hasAttribute('disabled'), true, `${label} is off with nothing ticked`)
      assert.equal(button.getAttribute('title'), 'Tick one or more candidates first.')
    }
    assert.match(opened.ui.text(), /0 selected/)

    await tick(opened, 'Select Kavya Iyer')
    assert.match(opened.ui.text(), /1 selected/)
    for (const label of bar) assert.equal(barButton(opened, label)?.hasAttribute('disabled'), false, `${label} is on with one ticked`)

    await tick(opened, 'Select Kavya Iyer')
    for (const label of bar) assert.equal(barButton(opened, label)?.hasAttribute('disabled'), true, `${label} is off again`)
  })

  it('"Select all on this page" ticks everyone, and the dialog names how many', async () => {
    const opened = await open()
    await showTable(opened)
    await tick(opened, 'Select all candidates on this page')
    assert.match(opened.ui.text(), /3 selected/)
    await opened.ui.press('Send Email')
    assert.match(opened.ui.text(), /This will go to 3 candidates\./)
  })
})

describe('what the screen shows', () => {
  it('the table shows the assigned recruiter and the tags; a candidate with none shows a dash, and never an id', async () => {
    const opened = await open()
    await showTable(opened)

    const ravi = opened.ui.textOf(rowOf(opened, 'Ravi Menon'))
    assert.match(ravi, /Asha Rao/)
    assert.ok(!ravi.includes('7041'))

    const kavya = opened.ui.textOf(rowOf(opened, 'Kavya Iyer'))
    assert.match(kavya, /Strong fit/)
    assert.match(kavya, /Hold/)
    assert.ok(!kavya.includes(JOB_CREATOR.name), 'nobody is assigned, and the job\'s creator is not shown in their place')
    assert.match(opened.ui.textOf(opened.k.all('thead th').find((cell) => opened.ui.textOf(cell) === 'Tags')), /Tags/)
  })

  it('the board card says who the candidate is assigned to and shows the tags, and nothing for a candidate with neither', async () => {
    const opened = await open()
    const cards = opened.k.all('[draggable="true"]')
    const card = (name: string) => opened.ui.textOf(cards.find((node) => node.textContent?.includes(name)))
    assert.match(card('Ravi Menon'), /Recruiter: Asha Rao/)
    assert.match(card('Kavya Iyer'), /Strong fit/)
    assert.doesNotMatch(card('Kavya Iyer'), /Recruiter:/)
    assert.doesNotMatch(card('Ravi Menon'), /Strong fit/)
  })

  it('the candidate panel has a Recruiter row and a Tags row', async () => {
    const opened = await open()
    await showTable(opened)
    const row = rowOf(opened, 'Kavya Iyer')!
    await opened.k.click(row)
    await opened.k.tick(100)
    const sheet = opened.k.one('[role="dialog"]')
    assert.ok(sheet, 'the panel is open')
    const text = opened.ui.textOf(sheet)
    assert.match(text, /Recruiter/)
    assert.match(text, /Tags/)
    assert.match(opened.ui.textOf(sheet.querySelector('ul[aria-label="Tags"]')), /Strong fit Hold/)
  })
})

describe('after a success the list is asked again', () => {
  it('Assign Recruiter: choose, confirm, and the new recruiter shows in the table without a reload', async () => {
    const opened = await open()
    await showTable(opened)
    const before = listLoads(opened)

    await tick(opened, 'Select Kavya Iyer')
    await tick(opened, 'Select Tara Joshi')
    await opened.ui.press('Assign Recruiter')
    assert.match(opened.ui.text(), /2 candidates selected\./)
    await opened.ui.choose('Recruiter', 'Meera Shah (HR Manager)')
    await opened.ui.press('Assign recruiter')
    assert.match(opened.ui.textOf(opened.ui.alertDialog()), /Assign Meera Shah to 2 candidates\?/)
    await opened.ui.pressInAlert('Assign recruiter', 200)

    const sent = opened.screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/bulk/recruiter'))
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, { application_ids: [5101, 5103], recruiter_id: 7042 })
    assert.equal(listLoads(opened) > before, true, 'the list was asked again')

    await opened.ui.press('Close')
    await opened.k.tick(100)
    assert.match(opened.ui.textOf(rowOf(opened, 'Kavya Iyer')), /Meera Shah/)
    assert.match(opened.ui.textOf(rowOf(opened, 'Tara Joshi')), /Meera Shah/)
    assert.match(opened.ui.textOf(rowOf(opened, 'Ravi Menon')), /Asha Rao/, 'the one not ticked is as it was')
  })

  it('Add Tag: a tag typed and applied shows in the table; a tag removed is gone', async () => {
    const opened = await open()
    await showTable(opened)
    const before = listLoads(opened)

    await tick(opened, 'Select Kavya Iyer')
    await opened.ui.press('Add Tag')
    const box = opened.ui.labelled('Add a tag') as HTMLInputElement
    await opened.ui.type(box, 'Referral')
    await opened.ui.press('Add')
    const hold = opened.k.all('button').find((button) => opened.ui.textOf(button).startsWith('Hold (1 of 1)'))
    assert.ok(hold)
    await opened.k.click(hold)
    await opened.ui.press('Apply tags', 200)

    const sent = opened.screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/bulk/tags'))
    assert.deepEqual(sent[0].body, { application_ids: [5101], add: ['Referral'], remove: ['Hold'] })
    assert.equal(listLoads(opened) > before, true, 'the list was asked again')

    await opened.ui.press('Close')
    await opened.k.tick(100)
    const kavya = opened.ui.textOf(rowOf(opened, 'Kavya Iyer'))
    assert.match(kavya, /Referral/)
    assert.doesNotMatch(kavya, /Hold/)
    assert.match(kavya, /Strong fit/, 'the tag that was not removed stays')
  })

  it('Send Email: lists every candidate, and does NOT ask the list again (nothing on it changed)', async () => {
    const opened = await open()
    await showTable(opened)
    await tick(opened, 'Select Kavya Iyer')
    await tick(opened, 'Select Ravi Menon')
    const before = listLoads(opened)

    await opened.ui.press('Send Email')
    await opened.ui.type(opened.ui.labelled('Subject') as HTMLInputElement, 'Next steps')
    await opened.ui.type(opened.ui.labelled('Message') as HTMLTextAreaElement, 'Hello {candidate_name}.')
    await opened.ui.press('Review and send')
    await opened.ui.pressInAlert('Send e-mail', 150)

    assert.match(opened.ui.text(), /Sent to 2 of 2 candidates\./)
    assert.equal(listLoads(opened), before)
    assert.equal(opened.backend.state.mails.length, 2)
  })

  it('a refused write (403) does not reload the list and says so', async () => {
    const opened = await open({ respond: (call) => (call.method === 'POST' && call.path.includes('/bulk/') ? failure(403, NOT_ALLOWED) : undefined) })
    await showTable(opened)
    await tick(opened, 'Select Kavya Iyer')
    await opened.ui.press('Add Tag')
    await opened.ui.type(opened.ui.labelled('Add a tag') as HTMLInputElement, 'Referral')
    await opened.ui.press('Add')
    const before = listLoads(opened)
    await opened.ui.press('Apply tags', 150)
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'You do not have permission to change tags.'))
    assert.equal(listLoads(opened), before)
  })
})

describe('the filters', () => {
  it('by tag: the tags on the screen, one each; choosing one narrows the table', async () => {
    const opened = await open()
    await showTable(opened)
    assert.deepEqual(await opened.ui.optionsOf('Filter by tag'), ['Tag', 'Hold', 'Strong fit'])

    await opened.ui.choose('Filter by tag', 'Hold')
    assert.ok(rowOf(opened, 'Kavya Iyer'))
    absent(rowOf(opened, 'Ravi Menon'))
    absent(rowOf(opened, 'Tara Joshi'))

    await opened.ui.choose('Filter by tag', 'Strong fit')
    assert.ok(rowOf(opened, 'Kavya Iyer'))
    assert.ok(rowOf(opened, 'Tara Joshi'))
    absent(rowOf(opened, 'Ravi Menon'))
    assert.ok(opened.ui.button('Clear 1 filter'), 'it counts as a filter, and Clear takes it off')
    await opened.ui.press('Clear 1 filter')
    assert.ok(rowOf(opened, 'Ravi Menon'))
  })

  it('by recruiter: the people assigned, and "No recruiter"; changing the filter drops the ticks', async () => {
    const opened = await open()
    await showTable(opened)
    assert.deepEqual(await opened.ui.optionsOf('Filter by recruiter'), ['Recruiter', 'Asha Rao', 'No recruiter'])

    await tick(opened, 'Select Ravi Menon')
    assert.match(opened.ui.text(), /1 selected/)
    await opened.ui.choose('Filter by recruiter', 'No recruiter')
    assert.ok(rowOf(opened, 'Kavya Iyer'))
    assert.ok(rowOf(opened, 'Tara Joshi'))
    absent(rowOf(opened, 'Ravi Menon'))
    assert.match(opened.ui.text(), /0 selected/, 'a hidden row is never still ticked')

    await opened.ui.choose('Filter by recruiter', 'Asha Rao')
    assert.ok(rowOf(opened, 'Ravi Menon'))
    absent(rowOf(opened, 'Kavya Iyer'))
  })

  it('"No recruiter" is not offered when everyone has one', async () => {
    const opened = await open({ backend: fakeBulkBackend({ applications: [RAVI] }) })
    await showTable(opened)
    assert.deepEqual(await opened.ui.optionsOf('Filter by recruiter'), ['Recruiter', 'Asha Rao'])
  })
})

describe('a server that has not been given the recruiter and tags fields', () => {
  it('still draws everything: no tags, no crash, the old guess (the job\'s creator) for the recruiter, and the buttons work', async () => {
    const opened = await open({ backend: fakeBulkBackend({ withFields: false }) })
    await showTable(opened)

    assert.ok(rowOf(opened, 'Kavya Iyer'))
    assert.match(opened.ui.textOf(rowOf(opened, 'Kavya Iyer')), new RegExp(JOB_CREATOR.name), 'the screen keeps its older guess where the server says nothing')
    assert.doesNotMatch(opened.ui.textOf(rowOf(opened, 'Kavya Iyer')), /Strong fit/)
    assert.deepEqual(await opened.ui.optionsOf('Filter by tag'), ['Tag'])

    await tick(opened, 'Select Kavya Iyer')
    assert.equal(barButton(opened, 'Add Tag')?.hasAttribute('disabled'), false)
  })

  it('and when the server answers for itself, a null recruiter is "nobody", not the job\'s creator', async () => {
    const opened = await open()
    await showTable(opened)
    assert.doesNotMatch(opened.ui.textOf(rowOf(opened, 'Tara Joshi')), new RegExp(JOB_CREATOR.name))
  })
})
