import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll } from '../../../lib/scaffolds/dom-test-kit'
import { ENTRIES, entry, lists, mountHelp, posted, text, type Mounted, type World } from './help-test-kit'

/**
 * The central Help guide screen, on the REAL components, with only the network replaced: a fake server behind `fetch` that filters like the real list does (module,
 * search words), serves a PDF, answers 403 where the real one refuses, and records every call. So a screen that asks for the wrong thing gets the wrong rows, and what it
 * sends (the token's place, the events) can be read back.
 *
 * What this cannot show is how it LOOKS: nothing here has been seen in a browser.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

async function mount(world: World = {}, options: { search?: string; wide?: boolean } = {}) {
  return mountHelp(world, options, async (k) => {
    const { HelpGuideScreen } = await import('./help-guide-screen')

    return k.h(HelpGuideScreen, null)
  })
}

const rail = (m: Mounted) => m.k.all('nav[aria-label="Modules"] button').map((b) => Array.from(b.querySelectorAll('span')).map(text))
const rows = (m: Mounted) => m.k.all('section[aria-label="Guides"] ul button').map((b) => text(b.querySelector('span span')))

async function type(m: Mounted, value: string) {
  const box = m.k.one('input[type="search"]') as HTMLInputElement
  Object.getOwnPropertyDescriptor(m.k.w.HTMLInputElement.prototype, 'value')!.set!.call(box, value)
  await m.k.act(async () => { box.dispatchEvent(new m.k.w.Event('input', { bubbles: true })) })
  // Past the 300 ms pause, then the answer.
  await m.k.tick(380)
  await m.k.tick(60)
  await m.k.tick(60)
}

describe('the central Help guide screen', () => {
  it('lists the modules that have guides with their counts, groups the guides by module, and opens the first one without anybody choosing', async () => {
    const m = await mount()

    assert.deepEqual(rail(m), [['All guides', '4'], ['Task management', '2'], ['HRMS', '2']], 'a module with no guide is not listed')
    assert.deepEqual(rows(m), ['Task management, start here', 'Create a task', 'Apply for leave', 'Run the payroll'], 'module by module, start_here first, then sort_order')
    assert.equal(m.k.one('input[type="search"]')?.getAttribute('aria-label'), 'Search guides')
    assert.equal(text(m.k.one('article h2')), 'Task management, start here', 'the first guide is open')
    assert.ok(m.k.one('article iframe')?.getAttribute('src')?.startsWith('blob:'), 'the PDF is shown from a blob made from fetched bytes')
  })

  it('asks the browser PDF viewer for page width with its thumbnail sidebar shut, keeping the toolbar', async () => {
    const m = await mount()
    const src = m.k.one('article iframe')?.getAttribute('src') ?? ''

    assert.ok(src.endsWith('#view=FitH&navpanes=0'), src)
    assert.equal(src.includes('toolbar=0'), false, 'zoom and download stay')
  })

  it('offers the PDF in its own tab beside the one primary action, at every width, as a quiet link to the blob already held', async () => {
    for (const wide of [true, false]) {
      const m = await mount({}, { wide, search: 'guide=1' })
      const header = m.k.one('article header')!
      const links = Array.from(header.querySelectorAll('a')).map((a) => [text(a), a.getAttribute('target'), a.getAttribute('rel')])
      const pdf = Array.from(header.querySelectorAll('a')).find((a) => text(a) === 'Open the PDF')

      assert.ok(pdf, `a way to open the PDF (${wide ? 'wide' : 'narrow'})`)
      assert.ok(pdf.getAttribute('href')?.startsWith('blob:'), 'the blob, never an address with a token')
      assert.equal(pdf.getAttribute('target'), '_blank')
      assert.match(pdf.getAttribute('rel') ?? '', /noopener/)
      assert.deepEqual(links.map((l) => l[0]), ['Open this screen', 'Open the PDF'], 'one primary action, then the quiet one')
      assert.equal(header.querySelectorAll('button').length, wide ? 0 : 1, 'the only button in the header is the way back on a phone')
      await disposeAll()
    }
  })

  it('writes the example in the search box only where it fits: the full example on a desktop, "Search guides…" on a phone', async () => {
    const desktop = await mount({}, { wide: true })
    assert.equal(desktop.k.one('input[type="search"]')?.getAttribute('placeholder'), 'Search guides, for example: leave request…')
    await disposeAll()

    const phone = await mount({}, { wide: false })
    assert.equal(phone.k.one('input[type="search"]')?.getAttribute('placeholder'), 'Search guides…')
  })

  it('fetches the PDF with the token in a header and never in the address, and asks for the whole list once', async () => {
    const m = await mount()
    const file = m.calls.find((c) => c.path.endsWith('/file'))

    assert.ok(file, 'the guide was fetched')
    assert.equal(file.authorization, 'Bearer secret-token')
    assert.ok(!/token=/.test(file.url), 'no token in the address')
    assert.ok(m.calls.every((c) => !/token=/.test(c.url)), 'no call carries the token in its address')
    assert.equal(lists(m).length, 1, 'the module list and the guide list are the same question, asked once')
    assert.equal(lists(m)[0].query.get('limit'), '200')
  })

  it('does not count the guide that opened by itself as opened, and counts the one a person chooses', async () => {
    const m = await mount()
    assert.equal(posted(m, 'open').length, 0, 'nobody chose it')

    await m.k.click(m.k.all('section[aria-label="Guides"] ul button')[1])
    await m.k.tick(80)

    const opens = posted(m, 'open')
    assert.equal(opens.length, 1)
    assert.equal(opens[0].body?.entry_id, 1)
    assert.match(m.router.lastSearch(), /guide=1/, 'the chosen guide is in the address')
  })

  it('shows one module when it is chosen: its guides under "Start here" and "How to", the screen each is for, and the address says which', async () => {
    const m = await mount()
    const task = m.k.all('nav[aria-label="Modules"] button').find((b) => text(b).startsWith('Task management'))!
    await m.k.click(task)
    for (let i = 0; i < 3; i += 1) await m.k.tick(50)

    assert.match(decodeURIComponent(m.router.lastSearch()), /module=\/module\/task-management/)
    assert.deepEqual(m.k.all('div[role="group"][aria-label="Task management"] h3').map(text), ['Start here', 'How to'])
    assert.equal(lists(m).at(-1)?.query.get('module_link'), '/module/task-management')
    assert.ok(text(m.k.one('section[aria-label="Guides"]')).includes('My Tasks'), 'a row says which screen it is for')
  })

  it('opens the module named in the address, and the short key the module strips write (?module=hrms)', async () => {
    const byLink = await mount({}, { search: `module=${encodeURIComponent('/module/hrit-solutions')}` })
    assert.deepEqual(rows(byLink), ['Apply for leave', 'Run the payroll'])
    await disposeAll()

    const byKey = await mount({}, { search: 'module=hrms' })
    assert.deepEqual(rows(byKey), ['Apply for leave', 'Run the payroll'])
  })

  it('searches the guides after the person stops typing, and the address carries the words', async () => {
    const m = await mount()
    await type(m, 'leave')

    assert.deepEqual(rows(m), ['Apply for leave'])
    assert.equal(lists(m).at(-1)?.query.get('q'), 'leave')
    assert.match(m.router.lastSearch(), /q=leave/)
    assert.deepEqual(rail(m), [['All guides', '1'], ['Task management', '0'], ['HRMS', '1']].filter((row) => row[1] !== '0'), 'while a search is on, the numbers count what was found')
  })

  it('says so, suggests where to look and tells the server once when a search finds nothing', async () => {
    const m = await mount()
    await type(m, 'zzzz')

    assert.match(text(m.k.one('section[aria-label="Guides"]')), /No guide matches “zzzz”/)
    assert.ok(m.k.all('section[aria-label="Guides"] button').some((b) => text(b).startsWith('HRMS')), 'the busiest modules are offered')

    await m.k.tick(200)
    const zero = posted(m, 'search_zero')
    assert.equal(zero.length, 1, 'once')
    assert.equal(zero[0].body?.query, 'zzzz')
  })

  it('records the answer to "Was this useful?" once and then says thanks', async () => {
    const m = await mount()
    const yes = m.k.all('article button').find((b) => b.getAttribute('aria-label') === 'Yes, this guide was useful')!
    await m.k.click(yes)
    await m.k.tick(60)

    const sent = posted(m, 'helpful_yes')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.entry_id, 2)
    assert.match(text(m.k.one('article footer')), /Thanks, noted\./)
    assert.equal(m.k.all('article button').some((b) => b.getAttribute('aria-label') === 'Yes, this guide was useful'), false, 'the question is not asked twice')
  })

  it('goes to the screen the guide is about, through the person\'s own menu, from "Open this screen"', async () => {
    const m = await mount({}, { search: 'guide=1' })
    const link = m.k.all('article a').find((a) => text(a).startsWith('Open this screen'))

    assert.ok(link, 'the guide is about a screen the person can open')
    assert.equal(link.getAttribute('href'), '/module/task-management/my-tasks')
  })

  it('offers no way into the Document Library to a person who cannot place guides, no insights, and never asks the insights endpoint (it would refuse them)', async () => {
    const m = await mount({ author: false })

    assert.equal(m.calls.some((c) => c.path === '/insights'), false, 'no request for the authors section, so no 403 in the console')
    assert.equal(m.k.all('a').some((a) => text(a) === 'Add a guide'), false)
    assert.equal(m.k.bodyText().includes('How guides are doing'), false)
    assert.equal(m.k.all('article a').some((a) => text(a) === 'Open in Document Library'), false)
  })

  it('offers an author "Add a guide", the activity section and the link into the document', async () => {
    const author = [entry(1, { can_edit: true, status: 'draft' }), entry(2, { can_edit: true })]
    const m = await mount({ author: true, entries: author })

    assert.ok(m.k.all('a').some((a) => text(a) === 'Add a guide' && a.getAttribute('href') === '/documents'))
    assert.ok(m.k.bodyText().includes('How guides are doing'))
    assert.ok(m.k.bodyText().includes('payslip'), 'the searches that found nothing are listed')
    assert.ok(m.k.all('article a').some((a) => text(a) === 'Open in Document Library' && a.getAttribute('href') === '/documents?open=101'))
    assert.ok(m.k.all('section[aria-label="Guides"] ul button').some((b) => text(b).includes('Draft')), 'an author sees which guide is still a draft')
  })

  it('reads what a person may do from the list answer: Help add gives "Add a guide", Help edit gives the activity section, and each is asked for on its own', async () => {
    const adder = await mount({ canAdd: true, canEdit: false })
    assert.ok(adder.k.all('a').some((a) => text(a) === 'Add a guide'))
    assert.equal(adder.k.bodyText().includes('How guides are doing'), false)
    assert.equal(adder.calls.some((c) => c.path === '/insights'), false, 'a person who cannot read the insights does not ask for them')
    await disposeAll()

    const editor = await mount({ canAdd: false, canEdit: true })
    assert.equal(editor.k.all('a').some((a) => text(a) === 'Add a guide'), false)
    assert.ok(editor.k.bodyText().includes('How guides are doing'))
    assert.equal(editor.calls.filter((c) => c.path === '/insights').length, 1)
  })

  it('says plainly that a person has no access, and does not retry a refusal', async () => {
    const m = await mount({ denied: true })

    assert.match(m.k.bodyText(), /You do not have access to Help guide/)
    assert.equal(lists(m).length, 1, 'reading again cannot change a refusal')
  })

  it('says what to do when nothing is published yet, differently for a reader and for an author', async () => {
    const reader = await mount({ entries: [] })
    assert.match(text(reader.k.one('section[aria-label="Guides"]')), /No guides have been published yet.*Ask an administrator/)
    await disposeAll()

    const author = await mount({ entries: [], author: true })
    assert.match(text(author.k.one('section[aria-label="Guides"]')), /Add a PDF in the Document Library/)
  })

  it('on a narrow screen shows the list first, then one guide with a way back, never both', async () => {
    const list = await mount({}, { wide: false })
    assert.equal(list.k.one('article'), null, 'no guide is open until one is chosen')
    assert.ok(list.k.one('section[aria-label="Guides"]'))
    assert.equal(list.k.all('select').length, 1, 'the modules are a select')
    await disposeAll()

    const reading = await mount({}, { wide: false, search: 'guide=3' })
    assert.equal(reading.k.one('section[aria-label="Guides"]'), null, 'the list is out of the way')
    assert.equal(text(reading.k.one('article h2')), 'Apply for leave')
    assert.ok(reading.k.all('article button').some((b) => text(b) === 'All guides'), 'the way back')
    assert.match(text(reading.k.one('article header')), /Apply for leave and see who approves it/, 'the summary the list carried moves into the guide')
  })

  it('says a guide in the address that nobody may read is not available, rather than showing another', async () => {
    const m = await mount({}, { search: 'guide=999' })

    assert.match(m.k.bodyText(), /That guide is not available/)
    assert.equal(m.k.one('article'), null)
  })
})
