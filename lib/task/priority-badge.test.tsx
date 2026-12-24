import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The priority pill and the one lookup behind it. Eight screens print a priority through `PriorityBadge`; it prints the organisation's word for the stored key, in the colour of the key.
 * The pill, the provider that holds the list for a page, and the gate that reads the list once for a page that has none are the real components in the repo's fake browser.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

const row = (name: string, sort_order: number, over: Record<string, unknown> = {}) => ({ id: null, name, sort_order, sla_hours: null, color: null, is_system: true, active: true, ...over })

const RENAMED = [row('Urgent', 5, { label: 'P1' }), row('High', 10, { label: 'High' }), row('Medium', 20, { label: 'Medium' }), row('Low', 30, { label: 'Whenever' })]
const STANDARD = [row('Urgent', 5), row('High', 10), row('Medium', 20), row('Low', 30)]

async function show(respond: (call: Call) => unknown, build: (modules: { h: (...args: never[]) => unknown; Badge: unknown; Provider: unknown; Gate: unknown }) => unknown) {
  const screen = await screenKit({ pathname: '/module/task-management', respond })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const { PriorityBadge } = await import('../../components/domain/task/priority-badge')
  const { PriorityLabelsProvider, PriorityLabelsGate } = await import('../../components/domain/task/priority-labels')
  await screen.mount(build({ h: screen.k.h as never, Badge: PriorityBadge, Provider: PriorityLabelsProvider, Gate: PriorityLabelsGate }) as never, 120)

  return screen
}

const none = () => undefined
const pills = (screen: Awaited<ReturnType<typeof show>>) => screen.k.all('span.rounded-full')

describe('the priority pill', () => {
  it('prints the stored word, in its colour, when nothing renames it', async () => {
    const screen = await show(none, ({ h, Badge }) => (h as (...a: unknown[]) => unknown)('div', null, (h as (...a: unknown[]) => unknown)(Badge, { priority: 'Urgent' })))
    assert.deepEqual(pills(screen).map(textOf), ['Urgent'])
    assert.match(pills(screen)[0].className, /border-purple-800/)
  })

  it('prints the organisation’s word for a renamed level and keeps the level’s colour', async () => {
    const screen = await show(none, ({ h, Badge, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Badge, { priority: 'Urgent' }), make(Badge, { priority: 'urgent' }), make(Badge, { priority: 'Low' }), make(Badge, { priority: 'High' }))
    })

    assert.deepEqual(pills(screen).map(textOf), ['P1', 'P1', 'Whenever', 'High'], 'the key is found in any capitals')
    assert.match(pills(screen)[0].className, /border-purple-800/, 'P1 is Urgent’s purple, not a neutral pill')
    assert.match(pills(screen)[2].className, /border-success/, 'Whenever is Low’s green')
    assert.match(pills(screen)[3].className, /border-destructive/)
  })

  it('prints a word nobody has renamed, and a word it does not know, as it was stored, in grey', async () => {
    const screen = await show(none, ({ h, Badge, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Badge, { priority: 'Mystery' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['Mystery'])
    assert.match(pills(screen)[0].className, /bg-muted/)
  })

  it('draws a dash for no priority', async () => {
    const screen = await show(none, ({ h, Badge, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Badge, { priority: null }), make(Badge, {}))
    })
    assert.equal(pills(screen).length, 0)
    assert.deepEqual(screen.k.all('span.text-muted-foreground').map(textOf), ['—', '—'])
  })

  it('prints the word it is told to for another list (a support ticket’s own words), whatever the tasks are called', async () => {
    const screen = await show(none, ({ h, Badge, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Badge, { priority: 'Urgent', label: 'Urgent' }), make(Badge, { priority: 'Normal', label: 'Normal' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['Urgent', 'Normal'])
  })

  it('uses the nearest list, so a part of a page can say its own words', async () => {
    const screen = await show(none, ({ h, Badge, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Provider, { options: [row('Urgent', 5, { label: 'S1' })] }, make(Badge, { priority: 'Urgent' })), make(Badge, { priority: 'Urgent' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['S1', 'P1'])
  })
})

describe('a page that is not given the list', () => {
  const served = (rows: unknown) => (call: Call) => (call.method === 'GET' && call.path.endsWith('/task-management/priorities') ? { status: 1, message: 'ok', data: { priorities: rows } } : undefined)

  it('reads the organisation’s list once and prints the words', async () => {
    const screen = await show(served(RENAMED), ({ h, Badge, Gate }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Gate, null, make(Badge, { priority: 'Urgent' }), make(Badge, { priority: 'Low' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['P1', 'Whenever'])
    assert.equal(screen.to('/task-management/priorities').length, 1, 'one read for the whole page')
  })

  it('prints the standard words when nothing is renamed', async () => {
    const screen = await show(served(STANDARD), ({ h, Badge, Gate }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Gate, null, make(Badge, { priority: 'Urgent' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['Urgent'])
  })

  it('does not read it again when the page above has already given it', async () => {
    const screen = await show(served(STANDARD), ({ h, Badge, Gate, Provider }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Provider, { options: RENAMED }, make(Gate, null, make(Badge, { priority: 'Urgent' })))
    })
    assert.deepEqual(pills(screen).map(textOf), ['P1'], 'the page’s own list is the one in force')
    assert.equal(screen.to('/task-management/priorities').length, 0)
  })

  it('prints the stored words, and nothing else changes, when the list cannot be read', async () => {
    const screen = await show((call) => (call.path.endsWith('/task-management/priorities') ? { __status: 500, status: 0, message: 'The server is busy.' } : undefined), ({ h, Badge, Gate }) => {
      const make = h as (...a: unknown[]) => unknown

      return make(Gate, null, make(Badge, { priority: 'Urgent' }))
    })
    assert.deepEqual(pills(screen).map(textOf), ['Urgent'])
  })
})
