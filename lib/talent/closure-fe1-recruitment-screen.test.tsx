/**
 * THE RECRUITMENT SCREEN (24 Dec 2026, closure track FE-1: T-A38 and the interview status filter).
 *
 * The real Recruitment screen in a fake browser (lib/talent/recruitment-bulk-kit.ts), with only `fetch` replaced. The clock is held at 24 Dec 20:00 UTC, which is
 * 25 Dec 01:30 in India: on the calendar the highlighted "today" has to be the 25th, the viewer's own day, whatever zone the machine running the test is in
 * (it is set to India's here). And the Interviews tab may only offer the statuses the server can store.
 */
process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { mountScreen } from './recruitment-bulk-kit'

let active: Awaited<ReturnType<typeof mountScreen>> | null = null

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T20:00:00Z') })
})

afterEach(async () => {
  mock.timers.reset()
  active?.screen.restore()
  active = null
  await disposeAll()
})

async function open() {
  const opened = await mountScreen()
  active = opened
  return opened
}

describe('the interview calendar', () => {
  it('marks the viewer\'s own day as today: the 25th in India while UTC still says the 24th', async () => {
    const opened = await open()
    const toggle = opened.ui.button('Calendar')
    assert.ok(toggle, 'the Calendar view is offered')
    await opened.k.click(toggle)
    await opened.k.tick(60)

    const heading = opened.k.all('h3').find((node) => opened.ui.textOf(node) === 'Interview calendar')
    assert.ok(heading, 'the calendar is drawn')
    const calendar = heading.closest('div.rounded-lg')
    assert.ok(calendar, 'the calendar has a card around it')
    assert.match(opened.ui.textOf(calendar), /December 2026/)

    const marked = Array.from(calendar.querySelectorAll('div.rounded-full')).filter((node) => node.className.includes('bg-primary')).map((node) => opened.ui.textOf(node))
    assert.deepEqual(marked, ['25'], 'exactly one day is marked, and it is the 25th')
  })
})

describe('the Interviews tab', () => {
  // Changed on 24 Dec 2026 (finish run D2, FE-3a): until then the server could never store a Cancelled interview, so a filter for it would always have been empty ("Scheduled and
  // Completed only"). HR can now cancel one (POST /interview-schedules/{id}/cancel), so the word is offered. Nothing else about the list changed.
  it('filters by Scheduled, Completed and Cancelled: the three statuses the server can now store', async () => {
    const opened = await open()
    const tab = opened.k.all('[role="tab"]').find((node) => opened.ui.textOf(node) === 'Interviews')
    assert.ok(tab, 'the Interviews tab is drawn')
    await opened.k.click(tab)
    await opened.k.tick(60)

    assert.deepEqual(await opened.ui.optionsOf('Filter by status'), ['All statuses', 'Scheduled', 'Completed', 'Cancelled'])
  })
})
