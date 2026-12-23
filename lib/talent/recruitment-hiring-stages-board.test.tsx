import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { fakeBulkBackend, mountScreen } from './recruitment-bulk-kit'
import { failure, type Call } from './my-talent-kit'
import { ROWS, kanbanOf, stagesAnswer } from './recruitment-hiring-stages-kit'

/**
 * The Recruitment board and the organisation's hiring stages (Master setup > Hiring stages), on the REAL screen (the real hooks, services, API client, board, table and filters), with
 * only `fetch` replaced by a stand-in that answers in the contract's shapes. Pinned: the board shows the organisation's word on each column, in the fixed order; the table, the
 * stage filter, the Move Stage menu and the two figures follow; a server that does not answer leaves today's words; and a card still cannot be dropped on Offer or Hired.
 *
 * The screen file (`recruitment-center.tsx`) is read to see whether it has been given the words yet: until it has, these tests are skipped and say why, and they switch on by
 * themselves when it has.
 */

const CENTER = path.join(process.cwd(), 'components', 'domain', 'talent', 'recruitment', 'recruitment-center.tsx')
const wired = readFileSync(CENTER, 'utf8').includes('pipelineStagesWith')
const SKIPPED = 'recruitment-center.tsx does not use the organisation’s stage words yet: apply the prepared change first'

let active: Awaited<ReturnType<typeof open>> | null = null

afterEach(async () => {
  active?.screen.restore()
  active = null
  await disposeAll()
})

/** The real screen, on the Candidates tab, with one application in each stored status; `stages` is what the server answers for the list of the seven stages. */
async function open(stages: unknown) {
  const backend = fakeBulkBackend({ applications: ROWS })
  const respond = (call: Call): unknown => {
    if (call.method === 'GET' && call.path.endsWith('/talent/hiring-stages')) return stages
    // The board's rows carry no stage of their own, so every card is put where its status says.
    if (call.method === 'GET' && call.path.endsWith('/candidate')) return kanbanOf(ROWS)

    return undefined
  }
  const opened = await mountScreen({ backend, respond, settle: 250 })
  active = opened

  return opened
}

type Opened = Awaited<ReturnType<typeof open>>

const columnsOf = (opened: Opened) => opened.k.all('div').filter((node) => node.className.includes('min-w-[200px]'))
const titles = (opened: Opened) => columnsOf(opened).map((column) => column.querySelector('.font-semibold')?.textContent?.trim())
const countsOf = (opened: Opened) => columnsOf(opened).map((column) => column.querySelector('.tabular-nums')?.textContent?.trim())

async function showTable(opened: Opened) {
  const toggle = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Table')
  assert.ok(toggle, 'the Table view is offered')
  await opened.k.click(toggle)
  await opened.k.tick(60)
}

async function dropOn(opened: Opened, cardName: string, columnTitle: string, id: string) {
  const card = opened.k.all('[draggable="true"]').find((node) => node.textContent?.includes(cardName))
  assert.ok(card, `the card "${cardName}" is drawn`)
  const column = columnsOf(opened).find((node) => node.querySelector('.font-semibold')?.textContent?.trim() === columnTitle)
  assert.ok(column, `the column "${columnTitle}" is drawn`)

  const data = new Map<string, string>([['text/recruitment-candidate-id', id]])
  const transfer = { setData: (key: string, value: string) => data.set(key, value), getData: (key: string) => data.get(key) ?? '', effectAllowed: 'move', dropEffect: 'move' }
  await opened.k.act(async () => {
    const drop = new opened.k.w.Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: transfer })
    column.dispatchEvent(drop)
  })
  await opened.k.tick(60)
}

const writes = (opened: Opened) => opened.screen.calls.filter((call) => call.method !== 'GET' && call.path.includes('/job-applications'))
const guarded = (name: string, run: () => Promise<void>) => it(name, { skip: wired ? false : SKIPPED }, run)

describe('the board shows the organisation’s words', () => {
  guarded('on its columns, in the fixed order, with the cards where the server’s list puts them', async () => {
    const opened = await open(stagesAnswer({ screened: 'Reviewed', offer: 'Proposal' }))
    assert.deepEqual(titles(opened), ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal', 'Hired'])
    assert.deepEqual(countsOf(opened), ['1', '2', '1', '1', '1', '2'], 'Pending Review; Under Review and Shortlisted; Assessment; Interview Scheduled; Offered; Hired and Completed')
    const reviewed = columnsOf(opened)[1].textContent ?? ''
    assert.ok(reviewed.includes('Under Review Row') && reviewed.includes('Shortlisted Row'), 'both screened applications are in the column that is now called Reviewed')
  })

  guarded('on the table: the badge, the stage filter, and the Move Stage menu', async () => {
    const opened = await open(stagesAnswer({ screened: 'Reviewed', offer: 'Proposal', hired: 'Joined', rejected: 'Declined' }))
    await showTable(opened)

    const row = (name: string) => opened.ui.textOf(opened.k.all('tbody tr').find((candidate) => opened.ui.textOf(candidate).includes(name)))
    assert.match(row('Shortlisted Row'), /Reviewed/)
    assert.doesNotMatch(row('Shortlisted Row'), /Screened/)
    assert.match(row('Offered Row'), /Proposal/)
    assert.match(row('Completed Row'), /Joined/)
    assert.match(row('Rejected Row'), /Declined/)
    assert.match(row('Pending Review Row'), /Applied/)

    assert.deepEqual(await opened.ui.optionsOf('Filter by stage'), ['Stage', 'Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal', 'Joined', 'Declined'])

    const trigger = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Move Stage')
    assert.ok(trigger, 'the Move Stage menu is there')
    // A menu opens on the press of the pointer, not on the click that follows it.
    await opened.k.act(async () => { trigger.dispatchEvent(new opened.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await opened.k.tick(40)
    const items = opened.k.all('[role="menuitem"]').map((item) => opened.ui.textOf(item))
    assert.deepEqual(items, ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal (made by an offer)', 'Joined (made by an offer)'])
  })

  guarded('in the two lines under the figures, which say what they always said while the word is the standard one', async () => {
    const standard = await open(stagesAnswer())
    assert.match(standard.ui.text(), /1 newly applied/)
    assert.match(standard.ui.text(), /1 interviewing/)
    standard.screen.restore()
    await disposeAll()

    const renamed = await open(stagesAnswer({ applied: 'New', interview: 'Meeting' }))
    assert.match(renamed.ui.text(), /1 in New/)
    assert.match(renamed.ui.text(), /1 in Meeting/)
    assert.doesNotMatch(renamed.ui.text(), /newly applied|interviewing/)
  })

  guarded('and its words follow a stage that is renamed without a card moving', async () => {
    const opened = await open(stagesAnswer({ assessment: 'Phone screen' }))
    assert.deepEqual(titles(opened), ['Applied', 'Screened', 'Phone screen', 'Interview', 'Offer', 'Hired'])
    assert.ok((columnsOf(opened)[2].textContent ?? '').includes('Assessment Row'))
  })
})

describe('a server that does not give the stages', () => {
  const kinds: Array<[string, unknown]> = [
    ['it does not know the route', undefined],
    ['it refuses', failure(403, 'You do not have permission to perform this action.')],
    ['it breaks', failure(500, 'Server error')],
    ['it answers with something that is not a list', { status: 1, data: { stages: 'soon' } }],
  ]

  for (const [what, stages] of kinds) {
    guarded(`keeps today’s words, today’s cards and today’s figures when ${what}`, async () => {
      const opened = await open(stages)
      assert.deepEqual(titles(opened), ['Applied', 'Screened', 'Assessment', 'Interview', 'Offer', 'Hired'])
      assert.deepEqual(countsOf(opened), ['1', '2', '1', '1', '1', '2'])
      assert.match(opened.ui.text(), /1 newly applied/)
      assert.match(opened.ui.text(), /1 interviewing/)
      await showTable(opened)
      assert.deepEqual(await opened.ui.optionsOf('Filter by stage'), ['Stage', 'Applied', 'Screened', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected'])
    })
  }
})

describe('a card is still not dropped on Offer or Hired, whatever the stages are called', () => {
  guarded('drops on the column that is now called Proposal: nothing is written, and the notice names the word', async () => {
    const opened = await open(stagesAnswer({ offer: 'Proposal' }))
    await dropOn(opened, 'Pending Review Row', 'Proposal', String(ROWS[0].id))

    assert.deepEqual(writes(opened), [], 'no status was written')
    assert.match(opened.ui.text(), /An offer is made, not dragged/)
    assert.match(opened.ui.text(), /the candidate moves to Proposal once it exists/)
    assert.doesNotMatch(opened.ui.text(), /moves to Offer once/)
  })

  guarded('drops on the column that is now called Joined: nothing is written, and the person is told where to go', async () => {
    const opened = await open(stagesAnswer({ hired: 'Joined' }))
    await dropOn(opened, 'Pending Review Row', 'Joined', String(ROWS[0].id))

    assert.deepEqual(writes(opened), [], 'no status was written')
    assert.match(opened.ui.text(), /A hire follows an accepted offer/)
  })

  guarded('says the same in the standard words when the server gives none', async () => {
    const opened = await open(undefined)
    await dropOn(opened, 'Pending Review Row', 'Offer', String(ROWS[0].id))

    assert.deepEqual(writes(opened), [])
    assert.match(opened.ui.text(), /An offer is made, not dragged/)
    assert.match(opened.ui.text(), /the candidate moves to Offer once it exists/)
  })

  guarded('and a move to a column that can be dropped on still writes the status it always wrote', async () => {
    const opened = await open(stagesAnswer({ screened: 'Reviewed' }))
    await dropOn(opened, 'Pending Review Row', 'Reviewed', String(ROWS[0].id))

    const sent = writes(opened)
    assert.equal(sent.length, 1, 'one status was written')
    assert.equal(sent[0].method, 'PUT')
    assert.ok(sent[0].path.endsWith(`/job-applications/${ROWS[0].id}`), sent[0].path)
    assert.equal((sent[0].body as { status?: string }).status, 'Shortlisted', 'Reviewed is the stage that has always written Shortlisted')
  })
})
