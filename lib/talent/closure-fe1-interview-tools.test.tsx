/**
 * THE INTERVIEW PANELS AND FEEDBACK DRAWER (24 Dec 2026, closure track FE-1: T-A15, what was left of it).
 *
 * The real drawer in a fake browser, with the service calls replaced. A button that shows only a picture, a status filter and a search box must each have a name a
 * screen reader can say. Pinned: on the View Panels tab and the View Feedback tab, every button without words has an aria-label (and the panel's own buttons name
 * the panel, so a list of five says which one is being edited), every status filter has one, and every search box has one.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, like lib/talent-recruitment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { myTalentScreen } from './my-talent-kit'

let screen: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

const PANEL = { id: 9, panel_name: 'Senior Engineering Panel', status: 'available', description: 'Reviews senior hires.', available_interviewers: [], target_positions: '', schedules: [] }
const FEEDBACK = {
  id: 31, candidate_id: 5, job_id: 3, panel_id: 9, candidate_name: 'Meera Shah', job_title: 'Mathematics Teacher', panel_name: 'Senior Engineering Panel',
  status: 'submitted', recommendation: 'hire', evaluation_criteria: [{ name: 'Technical competency', score: 8 }, { name: 'Communication', score: 7 }],
  key_strengths: 'Clear', areas_of_concern: '', additional_comments: '',
}

async function openDrawer(mode: 'panels' | 'feedback', tab: string) {
  screen = await myTalentScreen({ role: 'hr_manager' })
  const { k } = screen
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { InterviewToolsDrawer } = require('../../components/domain/talent/recruitment/interview-tools-drawer') as typeof import('../../components/domain/talent/recruitment/interview-tools-drawer')
  mock.method(recruitmentService, 'getPanels', (async () => [PANEL]) as never)
  mock.method(recruitmentService, 'getInterviewers', (async () => []) as never)
  mock.method(recruitmentService, 'getFeedback', (async () => [FEEDBACK]) as never)

  await screen.mount(
    k.h(InterviewToolsDrawer, {
      open: true, mode, interviewId: null, jobs: [{ id: '3', title: 'Mathematics Teacher' }], candidates: [{ id: '5', name: 'Meera Shah' }], onClose: () => undefined, onSaved: () => undefined,
    } as never),
    80,
    'hr_manager',
  )
  const tabButton = k.all('[role="tab"]').find((node) => textOf(node) === tab)
  assert.ok(tabButton, `the ${tab} tab is drawn`)
  await k.click(tabButton)
  await settle(k, 6, 20)

  const dialog = k.one('[role="dialog"]')
  assert.ok(dialog, 'the drawer is open')
  const named = (node: Element) => (node.getAttribute('aria-label') ?? '').trim()
  return {
    k,
    dialog,
    /** Buttons that show a picture and no words. */
    pictureButtons: () => Array.from(dialog.querySelectorAll('button')).filter((node) => textOf(node) === '' && node.getAttribute('role') !== 'combobox'),
    filters: () => Array.from(dialog.querySelectorAll('button[role="combobox"]')),
    searchBoxes: () => Array.from(dialog.querySelectorAll('input')).filter((node) => (node.getAttribute('placeholder') ?? '').toLowerCase().startsWith('search')),
    named,
  }
}

describe('the View Panels tab', () => {
  it('names every picture-only button after the panel it acts on, and names its status filter and its search box', async () => {
    const d = await openDrawer('panels', 'View Panels')

    const pictures = d.pictureButtons()
    assert.ok(pictures.length >= 2, `the panel's Edit and Delete buttons are drawn (${pictures.length})`)
    assert.deepEqual(pictures.map((node) => d.named(node)), ['Edit panel Senior Engineering Panel', 'Delete panel Senior Engineering Panel'])

    assert.equal(d.filters().length, 1, 'one status filter')
    assert.equal(d.named(d.filters()[0]), 'Filter panels by status')
    assert.equal(d.searchBoxes().length, 1, 'one search box')
    assert.equal(d.named(d.searchBoxes()[0]), 'Search panels')
  })
})

describe('the View Feedback tab', () => {
  it('names every picture-only button, its status filter and its search box', async () => {
    const d = await openDrawer('feedback', 'View Feedback')

    const pictures = d.pictureButtons()
    assert.ok(pictures.length >= 2, `the feedback row's Edit and Delete buttons are drawn (${pictures.length})`)
    for (const node of pictures) assert.notEqual(d.named(node), '', 'a picture-only button has no name')

    assert.equal(d.filters().length, 1, 'one status filter')
    assert.equal(d.named(d.filters()[0]), 'Filter feedback by status')
    assert.equal(d.searchBoxes().length, 1, 'one search box')
    assert.equal(d.named(d.searchBoxes()[0]), 'Search feedback')
  })
})
