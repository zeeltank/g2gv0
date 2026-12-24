import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll } from '../../../lib/scaffolds/dom-test-kit'
import { entry, lists, mountHelp, posted, text, type Mounted, type World } from './help-test-kit'

/**
 * The Help panel that opens beside a screen (the strip's "Help guide" pill) and the Document Library's read-only "Help guides" entry, on the REAL components with only the
 * network replaced. They are the same panel asked two different questions: "what helps with THIS screen?" and "what is there?".
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const SCREEN = '/module/task-management/my-tasks'

const guides = [
  entry(1, { title: 'My Tasks tour', place_link: SCREEN, place_name: 'My Tasks', content_type: 'reference', content_type_label: 'Reference' }),
  entry(2, { title: 'Task management, start here', content_type: 'start_here', content_type_label: 'Start here' }),
  entry(3, { title: 'Create a task' }),
  ...[4, 5, 6, 7, 8, 9].map((id) => entry(id, { title: `Leave guide ${id}`, module_link: '/module/hrit-solutions', module_name: 'HRMS' })),
]

async function mountPill(world: World = {}, pathname = SCREEN) {
  return mountHelp({ entries: guides, ...world }, { pathname }, async (k) => {
    const { HelpGuidePill } = await import('./help-sheet')

    return k.h(HelpGuidePill, null)
  })
}

async function mountRail(world: World = {}) {
  return mountHelp({ entries: guides, ...world }, { pathname: '/documents' }, async (k) => {
    const { HelpGuidesRailItem } = await import('./help-sheet')

    return k.h('ul', null, k.h(HelpGuidesRailItem, null))
  })
}

const pill = (m: Mounted) => m.k.all('button').find((b) => text(b) === 'Help guide')
const panel = (m: Mounted) => m.k.one('[role="dialog"]')
const headings = (m: Mounted) => m.k.all('[role="dialog"] h3').map(text)
const titles = (m: Mounted) => m.k.all('[role="dialog"] ul button').map((b) => text(b.querySelector('span span')))

async function open(m: Mounted, button = pill(m)) {
  assert.ok(button, 'there is a button to press')
  await m.k.click(button)
  for (let i = 0; i < 3; i += 1) await m.k.tick(50)
}

describe('the Help guide pill in the strip', () => {
  it('is not drawn for a person without the Help guide right', async () => {
    const m = await mountPill({ helpAccess: false })

    assert.equal(pill(m), undefined)
  })

  it('asks for nothing until it is opened, then for the guides near THIS screen', async () => {
    const m = await mountPill()
    assert.equal(lists(m).length, 0, 'a pill that is never pressed costs no request')

    await open(m)

    assert.equal(lists(m).length, 1)
    assert.equal(lists(m)[0].query.get('path'), SCREEN)
    assert.equal(lists(m)[0].query.get('module_link'), null, 'it asks for everything and lets the screen decide what is near')
  })

  it('names the module in its title and lists "This screen", "This module", then "All help", each guide once, in that order', async () => {
    const m = await mountPill()
    await open(m)

    assert.equal(text(m.k.one('[role="dialog"] h2')), 'Help for Task management')
    assert.deepEqual(headings(m), ['This screen', 'This module', 'All help'])
    assert.deepEqual(titles(m).slice(0, 3), ['My Tasks tour', 'Task management, start here', 'Create a task'])
    assert.equal(titles(m).length, 3 + 5, '"All help" shows five and leaves the rest to "See all help"')
  })

  it('says when there is no guide for this very screen, and still shows the module\'s', async () => {
    const m = await mountPill({}, '/module/task-management/backlog')
    await open(m)

    assert.match(text(panel(m)), /No guide for this screen yet/)
    assert.deepEqual(headings(m), ['This module', 'All help'])
  })

  it('opens "See all help" on the central screen with this module chosen, and shuts the panel behind it', async () => {
    const m = await mountPill()
    await open(m)
    const link = m.k.all('[role="dialog"] a').find((a) => text(a) === 'See all help')

    assert.ok(link)
    assert.equal(link.getAttribute('href'), '/platform-services/help-guide?module=%2Fmodule%2Ftask-management')

    await m.k.click(link)
    for (let i = 0; i < 3; i += 1) await m.k.tick(50)
    assert.equal(panel(m), null, 'the panel does not stay open over the page it led to')
  })

  it('reads a guide inside the panel, with a way back that names the module, and counts it as opened', async () => {
    const m = await mountPill()
    await open(m)
    await m.k.click(m.k.all('[role="dialog"] ul button')[0])
    for (let i = 0; i < 3; i += 1) await m.k.tick(50)

    assert.equal(text(m.k.one('[role="dialog"] article h2')), 'My Tasks tour')
    assert.ok(m.k.one('[role="dialog"] article iframe')?.getAttribute('src')?.startsWith('blob:'))
    assert.match(text(m.k.one('[role="dialog"] article header')), /What guide 1 lets you do/, 'the summary the list carried moves into the guide')
    assert.equal(posted(m, 'open').length, 1)

    await m.k.click(m.k.all('[role="dialog"] article button').find((b) => text(b) === 'All help for Task management')!)
    await m.k.tick(60)
    assert.equal(m.k.one('[role="dialog"] article'), null, 'back to the list')
    assert.deepEqual(headings(m), ['This screen', 'This module', 'All help'])
  })

  it('closes with Escape', async () => {
    const m = await mountPill()
    await open(m)
    assert.ok(panel(m))

    await m.k.press('Escape', panel(m)!)
    for (let i = 0; i < 3; i += 1) await m.k.tick(50)

    assert.equal(panel(m), null)
  })

  it('searches inside the panel, and says so when nothing matches', async () => {
    const m = await mountPill()
    await open(m)
    const box = m.k.one('[role="dialog"] input[type="search"]') as HTMLInputElement
    Object.getOwnPropertyDescriptor(m.k.w.HTMLInputElement.prototype, 'value')!.set!.call(box, 'zzzz')
    await m.k.act(async () => { box.dispatchEvent(new m.k.w.Event('input', { bubbles: true })) })
    await m.k.tick(380)
    await m.k.tick(60)
    await m.k.tick(60)

    assert.equal(lists(m).at(-1)?.query.get('q'), 'zzzz')
    assert.match(text(panel(m)), /No guide matches “zzzz”/)
  })
})

describe('the Document Library\'s Help guides entry', () => {
  it('is a row in the rail for a person with the right, and nothing for a person without it', async () => {
    const withRight = await mountRail()
    assert.ok(withRight.k.all('button').some((b) => text(b) === 'Help guides'))
    await disposeAll()

    const without = await mountRail({ helpAccess: false })
    assert.equal(without.k.all('button').some((b) => text(b) === 'Help guides'), false)
  })

  it('is not drawn for the master organisation, which holds the guides as ordinary documents, and appears only once the list says so', async () => {
    const master = await mountRail({ master: true })
    assert.equal(master.k.all('button').some((b) => text(b) === 'Help guides'), false)
    await disposeAll()

    const other = await mountRail({ master: false })
    assert.ok(other.k.all('button').some((b) => text(b) === 'Help guides'))
    assert.equal(other.calls.some((c) => c.path === '/insights'), false)
  })

  it('opens the same panel with no screen in mind: every guide, module by module, and a link to the full screen', async () => {
    const m = await mountRail()
    await open(m, m.k.all('button').find((b) => text(b) === 'Help guides'))

    assert.equal(lists(m)[0].query.get('path'), null)
    assert.equal(text(m.k.one('[role="dialog"] h2')), 'Help guide')
    assert.deepEqual(headings(m), ['Task management', 'HRMS'])
    assert.equal(m.k.all('[role="dialog"] a').find((a) => text(a) === 'See all help')?.getAttribute('href'), '/platform-services/help-guide')
  })
})
