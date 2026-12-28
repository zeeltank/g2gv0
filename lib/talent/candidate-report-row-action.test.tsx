/**
 * THE CANDIDATES ROW ACTION "REPORT" (Talent interviewer programme, wave 1, 26 Dec 2026): the real Recruitment screen on the Candidates tab, in the table view, with only `fetch` replaced.
 *
 * "Report" sits in the actions menu of every row, right after "View application", and opens the SAME candidate drawer on its Screening tab, where the hiring rounds and the shortlist decision are.
 * It is not a new tab of the Recruitment screen (that list is pinned) and not a second screen: a plain click on a row still opens the drawer on its first tab, also for the candidate whose
 * report was opened a moment before.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { mountScreen } from './recruitment-bulk-kit'

let active: Awaited<ReturnType<typeof mountScreen>> | null = null

afterEach(async () => {
  active?.screen.restore()
  active = null
  await disposeAll()
})

const KAVYA = 5101

const report = {
  pack_version: 1, audience: 'hr', generated_at: '2026-12-26T10:00:00+00:00',
  application: { id: KAVYA, name: 'Kavya Iyer', job_title: 'Mathematics Teacher', department: null, applied_on: '2026-12-01', stage: 'Applied' },
  assessment: {
    rounds_total: 1, complete: true,
    rounds: [{ round_no: 1, name: 'Maths paper', kind: 'simple', state: 'graded', band: 'meets', competencies: [], probes: [], percent: 55, pass_percent: 50, qualified: true, graded_at: '2026-12-22 10:05:00', awaiting: 0 }],
  },
  verdict: { value: null, label: 'No decision yet', reason: null, needs_decision: false, why: [] },
  interviews: [],
}

async function open() {
  const opened = await mountScreen({
    respond: (call) => {
      if (call.path.endsWith(`/talent/applications/${KAVYA}/report`)) return { status: 1, data: report }
      if (call.path.endsWith(`/talent/applications/${KAVYA}/assessment`)) return { status: 1, data: null }
      return undefined
    },
  })
  active = opened

  // the Candidates tab opens on the board; the row actions are in the table
  const toggle = opened.k.all('button').find((node) => opened.ui.textOf(node) === 'Table')
  assert.ok(toggle, 'the Table view is offered')
  await opened.k.click(toggle)
  await opened.k.tick(40)

  return opened
}

async function openMenu(opened: Awaited<ReturnType<typeof open>>, name: string) {
  const trigger = opened.k.all('button').find((node) => node.getAttribute('aria-label') === `Actions for ${name}`)
  assert.ok(trigger, `an actions button for ${name}`)
  await opened.k.act(async () => { trigger.dispatchEvent(new opened.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })) })
  await opened.k.tick(30)
}

const items = (opened: Awaited<ReturnType<typeof open>>) => opened.k.all('[role="menuitem"]').map((node) => opened.ui.textOf(node))
const reports = (opened: Awaited<ReturnType<typeof open>>) => opened.screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith(`/talent/applications/${KAVYA}/report`))
const pageText = (opened: Awaited<ReturnType<typeof open>>) => opened.ui.text()

describe('the Report row action', () => {
  it('is in the actions menu of a candidate right after "View application", and opens the drawer on the Screening tab with the hiring rounds', async () => {
    const opened = await open()

    await openMenu(opened, 'Kavya Iyer')
    const offered = items(opened)
    assert.ok(offered.includes('Report'), `the menu offers Report: ${offered.join(' | ')}`)
    assert.equal(offered.indexOf('Report'), offered.indexOf('View application') + 1, 'right after "View application"')

    await opened.k.click(opened.k.all('[role="menuitem"]').find((node) => opened.ui.textOf(node) === 'Report')!)
    await opened.k.tick(120)

    assert.ok(opened.k.all('[data-testid="candidate-report"]').length > 0, 'the report is in the drawer')
    assert.match(pageText(opened), /Hiring rounds/)
    assert.match(pageText(opened), /Test 1 of 1/)
    assert.match(pageText(opened), /Maths paper/)
    assert.match(pageText(opened), /Meets the bar/)
    assert.equal(reports(opened).length, 1, 'the report was read once')
  })

  it('does not change what a plain click does: the drawer opens on its first tab, with no report, also for the candidate whose report was just opened', async () => {
    const opened = await open()

    // a plain click on the row: the first tab, the Timeline
    const row = opened.k.all('tbody tr').find((node) => opened.ui.textOf(node).includes('Kavya Iyer'))
    assert.ok(row, 'the row of Kavya')
    await opened.k.click(row)
    await opened.k.tick(120)
    assert.doesNotMatch(pageText(opened), /Hiring rounds/, 'the Timeline tab, not the report')
    assert.equal(reports(opened).length, 0, 'nothing was asked of the report route')

    // close it, open her report, close it, and click the row again: still the first tab
    await opened.k.press('Escape')
    await opened.k.tick(250)
    await openMenu(opened, 'Kavya Iyer')
    await opened.k.click(opened.k.all('[role="menuitem"]').find((node) => opened.ui.textOf(node) === 'Report')!)
    await opened.k.tick(120)
    assert.match(pageText(opened), /Hiring rounds/)

    await opened.k.press('Escape')
    await opened.k.tick(250)
    await opened.k.click(opened.k.all('tbody tr').find((node) => opened.ui.textOf(node).includes('Kavya Iyer'))!)
    await opened.k.tick(120)
    assert.doesNotMatch(pageText(opened), /Hiring rounds/, 'a plain click forgets that the report was asked for')
  })

  it('does not add a tab to the Recruitment screen', async () => {
    const opened = await open()

    const tabs = opened.k.all('[role="tab"]').map((node) => opened.ui.textOf(node))
    assert.deepEqual(tabs.filter((tab) => /report/i.test(tab)), [], `no Report tab: ${tabs.join(' | ')}`)
  })
})
