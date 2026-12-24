import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll } from '../../../lib/scaffolds/dom-test-kit'
import { entry, mountHelp, text, type Mounted, type World } from './help-test-kit'

/**
 * The author's side: the Help section of the upload dialog, and the Help guide tab of a document's detail dialog, on the REAL components with only the network replaced.
 * They prove what is offered and what is sent; that the server accepts it is `HelpGuideApiTest` in hp_erp.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

async function setValue(m: Mounted, el: Element, value: string) {
  const proto = el.tagName === 'SELECT' ? m.k.w.HTMLSelectElement.prototype : m.k.w.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  await m.k.act(async () => { el.dispatchEvent(new m.k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
}

const select = (m: Mounted, label: string) => {
  const found = m.k.all('label').find((l) => text(l).startsWith(label))

  return m.k.w.document.getElementById(found?.getAttribute('for') ?? 'none') as HTMLSelectElement | null
}
const optionTexts = (el: HTMLSelectElement | null) => Array.from(el?.options ?? []).map((o) => text(o))
const writes = (m: Mounted) => m.calls.filter((c) => c.method !== 'GET' && c.path !== '/events')

async function mountSection(world: World = {}) {
  return mountHelp({ author: true, ...world }, {}, async (k) => {
    const { HelpPlacementSection } = await import('./help-placement-fields')
    const { EMPTY_PLACEMENT } = await import('./help-placement')

    // The section is controlled by the upload dialog; a small holder stands in for it.
    function Holder() {
      const [value, setValue] = k.React.useState<typeof EMPTY_PLACEMENT | null>(null)

      return k.h('div', null, k.h(HelpPlacementSection, { value, onChange: setValue }), k.h('output', { 'data-value': JSON.stringify(value) }))
    }

    return k.h(Holder, null)
  })
}

const held = (m: Mounted) => JSON.parse(m.k.one('output')?.getAttribute('data-value') ?? 'null') as null | { moduleLink: string; placeLink: string; contentType: string; summary: string; publishNow: boolean }

describe('the Help section of the upload dialog', () => {
  it('is one unticked line until it is ticked, so an ordinary upload shows nothing more', async () => {
    const m = await mountSection()

    assert.equal(m.k.all('input[type="checkbox"]').length, 1)
    assert.equal(m.k.all('select').length, 0)
    assert.equal(held(m), null)
  })

  it('ticking opens the fields in the order a person decides, starting from a published "How to"', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)

    assert.deepEqual(m.k.all('label').map((l) => text(l)).filter((t) => /^(Module|Screen|Kind of help|What can)/.test(t)), ['Module', 'Screen (optional)', 'Kind of help', 'What can the reader do?'])
    assert.equal(select(m, 'Kind of help')?.value, 'task')
    assert.equal(held(m)?.publishNow, true)
    assert.equal(held(m)?.moduleLink, '', 'no module is chosen for the person')
  })

  it('lays the fields out in rows, not a tall column: module and screen together, kind beside Publish now, the summary across both, one column on a phone', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)
    const grid = m.k.one('section > div.grid')!
    const cells = Array.from(grid.children) as HTMLElement[]

    assert.match(grid.className, /sm:grid-cols-2/, 'two columns from sm up; one below, which is a phone')
    assert.deepEqual(cells.map((cell) => text(cell.querySelector('label, span')).split(' ')[0]), ['Module', 'Screen', 'Kind', 'Publish', 'What'])
    assert.equal(cells.length, 5, 'five cells, three rows')
    assert.match(cells[4].className, /sm:col-span-2/, 'the one-line summary has the full width')
    assert.ok(cells[3].matches('label') && cells[3].querySelector('input[type="checkbox"]'), 'Publish now sits in the second row, beside the kind')
    assert.equal(m.k.all('section p').filter((p) => !p.className.includes('sr-only')).length, 0, 'no helper paragraphs under the fields')
  })

  it('keeps the helper texts to a few words each', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)
    const words = (t: string) => t.split(/\s+/).filter(Boolean).length
    const helpers = m.k.all('section span').filter((el) => el.querySelector('span') === null).map(text).filter((t) => /file name|draft if unticked/.test(t))

    assert.ok(helpers.length >= 2)
    for (const line of helpers) assert.ok(words(line) <= 12, line)
  })

  it('offers every module, including one that has no guide yet, and only then the screens inside the chosen one', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)

    assert.deepEqual(optionTexts(select(m, 'Module')), ['Choose a module', 'Task management', 'HRMS', 'Sales & Marketing'], 'Sales & Marketing has no guide and is still offered')
    assert.equal(select(m, 'Screen')?.disabled, true, 'a screen belongs to a module, so none is offered first')

    await setValue(m, select(m, 'Module')!, '/module/task-management')
    await m.k.tick(40)
    assert.equal(select(m, 'Screen')?.disabled, false)
    assert.deepEqual(optionTexts(select(m, 'Screen')), ['The whole module', 'My Tasks'])
  })

  it('clears the screen when the module changes, because the old screen belongs to the old module', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)
    await setValue(m, select(m, 'Module')!, '/module/task-management')
    await m.k.tick(40)
    await setValue(m, select(m, 'Screen')!, '/module/task-management/my-tasks')
    await m.k.tick(40)
    assert.equal(held(m)?.placeLink, '/module/task-management/my-tasks')

    await setValue(m, select(m, 'Module')!, '/module/hrit-solutions')
    await m.k.tick(40)
    assert.equal(held(m)?.placeLink, '')
  })

  it('counts the summary against its limit and stops at it', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(60)
    const box = m.k.one('input[name="help_summary"]') as HTMLInputElement
    await setValue(m, box, 'Apply for leave')
    await m.k.tick(30)

    assert.ok(m.k.bodyText().includes('15/140'))
    assert.equal(box.maxLength, 140)
  })

  it('unticking takes the placement away again', async () => {
    const m = await mountSection()
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(40)
    await m.k.click(m.k.one('input[type="checkbox"]')!)
    await m.k.tick(40)

    assert.equal(held(m), null)
    assert.equal(m.k.all('select').length, 0)
  })
})

async function mountPanel(world: World = {}, props: { documentId?: number; isPdf?: boolean } = {}) {
  return mountHelp({ author: true, ...world }, {}, async (k) => {
    const { HelpGuideDocumentPanel } = await import('./help-guide-document-panel')

    return k.h(HelpGuideDocumentPanel, { documentId: props.documentId ?? 101, isPdf: props.isPdf ?? true })
  })
}

const button = (m: Mounted, name: string) => m.k.all('button').find((b) => text(b) === name)

describe('the Help guide tab of a document', () => {
  const placed = entry(1, { title: 'Create a task', place_link: '/module/task-management/my-tasks', place_name: 'My Tasks', can_edit: true, summary: 'Create a task and assign it' })

  it('says a document that is not a PDF cannot be a guide, and offers nothing', async () => {
    const m = await mountPanel({ entries: [placed] }, { isPdf: false })

    assert.match(m.k.bodyText(), /Only a PDF can be a Help guide/)
    assert.equal(m.k.all('button').length, 0)
  })

  it('says a document is not a guide yet and offers to add it', async () => {
    const m = await mountPanel({ entries: [placed] }, { documentId: 555 })

    assert.match(m.k.bodyText(), /Not a Help guide yet/)
    assert.ok(button(m, 'Add to Help guide'))
  })

  it('lists where a guide is placed, whether it is published, and what the author can do about it', async () => {
    const m = await mountPanel({ entries: [placed] })

    assert.match(text(m.k.one('li')), /Task management › My Tasks/)
    assert.match(text(m.k.one('li')), /How to/)
    assert.match(text(m.k.one('li')), /Published/)
    assert.deepEqual(['Edit', 'Remove from Help guide', 'Add to another place'].map((name) => Boolean(button(m, name))), [true, true, true])
  })

  it('adds a placement for the document with the module, kind, summary and status the author chose', async () => {
    const m = await mountPanel({ entries: [] }, { documentId: 777 })
    await m.k.click(button(m, 'Add to Help guide')!)
    await m.k.tick(60)

    assert.equal(button(m, 'Add to Help guide')?.hasAttribute('disabled'), true, 'not until a module is chosen')
    await setValue(m, select(m, 'Module')!, '/module/hrit-solutions')
    await setValue(m, select(m, 'Kind of help')!, 'start_here')
    await setValue(m, m.k.one('input[name="help_summary"]')!, 'Find your way around HRMS')
    await m.k.click(m.k.all('input[type="checkbox"]').find((c) => c.closest('label')?.textContent?.includes('Publish now'))!)
    await m.k.tick(40)
    await m.k.click(button(m, 'Add to Help guide')!)
    for (let i = 0; i < 4; i += 1) await m.k.tick(50)

    const sent = writes(m)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].method, 'POST')
    assert.equal(sent[0].path, '/entries')
    assert.deepEqual(sent[0].body, { document_id: 777, module_link: '/module/hrit-solutions', place_link: null, content_type: 'start_here', summary: 'Find your way around HRMS', status: 'draft' })
    assert.match(m.k.bodyText(), /Saved as a draft/)
  })

  it('edits a placement in place, sending only the placement and never the document', async () => {
    const m = await mountPanel({ entries: [{ ...placed }] })
    await m.k.click(button(m, 'Edit')!)
    await m.k.tick(60)
    await setValue(m, select(m, 'Kind of help')!, 'reference')
    await m.k.tick(30)
    await m.k.click(button(m, 'Save')!)
    for (let i = 0; i < 4; i += 1) await m.k.tick(50)

    const sent = writes(m)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].method, 'PUT')
    assert.equal(sent[0].path, '/entries/1')
    assert.equal(sent[0].body?.content_type, 'reference')
    assert.equal('document_id' in (sent[0].body ?? {}), false)
  })

  it('asks before it removes a placement, says the document stays, and removes only when told to', async () => {
    const m = await mountPanel({ entries: [{ ...placed }] })
    await m.k.click(button(m, 'Remove from Help guide')!)
    await m.k.tick(40)

    assert.match(m.k.bodyText(), /The document stays in the library/)
    assert.equal(writes(m).length, 0, 'asking is not removing')

    await m.k.click(button(m, 'Keep it')!)
    await m.k.tick(40)
    assert.equal(writes(m).length, 0)

    await m.k.click(button(m, 'Remove from Help guide')!)
    await m.k.tick(40)
    await m.k.click(button(m, 'Remove')!)
    for (let i = 0; i < 4; i += 1) await m.k.tick(50)

    assert.deepEqual(writes(m).map((c) => `${c.method} ${c.path}`), ['DELETE /entries/1'])
    assert.match(m.k.bodyText(), /Removed from the Help guide\. The document is still in the library\./)
  })

  it('shows another organisation\'s guide read-only: where it is placed, with no way to change it', async () => {
    const m = await mountPanel({ entries: [{ ...placed, can_edit: false }] })

    assert.match(text(m.k.one('li')), /Task management › My Tasks/)
    assert.equal(button(m, 'Edit'), undefined)
    assert.equal(button(m, 'Remove from Help guide'), undefined)
  })
})
