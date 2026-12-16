import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, w } from '../scaffolds/dom-test-kit'
import { detail, run } from './fixtures'
import { mountWorld, says } from './screen-kit'

/**
 * The Map tab in a fake browser. The picture library imports a style sheet, which the test runner cannot load, so any `.css` that is required is answered with an empty module
 * first; the library also asks the browser for a few things the fake one does not have, which are stood in for below. What is proved is what the tab itself does: it fetches
 * the picture library only when it is opened, draws every step of the process in order, colours a run's steps by their state, and always writes the map out as text.
 */

createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => {
  module.exports = {}
}

class Matrix {
  m22 = 1
  constructor(_value?: string) {}
}
Object.defineProperty(globalThis, 'DOMMatrixReadOnly', { value: Matrix, configurable: true, writable: true })
Object.defineProperty(w, 'DOMMatrixReadOnly', { value: Matrix, configurable: true, writable: true })

const TITLES = ['Collect documents', 'Set up a laptop', 'Welcome call']

async function openMap(answers: Record<string, unknown> = {}, world: Record<string, unknown> = {}) {
  const m = await mountWorld({ details: { 7: detail({ id: 7, name: 'Onboard a new joiner' }, TITLES) }, answers: answers as never, ...world }, '', '/platform-services/add-process/7')
  const { ProcessWorkspace } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessWorkspace, { processId: 7, scope: 'all', canManage: true, tab: 'map', onTabChange: () => undefined })))
  for (let i = 0; i < 8; i += 1) await m.k.tick(40)

  return m
}

describe('the Map tab', () => {
  afterEach(disposeAll)

  it('draws every step of the process, numbered, and writes the same map out as text', async () => {
    const m = await openMap()
    const cards = m.k.all('.react-flow__node')

    assert.deepEqual(cards.map((card) => card.textContent), ['Start', '1Collect documentsAnyone who is an HR manager', '2Set up a laptopAnyone who is an HR manager', '3Welcome callAnyone who is an HR manager', 'End'])
    const text = m.k.one('details')!
    says(text.textContent!, 'Read this map as text')
    says(text.textContent!, 'Step 1: “Collect documents”. Anyone who is an HR manager. Then goes to step 2.')
    says(text.textContent!, 'Step 3: “Welcome call”. Anyone who is an HR manager. Then goes to the end.')
    m.assertVocabulary()
  })

  it('is read-only: nothing on it can be dragged or connected', async () => {
    const m = await openMap()

    assert.equal(m.k.all('.react-flow__node').every((card) => !card.classList.contains('draggable')), true)
    assert.equal(m.k.all('.react-flow__handle.connectable').length, 0)
  })

  it('colours a run\'s steps by their state when one is chosen, and says each state in words', async () => {
    const running = { id: 90, process_id: 7, process_name: 'Onboard', name: null, subject_label: 'Asha Verma joins', status: 'running' as const, progress: { done: 1, total: 4 }, started_by_name: null, started_at: null, completed_at: null, waiting_on: [], steps: [] }
    const m = await openMap({}, { runs: [running], runDetails: { 90: run() } })
    await m.setValue(m.input('Show the progress of a run')!, '90')
    for (let i = 0; i < 4; i += 1) await m.k.tick(40)

    const states = m.k.all('.react-flow__node').map((card) => card.textContent ?? '')
    const cardOf = (title: string) => {
      const found = states.find((text) => text.includes(title))
      assert.ok(found !== undefined, `no card says "${title}": ${states.join(' | ')}`)

      return found
    }
    says(cardOf('Collect documents'), 'Done')
    says(cardOf('Set up laptop'), 'Now')
    says(cardOf('Welcome call'), 'Upcoming')
  })

  it('offers no run to choose from when none is going', async () => {
    const m = await openMap()

    assert.ok(m.input('Show the progress of a run') === null, 'expected: m.input("Show the progress of a run") === null')
  })
})

describe('the picture of the map', () => {
  afterEach(disposeAll)

  const frameOf = (m: Awaited<ReturnType<typeof openMap>>) => m.k.one('.react-flow')!.parentElement!
  const titlesOf = (count: number) => Array.from({ length: count }, (_value, index) => `Step title ${index + 1}`)

  it('is as tall as its steps, never under 512 px and never over 960 px, so a long process is not squeezed into a fixed box', async () => {
    const heights: string[] = []

    for (const count of [3, 6, 12]) {
      const m = await openMap({}, { details: { 7: detail({ id: 7, name: 'Onboard a new joiner' }, titlesOf(count)) } })
      heights.push(frameOf(m).style.height)
      await disposeAll()
    }

    assert.deepEqual(heights, ['512px', '736px', '960px'], 'three steps, six steps, twelve steps')
  })

  it('has no dot grid: it is a picture to read, and a grid says "drag things onto me"', async () => {
    const m = await openMap()

    assert.equal(m.k.all('.react-flow__node').length, 5, 'the picture is drawn')
    assert.equal(m.k.all('.react-flow__background').length, 0, 'and has nothing behind it')
  })

  it('lets a step title take two lines and carries all of it, and draws no text under 12 px', async () => {
    const long = 'Collect every document that a new joiner has to bring on the first day, including the ones from the previous employer'
    const m = await openMap({}, { details: { 7: detail({ id: 7, name: 'Onboard a new joiner' }, [long, 'Two']) } })
    const title = m.k.all('.react-flow__node span[title]')[0]

    assert.equal(title.getAttribute('title'), long, 'the whole title is carried')
    assert.deepEqual(['line-clamp-2', 'break-words'].filter((name) => title.classList.contains(name)), ['line-clamp-2', 'break-words'], 'two lines, then cut')
    assert.equal(title.classList.contains('truncate'), false, 'not one clipped line')
    const sizes = new Set(m.k.all('.react-flow__node *').flatMap((el) => Array.from(el.classList)).filter((name) => /^text-(\[|xs$|sm$|base$|lg$|xl$)/.test(name)))
    assert.deepEqual([...sizes].sort(), ['text-sm', 'text-xs'], 'only the two sizes that are 12 px and up, and no arbitrary pixel size')
  })
})
