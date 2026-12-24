import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The deadline-extension queue and the priority words. The real queue screen and the real task service client in the repo's fake browser; only the network is replaced. The server sends
 * each request with the stored key (`priority`) and the organisation's word for it (`priority_label`), and the filter list as `{value, label}` pairs beside the plain keys. What is
 * checked: the word is printed on the row and on the request's own page, the filter shows the word and asks the server by the KEY, and a server that sends no word is read as it always was.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

const request = (id: string, title: string, priority: string | null, label?: string | null) => ({
  id, task_id: `9${id}`, task_title: title, priority, ...(label !== undefined ? { priority_label: label } : {}), current_due_date: '2026-12-30', original_date: '2026-12-30',
  requested_date: '2027-01-05', days_requested: 6, overdue_at_request: false, nth: 1, age_days: 2, reason: 'Waiting for the supplier.', status: 'pending', requested_by: 'Priya Shah',
  requested_by_id: '5', assignee: 'Priya Shah', assignee_id: '5', department: 'Admin', decided_by: null, decided_by_id: null, decided_on: null, decision_remarks: null, created_at: '2026-12-20 10:00:00',
  can_decide: false, can_withdraw: false,
})

const SUMMARY = { pending: 2, oldest_pending_days: 2, approved: 0, rejected: 0, approval_rate: null, avg_decision_hours: null, repeat_extenders: 0, counts: { awaiting_me: 2, mine: 2, all: 2, decided: 0 } }

const queue = (rows: unknown[], filters: Record<string, unknown>) => (call: Call) => {
  if (call.method === 'GET' && call.path.endsWith('/task-management/deadline-extensions/queue')) {
    return {
      status: 1,
      message: 'ok',
      data: { requests: rows, pagination: { current_page: 1, last_page: 1, per_page: 25, total: rows.length }, summary: SUMMARY, scope: 'organisation', filters: { requesters: [], deciders: [], departments: [], ...filters } },
    }
  }

  return undefined
}

async function open(respond: (call: Call) => unknown) {
  const screen = await screenKit({ pathname: '/module/task-management', respond })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const { ExtensionRequestsView } = await import('../../components/domain/task/extensions/extension-requests-view')
  await screen.mount(screen.k.h(ExtensionRequestsView, { onOpenTask: () => {} } as never), 200)

  return screen
}

const RENAMED_ROWS = [request('1', 'Print the badges', 'Urgent', 'P1'), request('2', 'Count the chairs', 'Low', 'Whenever')]
const RENAMED_FILTERS = { priorities: ['Urgent', 'High', 'Medium', 'Low'], priority_options: [{ value: 'Urgent', label: 'P1' }, { value: 'High', label: 'High' }, { value: 'Medium', label: 'Medium' }, { value: 'Low', label: 'Whenever' }] }

const priorityFilter = (screen: Awaited<ReturnType<typeof open>>) => {
  const label = screen.k.all('label').find((element) => /^Priority/.test(textOf(element)))
  assert.ok(label, 'the Priority filter is drawn')

  return label.querySelector('select') as HTMLSelectElement
}

describe('the extension queue after a rename', () => {
  it('prints the word on each request', async () => {
    const screen = await open(queue(RENAMED_ROWS, RENAMED_FILTERS))
    const text = screen.k.bodyText()

    assert.match(text, /Print the badges/)
    const cells = screen.k.all('td p.text-xs').map(textOf)
    assert.ok(cells.includes('P1'), 'the Urgent request says P1')
    assert.ok(cells.includes('Whenever'), 'the Low request says Whenever')
    assert.ok(!cells.includes('Urgent') && !cells.includes('Low'), 'the stored words are not printed')
  })

  it('shows the words in the filter and holds the keys as its values', async () => {
    const screen = await open(queue(RENAMED_ROWS, RENAMED_FILTERS))
    const options = Array.from(priorityFilter(screen).querySelectorAll('option')) as HTMLOptionElement[]

    assert.deepEqual(options.map(textOf), ['Any', 'P1', 'High', 'Medium', 'Whenever'])
    assert.deepEqual(options.map((entry) => entry.value), ['', 'Urgent', 'High', 'Medium', 'Low'])
  })

  it('asks the server for the KEY of the word that was chosen, and keeps the key in the page address', async () => {
    const screen = await open(queue(RENAMED_ROWS, RENAMED_FILTERS))
    await choose(screen.k, priorityFilter(screen), 'Urgent')
    await screen.k.tick(120)

    const asked = screen.to('/task-management/deadline-extensions/queue').at(-1)
    assert.equal(asked?.query.get('priority'), 'Urgent')
    assert.equal(new URL(screen.k.w.location.href).searchParams.get('x_priority'), 'Urgent', 'the page address keeps the key')
  })

  it('opens a request with the word in its details', async () => {
    const screen = await open(queue(RENAMED_ROWS, RENAMED_FILTERS))
    const details = screen.k.all('button').find((button) => button.getAttribute('aria-label') === 'Details of Print the badges')
    assert.ok(details, 'the request has its details button')
    await screen.k.click(details)
    await screen.k.tick(80)

    const priority = screen.k.all('dt').find((term) => textOf(term) === 'Priority')
    assert.equal(textOf(priority?.nextElementSibling), 'P1')
  })
})

describe('the sentence that says which filters are on', () => {
  const names = { department: (id: string) => id, requester: (id: string) => id, decider: (id: string) => id }

  it('says the organisation’s word for the priority that is filtered, and the key as it is without a word', async () => {
    const { presetFor, describeFilters } = await import('../../components/domain/task/extensions/extension-filter-state')
    const filters = { ...presetFor('all'), priority: 'Urgent' }

    assert.deepEqual(describeFilters(filters, { ...names, priority: (key) => (key === 'Urgent' ? 'P1' : key) }), ['priority P1'])
    assert.deepEqual(describeFilters(filters, names), ['priority Urgent'])
  })
})

describe('the extension queue with a server that sends no words', () => {
  it('prints the stored word and lists the keys in the filter, as it always did', async () => {
    const screen = await open(queue([request('1', 'Print the badges', 'Urgent')], { priorities: ['Urgent', 'High', 'Medium', 'Low'] }))
    const options = Array.from(priorityFilter(screen).querySelectorAll('option')) as HTMLOptionElement[]

    assert.deepEqual(options.map(textOf), ['Any', 'Urgent', 'High', 'Medium', 'Low'])
    assert.ok(screen.k.all('td p.text-xs').map(textOf).includes('Urgent'))
  })

  it('prints a request with no priority as it did: no line at all', async () => {
    const screen = await open(queue([request('1', 'Print the badges', null)], { priorities: ['Urgent'] }))
    assert.equal(screen.k.all('td p.text-xs').map(textOf).filter((line) => line === 'Urgent' || line === 'null').length, 0)
  })
})
