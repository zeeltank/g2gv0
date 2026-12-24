import assert from 'node:assert/strict'
import { absent, ok, same } from './ok'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { docIndex, docPage, detail, detailForEdit, line, release, summary, MODULE } from './fixtures'
import { failure, mountReleases, type Call, type Mounted, type ReleasesWorld } from './test-kit'
import type { DocInput, LineInput, ReleaseDetail, ReleaseDetailWithDocs, ReleaseLine } from '@/services/releases/types'

/**
 * The Releases screen, with the real components, the real client and a fake server that answers in the shapes of CONTRACT.md section 6.
 *
 * What these tests prove is what the SCREEN does with an answer: which state it draws (loading, empty for a reader, empty for a platform owner, "not available right now", a release
 * with changes of several kinds), how it groups and words what arrives, what only a platform owner sees, how the search and the editor behave, and that nothing about a release
 * changes on screen until the server has said so. What the server decides (who may see which line) is the backend's; here the fake server simply says it.
 *
 * Elements are compared with assert.ok(a === b), never assert.equal(a, b): a failing equal on two DOM nodes tries to print both object graphs and takes the process down with it.
 */

afterEach(async () => { await disposeAll() })

const LINES: ReleaseLine[] = [
  line('removed', 'The old export is gone', { module_link: MODULE.crm.link, module_label: 'Sales and marketing' }),
  line('fixed', 'Leave balance no longer goes below zero', { module_link: MODULE.hrms.link, module_label: 'HRMS', detail: 'A request that was approved twice used to take the balance negative.' }),
  line('new', 'Release notes in Platform services', { module_link: MODULE.platform.link, module_label: 'Platform services', admin_action: 'Tell your team where to find them', refs: 'hp_erp#677 g2gv0#472' }),
  line('improved', 'The task list opens faster', { module_link: MODULE.tasks.link, module_label: 'Task management' }),
  line('security', 'Sessions now end after a week'),
  line('deprecated', 'The old calendar view', { module_link: MODULE.hrms.link, module_label: 'HRMS' }),
  line('new', 'Version docs next to the notes', { module_link: MODULE.platform.link, module_label: 'Platform services' }),
]

const DOCS = [docIndex('how-it-works', 'How releases work'), docIndex('leave-guide', 'Apply for leave', { module_link: MODULE.hrms.link, module_label: 'HRMS' })]
const HOW = '# How releases work\n\nA release is **one numbered version** of the product.\n\n## Who can publish\n\nPlatform owners.\n\n## Four states\n\n- draft\n- upcoming\n- published\n- withdrawn\n'

const CURRENT_ROW = release('1.2.0', { id: 12, is_current: true, title: 'Releases and docs', release_date: '2026-12-23' })
const ROWS = [
  CURRENT_ROW,
  release('1.1.0', { id: 11, title: 'Leave policies', release_date: '2026-12-01', published_at: '2026-12-01T06:00:00Z' }),
  release('1.3.0', { id: 13, title: 'Payroll', status: 'upcoming', release_date: '2027-01-12', published_at: null }),
]

const current = (): ReleaseDetail => detail('1.2.0', LINES, DOCS, { id: 12, is_current: true, title: 'Releases and docs', summary: 'Versions, notes and docs in one place.', revised_at: '2026-12-24T12:00:00Z' })
const previous = (): ReleaseDetail => detail('1.1.0', [line('fixed', 'A fix in 1.1.0', { module_label: 'HRMS', module_link: MODULE.hrms.link })], [], { id: 11, title: 'Leave policies' })

/** A reader's world: three releases (one upcoming), the current one with changes of every kind and two docs. */
const readerWorld = (over: Partial<ReleasesWorld> = {}): ReleasesWorld => ({
  summary: summary({ current: CURRENT_ROW, upcoming: [ROWS[2]], total_published: 2, modules: [MODULE.hrms, MODULE.tasks, MODULE.platform, MODULE.crm] }),
  list: ROWS,
  details: { '1.2.0': current(), '1.1.0': previous() },
  docs: {
    '1.2.0/how-it-works': docPage('1.2.0', 'how-it-works', 'How releases work', HOW, { next: { slug: 'leave-guide', title: 'Apply for leave' } }),
    '1.2.0/leave-guide': docPage('1.2.0', 'leave-guide', 'Apply for leave', '# Apply\n\nOpen **Leave**.', { prev: { slug: 'how-it-works', title: 'How releases work' } }),
  },
  ...over,
})

const ownerSummary = () => summary({ viewer: { can_manage: true }, current: CURRENT_ROW, upcoming: [ROWS[2]], total_published: 2, modules: [MODULE.hrms, MODULE.tasks, MODULE.platform, MODULE.crm] })

const gets = (m: Mounted, path: string) => m.calls.filter((c) => c.method === 'GET' && c.path === path)
const posts = (m: Mounted) => m.calls.filter((c) => c.method === 'POST')
const kinds = (m: Mounted) => m.k.all('[data-kind]').map((el) => el.getAttribute('data-kind'))
const lineTitles = (m: Mounted) => m.k.all('[data-line] p.font-medium').map((el) => el.textContent)
const query = (m: Mounted) => new URLSearchParams(m.router.lastSearch())

describe('the states of the screen', () => {
  it('shows placeholder blocks and says "Loading releases" while the first answer is out', async () => {
    const m = await mountReleases(readerWorld({ summary: () => new Promise(() => undefined) }))

    ok(m.k.one('[data-loading]'), 'blocks are on the page')
    assert.match(m.text(), /Loading releases/)
    assert.equal(m.k.all('[data-strip]').length, 0)
    assert.equal(m.k.one('[data-loading]')!.getAttribute('aria-busy'), 'true')
    assert.equal(m.k.one('[data-loading]')!.getAttribute('role'), 'status')
  })

  it('tells a reader there is nothing yet, in one sentence, with no button to make one', async () => {
    const m = await mountReleases({ summary: summary(), list: [] })

    assert.equal(m.k.one('[data-empty]')!.getAttribute('data-empty'), 'reader')
    assert.match(m.text(), /No releases have been published yet/)
    assert.equal(m.buttons().filter((el) => m.nameOf(el) === 'New release').length, 0)
  })

  it('gives a platform owner the same moment with the one button that starts the first release', async () => {
    const m = await mountReleases({ summary: summary({ viewer: { can_manage: true } }), list: [] })

    assert.equal(m.k.one('[data-empty]')!.getAttribute('data-empty'), 'owner')
    assert.match(m.text(), /There are no releases yet/)

    const make = m.buttons().filter((el) => m.nameOf(el) === 'New release')

    assert.equal(make.length, 1)

    await m.press(make[0])

    assert.equal(m.k.one('[data-editor]')!.getAttribute('data-editor'), 'create')
    assert.equal((m.field('Version') as HTMLInputElement).value, '1.0.0', 'the first number is suggested')
    ok(m.button('Create draft'), 'the button that creates the draft is there')
    absent(m.field('Module'), 'changes and docs open once the release exists')
  })

  it('says "Releases are not available right now" when the server has no such screen (404), with one way to try again', async () => {
    const m = await mountReleases({ summary: failure(404, 'The route api/platform/releases/summary could not be found.') })

    ok(m.k.one('[data-unavailable]'), 'the screen says it is not available')
    assert.match(m.text(), /Releases are not available right now/)
    assert.doesNotMatch(m.text(), /route|could not be found/, 'the server\'s own words are not shown')
    assert.equal(m.k.one('[role="alert"]')!.textContent!.includes('Try again'), true)

    const before = gets(m, '/releases/summary').length

    await m.press(m.button('Try again'))

    ok(gets(m, '/releases/summary').length > before, 'Try again asks again')
  })

  it('says the same when there is no connection at all, and says something else for a failure of the server itself', async () => {
    const offline = await mountReleases({ offline: true })

    assert.match(offline.text(), /Releases are not available right now/)

    await disposeAll()

    const broken = await mountReleases({ summary: failure(500, 'SQLSTATE[HY000]: General error: 1 no such table') })

    assert.match(broken.text(), /Releases could not be loaded/)
    assert.doesNotMatch(broken.text(), /SQLSTATE/, 'a technical message never reaches a person')
  })
})

describe('a release with changes of several kinds', () => {
  it('groups them by kind in the fixed order, only kinds that have changes, one change to a line', async () => {
    const m = await mountReleases(readerWorld())

    assert.deepEqual(kinds(m), ['new', 'improved', 'fixed', 'security', 'deprecated', 'removed'])
    assert.deepEqual(m.k.all('[data-kind] h3').map((h) => h.textContent), ['New features2', 'Improvements1', 'Fixes1', 'Security1', 'Deprecated1', 'Removed1'])
    assert.deepEqual(lineTitles(m).slice(0, 2), ['Release notes in Platform services', 'Version docs next to the notes'], 'in a group the changes keep the order they came in')
    assert.equal(m.k.all('[data-line]').length, 7)
  })

  it('puts the module of each change in the left column and "General" for a change with none', async () => {
    const m = await mountReleases(readerWorld())
    const security = m.k.one('[data-kind="security"] [data-line]')!

    assert.equal(security.querySelector('[data-module]')!.textContent, 'General')
    assert.equal(m.k.one('[data-kind="fixed"] [data-line] [data-module]')!.textContent, 'HRMS')
    assert.match(m.k.one('[data-kind="fixed"]')!.textContent!, /A request that was approved twice/, 'the detail sits under the title')
  })

  it('says what an administrator must do in one quiet line, and shows pull requests to nobody who is not a platform owner', async () => {
    const m = await mountReleases(readerWorld())

    assert.equal(m.k.all('[data-admin-action]').length, 1)
    assert.equal(m.k.one('[data-admin-action]')!.textContent, 'Administrators: Tell your team where to find them')
    assert.equal(m.k.all('[data-refs]').length, 0)
    assert.doesNotMatch(m.text(), /hp_erp#677/)
    assert.equal(m.buttons().filter((el) => m.nameOf(el) === 'Edit').length, 0, 'a reader is not offered the editor')
  })

  it('shows platform owners the pull requests of each change, and the way into the editor', async () => {
    const m = await mountReleases(readerWorld({ summary: ownerSummary() }))

    assert.equal(m.k.one('[data-refs]')!.textContent, 'Pull requests: hp_erp#677 g2gv0#472')
    ok(m.button('Edit'), 'a platform owner is offered the editor')
  })

  it('writes the strip: the version in figures, its title, its dates and one plain line of what is in it', async () => {
    const m = await mountReleases(readerWorld())
    const strip = m.k.one('[data-strip]')!

    assert.equal(strip.getAttribute('data-strip'), '1.2.0')
    assert.equal(strip.querySelector('[data-version]')!.textContent, '1.2.0')
    assert.match(strip.className, /rounded-xl/)
    assert.match(strip.querySelector('[data-version]')!.className, /tabular-nums/)
    assert.match(strip.textContent!, /Current version/)
    assert.match(strip.textContent!, /Releases and docs/)
    assert.match(strip.textContent!, /Released 23 Dec · Updated 24 Dec/)
    assert.equal(strip.querySelector('[data-tally]')!.textContent, '2 new features, 1 improvement, 1 fix, 1 security update, 1 deprecation, 1 removal')
    assert.equal(strip.querySelector('[data-actions]')!.textContent, '1 action for administrators')
  })

  it('narrows by module and by type from the address, says how many of how many, and clears', async () => {
    const m = await mountReleases(readerWorld())

    await m.setValue(m.k.one('select[aria-label="Module"]')!, MODULE.hrms.link)

    assert.equal(query(m).get('module'), MODULE.hrms.link, 'the filter is in the address')
    assert.deepEqual(lineTitles(m), ['Leave balance no longer goes below zero', 'The old calendar view'])
    assert.equal(m.k.one('[data-shown]')!.textContent, '2 of 7 changes')
    assert.equal(m.k.one('[data-shown]')!.getAttribute('aria-live'), 'polite')

    await m.setValue(m.k.one('select[aria-label="Type of change"]')!, 'fixed')

    assert.deepEqual(lineTitles(m), ['Leave balance no longer goes below zero'])
    assert.equal(query(m).get('kind'), 'fixed')

    await m.press(m.button('Clear filters'))

    assert.equal(lineTitles(m).length, 7)
    assert.equal(query(m).get('module'), null)
    assert.equal(m.k.all('[data-shown]')[0].textContent, '7 changes')
  })

  it('offers only the modules this release has changes for, and only the types it has', async () => {
    const m = await mountReleases(readerWorld())
    const options = (selector: string) => Array.from(m.k.one(selector)!.querySelectorAll('option')).map((o) => o.textContent)

    assert.deepEqual(options('select[aria-label="Module"]'), ['All modules', 'HRMS', 'Task management', 'Platform services', 'Sales and marketing'])
    assert.deepEqual(options('select[aria-label="Type of change"]'), ['All types', 'New feature', 'Improvement', 'Fix', 'Security', 'Deprecated', 'Removed'])
  })

  it('draws the rail with the current version marked in words and the chosen one named for a screen reader, and opens another version from it', async () => {
    const m = await mountReleases(readerWorld())
    const rail = m.k.one('nav[aria-label="Versions"]')!

    assert.deepEqual(Array.from(rail.querySelectorAll('h3')).map((h) => h.textContent), ['Upcoming', 'Published'])
    assert.deepEqual(Array.from(rail.querySelectorAll('button[data-version]')).map((b) => b.getAttribute('data-version')), ['1.3.0', '1.2.0', '1.1.0'])
    assert.equal(rail.querySelector('[data-version="1.2.0"]')!.getAttribute('aria-current'), 'true')
    assert.equal(rail.querySelector('[data-version="1.1.0"]')!.getAttribute('aria-current'), null)
    assert.match(rail.querySelector('[data-version="1.2.0"]')!.textContent!, /Current/)
    assert.doesNotMatch(rail.querySelector('[data-version="1.1.0"]')!.textContent!, /Current/)
    assert.match(rail.querySelector('[data-version="1.3.0"]')!.textContent!, /12 Jan 2027/, 'the year is shown when it is not this year')

    await m.press(rail.querySelector('[data-version="1.1.0"]'))

    assert.equal(query(m).get('v'), '1.1.0')
    assert.equal(m.k.one('[data-strip]')!.getAttribute('data-strip'), '1.1.0')
    assert.match(m.k.one('[data-strip]')!.textContent!, /Earlier version/)
    assert.equal(m.k.one('[data-strip] [data-version]')!.className.includes('text-primary'), false, 'only the current version takes the accent')
    assert.equal(m.k.one('nav[aria-label="Versions"] [data-version="1.1.0"]')!.getAttribute('aria-current'), 'true')
  })

  it('has a native select for the same versions, for a narrow window', async () => {
    const m = await mountReleases(readerWorld())
    const select = m.field('Version') as HTMLSelectElement

    assert.equal(select.tagName, 'SELECT')
    assert.equal(select.value, '1.2.0', 'the select holds the version the strip shows')
    assert.equal(select.options[select.selectedIndex].textContent, '1.2.0 · Current · 23 Dec · Releases and docs', 'and the option it shows is that one, not the first in the list')
    assert.equal(select.selectedOptions[0].value, '1.2.0')
    assert.equal(select.options[0].value, '1.3.0', 'the first option is the upcoming one: it is what a snapshot of the page shows, because a chosen option is a property and not an attribute')
    assert.deepEqual(Array.from(select.querySelectorAll('optgroup')).map((g) => g.label), ['Upcoming', 'Published'])

    await m.setValue(select, '1.1.0')

    assert.equal(query(m).get('v'), '1.1.0')
  })

  it('opens the current version, and says so in one sentence, when the address names a version that is not there', async () => {
    const m = await mountReleases(readerWorld(), { search: 'v=9.9.9' })

    assert.equal(m.k.one('[data-strip]')!.getAttribute('data-strip'), '1.2.0')
    assert.match(m.text(), /Version 9\.9\.9 was not found, so 1\.2\.0 is shown/)

    await disposeAll()

    const odd = await mountReleases(readerWorld(), { search: 'v=%3Cb%3Ex' })

    assert.equal(odd.k.one('[data-strip]')!.getAttribute('data-strip'), '1.2.0', 'something that is not a version number is not asked of the server')
    assert.equal(gets(odd, '/releases/%3Cb%3Ex').length, 0)
    assert.match(odd.text(), /was not found, so 1\.2\.0 is shown/)
    assert.equal(odd.k.all('b').length, 0, 'and what the address said is shown as text')
  })
})

describe('the docs of a version', () => {
  it('lists them grouped by module with General first, reads the chosen one with its headings as headings, and has previous and next', async () => {
    const m = await mountReleases(readerWorld(), { search: 'tab=docs' })
    const docs = m.k.one('[data-docs="1.2.0"]')!

    assert.deepEqual(Array.from(docs.querySelectorAll('nav[aria-label="Docs in this version"] h3')).map((h) => h.textContent), ['General', 'HRMS'])
    assert.equal(docs.querySelector('[data-doc="how-it-works"]')!.getAttribute('aria-current'), 'true', 'the first doc is open when the address names none')
    assert.equal(docs.querySelector('article h3')!.textContent, 'How releases work')
    assert.deepEqual(Array.from(docs.querySelectorAll('[data-markdown] h2, [data-markdown] h3, [data-markdown] h4, [data-markdown] h5')).map((h) => [h.tagName, h.id]), [['H4', 'doc-how-releases-work'], ['H5', 'doc-who-can-publish'], ['H5', 'doc-four-states']], '# is an h4 and ## an h5, because the title of the doc is an h3 and they nest under it')
    ok(docs.querySelector('aside[aria-label="On this page"] a[href="#doc-who-can-publish"]'), '"On this page" points at the heading ids')
    assert.equal(docs.querySelector('[data-step="next"]')!.textContent, 'NextApply for leave')
    absent(docs.querySelector('[data-step="prev"]'), 'it is not on the page')

    await m.press(docs.querySelector('[data-step="next"]'))

    assert.equal(query(m).get('doc'), 'leave-guide', 'the doc is in the address')
    assert.equal(m.k.one('[data-reading]')!.getAttribute('data-reading'), 'leave-guide')
    ok(m.k.one('[data-step="prev"]'), 'the previous doc is offered')
  })

  it('names the number of docs on the tab, and says so when there are none', async () => {
    const m = await mountReleases(readerWorld(), { search: 'v=1.1.0&tab=docs' })

    assert.match(m.k.one('[role="tab"][aria-selected="true"]')!.getAttribute('aria-label')!, /Version docs 0/)
    assert.match(m.text(), /No docs are written for this version/)
  })

  it('says a page is not available, rather than showing nothing, when the server will not give it', async () => {
    const m = await mountReleases(readerWorld(), { search: 'tab=docs&doc=leave-guide', ...{} })

    assert.equal(m.k.one('[data-reading]')!.getAttribute('data-reading'), 'leave-guide')

    await disposeAll()

    const missing = await mountReleases(readerWorld({ docs: {} }), { search: 'tab=docs' })

    assert.match(missing.text(), /That page is not available/)
    ok(missing.button('Show the first page'), 'a way back to the first page is offered')
  })
})

describe('the search', () => {
  it('opens with Ctrl+K and with "/", not with "/" while typing, and shows a dialog that holds the keyboard', async () => {
    const m = await mountReleases(readerWorld({ search: (q) => ({ query: q, results: [], truncated: false }) }))

    absent(m.dialog(), 'it is not on the page')
    assert.equal(await m.chord('k', { ctrlKey: true }), false, 'the shortcut is taken, so the browser does not also act on it')
    ok(m.dialog(), 'the dialog is open')
    assert.equal(m.dialog()!.getAttribute('role'), 'dialog')
    assert.match(m.dialog()!.textContent!, /Search releases/)
    ok(m.k.one('input[role="combobox"]'), 'the search box is there')

    await m.k.press('Escape')
    await m.settle(3)

    absent(m.dialog(), 'Escape closes it')

    await m.chord('/')

    ok(m.dialog(), '"/" opens it too')

    await m.k.press('Escape')
    await m.settle(3)
    await m.chord('/', {}, m.k.one('select[aria-label="Module"]')!)

    absent(m.dialog(), '"/" typed into a field is a character, not a shortcut')
  })

  it('searches after a pause, announces how many it found, moves with the arrow keys and Enter, and opens the doc it found in the address', async () => {
    const asked: Array<[string, string | null]> = []
    const m = await mountReleases(readerWorld({
      search: (q, version) => {
        asked.push([q, version])

        return { query: q, truncated: false, results: [
          { type: 'line', version: '1.2.0', title: 'Leave balance no longer goes below zero', excerpt: 'Balances stop at zero.', module_label: 'HRMS', kind: 'fixed', slug: null },
          { type: 'doc', version: '1.1.0', title: 'Apply for leave', excerpt: 'Open Leave.', module_label: 'HRMS', kind: null, slug: 'leave-guide' },
        ] }
      },
    }))

    await m.press(m.button('Search'))

    const input = m.k.one('input[role="combobox"]') as HTMLInputElement
    const status = m.k.one('[data-search-status]')!

    assert.equal(status.getAttribute('aria-live'), 'polite')
    assert.match(status.textContent!, /Type at least 2 characters/)

    await m.setValue(input, 'l')
    await m.settle(3, 150)

    assert.equal(asked.length, 0, 'one character asks nothing')

    await m.setValue(input, 'leave')
    await m.settle(4, 150)

    assert.deepEqual(asked, [['leave', null]])
    assert.equal(m.k.all('[role="option"]').length, 2)
    assert.equal(m.k.one('[data-search-status]')!.textContent, '2 results')
    assert.equal(input.getAttribute('aria-activedescendant'), m.k.all('[role="option"]')[0].id)
    assert.equal(m.k.all('[role="option"]')[0].getAttribute('aria-selected'), 'true')
    assert.match(m.k.all('[role="option"]')[1].textContent!, /1\.1\.0.*Apply for leave.*Doc · HRMS/)

    await m.k.press('ArrowDown', input)
    await m.settle(1)

    assert.equal(m.k.all('[role="option"]')[1].getAttribute('aria-selected'), 'true')
    assert.equal(input.getAttribute('aria-activedescendant'), m.k.all('[role="option"]')[1].id)

    await m.k.press('Enter', input)
    await m.settle(3)

    const address = query(m)

    assert.deepEqual([address.get('v'), address.get('tab'), address.get('doc')], ['1.1.0', 'docs', 'leave-guide'])
    absent(m.dialog(), 'choosing a result closes the dialog')
  })

  it('can be narrowed to the version on screen, and says when nothing matches', async () => {
    const asked: Array<[string, string | null]> = []
    const m = await mountReleases(readerWorld({ search: (q, version) => { asked.push([q, version]); return { query: q, results: [], truncated: false } } }))

    await m.press(m.button('Search'))
    await m.press(m.k.one('input[type="checkbox"]'))
    await m.setValue(m.k.one('input[role="combobox"]')!, 'zzz')
    await m.settle(4, 150)

    assert.deepEqual(asked.at(-1), ['zzz', '1.2.0'])
    assert.equal(m.k.one('[data-search-status]')!.textContent, 'No results for “zzz”')
  })

  it('hands focus back to the button that opened it', async () => {
    const m = await mountReleases(readerWorld())
    const opener = m.button('Search')!

    await m.press(opener)
    ok(m.dialog(), 'the dialog is open')

    await m.k.press('Escape')
    await m.settle(4)

    absent(m.dialog(), 'it is not on the page')
    ok(m.k.w.document.activeElement === opener, 'focus is back on Search')
  })
})

/** A draft or published release as a platform owner reads it for the editor. The fake server keeps it, so a save is followed by a read of what was saved. */
function editable(status: 'draft' | 'published' | 'upcoming' = 'published', version = '1.2.0'): ReleaseDetailWithDocs {
  return detailForEdit(version, [line('new', 'Release notes', { id: 31, module_link: MODULE.platform.link, module_label: 'Platform services' })], [{ ...docIndex('how-it-works', 'How releases work'), body: '# How\n\nText' }], { status, title: 'Releases and docs', id: 12, release_date: '2026-12-23', is_current: status === 'published' })
}

const ownerWorld = (stored: ReleaseDetailWithDocs, over: Partial<ReleasesWorld> = {}): ReleasesWorld => readerWorld({
  summary: ownerSummary(),
  edits: { [stored.version]: stored },
  modules: [MODULE.hrms, MODULE.tasks, MODULE.platform],
  ...over,
})

async function open(world: ReleasesWorld) {
  const m = await mountReleases(world)

  await m.press(m.button('Edit'))

  assert.equal(m.k.one('[data-editor]')!.getAttribute('data-editor'), 'edit')

  return m
}

describe('the editor of a platform owner', () => {
  it('replaces the reader\'s view with Details, Changes and Docs and one bar with Save, the status changes it can go through, and Close', async () => {
    const m = await open(ownerWorld(editable('published')))

    assert.deepEqual(m.k.all('[data-editor] section > h3').map((h) => h.textContent), ['Details', 'Changes1 of 300', 'Docs1 of 80'])
    assert.equal(m.k.all('[data-strip]').length, 0, 'the reader\'s view is not drawn beside it')
    assert.deepEqual(m.buttons(m.k.one('.sticky')!).map((el) => m.nameOf(el)), ['Save', 'Withdraw', 'Close'])
    assert.equal((m.field('Title') as HTMLInputElement).value, 'Releases and docs')
    assert.equal((m.field('Version') as HTMLInputElement).disabled, true, 'a published version keeps its number')
  })

  it('saves the revision it read and only what changed, then reads again and shows what the server holds', async () => {
    const stored = editable('published')
    const m = await open(ownerWorld(stored, {
      answers: {
        'PUT /releases/12': (call) => {
          stored.title = String(call.body?.title)
          stored.rev = (stored.rev ?? 0) + 1

          return stored
        },
      },
    }))

    await m.setValue(m.field('Title')!, 'Releases, docs and search')
    assert.match(m.text(), /You have unsaved changes/)

    const readsBefore = m.calls.filter((c) => c.method === 'GET' && c.query.get('include') === 'docs').length

    await m.press(m.button('Save'), 5)

    const puts = m.calls.filter((c) => c.method === 'PUT')

    assert.equal(puts.length, 1)
    assert.deepEqual(puts[0].body, { rev: 3, title: 'Releases, docs and search', summary: null, release_date: '2026-12-23' }, 'no items and no docs: they did not change')
    ok(m.calls.filter((c) => c.method === 'GET' && c.query.get('include') === 'docs').length > readsBefore, 'the release is read again after the save')
    assert.equal(m.k.one('[data-notice="plain"]')!.textContent, 'Saved')
    assert.equal((m.field('Title') as HTMLInputElement).value, 'Releases, docs and search')
    assert.doesNotMatch(m.text(), /You have unsaved changes/)
  })

  it('sends the whole list of changes, in the order shown, when a change is added', async () => {
    const stored = editable('draft')
    const m = await open(ownerWorld(stored, { answers: { 'PUT /releases/12': () => stored } }))

    await m.press(m.button('Add change'))
    await m.setValue(m.k.all('[data-change="2"] input[type="text"]')[0], 'A second change')
    await m.press(m.button('Save'), 5)

    const put = m.calls.find((c) => c.method === 'PUT')!
    const items = put.body!.items as Array<Record<string, unknown>>

    assert.deepEqual(items.map((item) => [item.id, item.title, item.kind]), [[31, 'Release notes', 'new'], [undefined, 'A second change', 'new']])
    assert.equal('docs' in put.body!, false)
  })

  it('says what is wrong, in the server\'s words and at the field, when a save is refused (422)', async () => {
    const m = await open(ownerWorld(editable('draft'), { answers: { 'PUT /releases/12': failure(422, 'The release could not be saved.', { title: ['The title is already used by another release'] }) } }))

    await m.setValue(m.field('Title')!, 'Same as another')
    await m.press(m.button('Save'), 4)

    assert.match(m.k.one('[role="alert"]')!.textContent!, /The title is already used by another release/)
    assert.match(m.text(), /The title is already used by another release/)
  })

  it('checks the lengths the server will check before it sends anything', async () => {
    const m = await open(ownerWorld(editable('draft')))

    await m.setValue(m.field('Title')!, 'x'.repeat(161))
    await m.press(m.button('Save'))

    assert.equal(m.calls.filter((c) => c.method === 'PUT').length, 0, 'nothing was sent')
    assert.match(m.text(), /The title can be at most 160 characters/)
    assert.match(m.text(), /Some fields need attention/)
  })

  it('answers a stale revision (409) in plain words with a Reload button, and Reload reads the release again', async () => {
    const m = await open(ownerWorld(editable('draft'), { answers: { 'PUT /releases/12': failure(409, 'Someone else changed this release. Reload it and try again') } }))

    await m.setValue(m.field('Title')!, 'My edit')
    await m.press(m.button('Save'), 4)

    assert.match(m.k.one('[role="alert"]')!.textContent!, /Someone else changed this release\. Reload it and try again/)

    const reads = m.calls.filter((c) => c.method === 'GET' && c.query.get('include') === 'docs').length

    await m.press(m.button('Reload'), 4)

    ok(m.calls.filter((c) => c.method === 'GET' && c.query.get('include') === 'docs').length > reads, 'the release was read again')
  })

  it('asks before publishing, in one sentence that says who will see it, and publishes only when told to', async () => {
    const stored = editable('draft')
    const m = await open(ownerWorld(stored, { answers: { 'POST /releases/12/status': () => stored } }))

    await m.press(m.k.one('button[data-action="publish"]'))

    assert.match(m.dialog()!.textContent!, /Publish 1\.2\.0\?/)
    assert.match(m.dialog()!.textContent!, /Everyone who can open Releases will see 1\.2\.0 as soon as you publish it\./)
    assert.equal(posts(m).length, 0, 'asking changes nothing')

    await m.press(m.button('Cancel', m.dialog()!))

    absent(m.dialog(), 'it is not on the page')
    assert.equal(posts(m).length, 0)

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 4)

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/releases/12/status', { to: 'published', rev: 3 }]])
  })

  it('offers only the changes a draft can go through, and not Schedule without a date', async () => {
    const stored = editable('draft')
    const m = await open(ownerWorld({ ...stored, release_date: null }))

    assert.deepEqual(m.buttons(m.k.one('.sticky')!).map((el) => m.nameOf(el)), ['Save', 'Schedule', 'Publish', 'Delete draft', 'Close'])
    assert.equal((m.k.one('button[data-action="schedule"]') as HTMLButtonElement).disabled, true)
    assert.match(m.k.one('#releases-bar-hint')!.textContent!, /Pick a release date and save before you schedule it/)
  })

  it('asks before leaving unsaved changes behind, and leaves when told to', async () => {
    const m = await open(ownerWorld(editable('draft')))

    await m.setValue(m.field('Title')!, 'Changed')
    await m.press(m.button('Close'))

    assert.match(m.dialog()!.textContent!, /Leave without saving\?/)

    await m.press(m.button('Cancel', m.dialog()!))

    ok(m.k.one('[data-editor]'), 'still editing')

    await m.press(m.button('Close'))
    await m.press(m.button('Leave without saving', m.dialog()!))

    assert.equal(m.k.all('[data-editor]').length, 0)
    ok(m.k.one('[data-strip]'), 'back at the release')
  })

  it('asks for a reason before withdrawing, and sends it', async () => {
    const stored = editable('published')
    const m = await open(ownerWorld(stored, { answers: { 'POST /releases/12/status': () => stored } }))

    await m.press(m.k.one('button[data-action="withdraw"]'))

    const confirm = m.button('Withdraw', m.dialog()!) as HTMLButtonElement
    const reason = m.dialog()!.querySelector('textarea') as HTMLTextAreaElement

    assert.equal(confirm.disabled, true, 'a reason is required')

    await m.setValue(reason, 'It lists a feature that was not shipped')

    assert.equal((m.button('Withdraw', m.dialog()!) as HTMLButtonElement).disabled, false)

    await m.press(m.button('Withdraw', m.dialog()!), 4)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'withdrawn', reason: 'It lists a feature that was not shipped', rev: 3 }])
  })

  it('shows the server\'s own sentence in the question, and keeps it open, when a status change is refused', async () => {
    const m = await open(ownerWorld(editable('draft'), { answers: { 'POST /releases/12/status': failure(422, 'That change is not possible from here') } }))

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 4)

    ok(m.dialog(), 'the question stays')
    assert.match(m.dialog()!.textContent!, /That change is not possible from here/)
  })

  it('creates a draft from its details and then opens it for editing, copying the docs of a version when asked', async () => {
    const created = detail('1.3.0', [], [], { id: 99, status: 'draft' })
    const m = await mountReleases(ownerWorld(editable('published'), {
      list: ROWS,
      edits: { '1.2.0': editable('published'), '1.3.0': detailForEdit('1.3.0', [], [], { id: 99, status: 'draft', title: 'Payroll' }) },
      answers: { 'POST /releases': () => created },
    }))

    await m.press(m.buttons().filter((el) => m.nameOf(el) === 'New release')[0])

    assert.equal((m.field('Version') as HTMLInputElement).value, '1.3.1', 'the next patch after the highest number there is is suggested')
    assert.deepEqual(m.buttons(m.field('Version')!.parentElement!).map((el) => m.nameOf(el)), ['Patch 1.3.1', 'Minor 1.4.0', 'Major 2.0.0'])

    await m.press(m.button('Minor 1.4.0'))
    assert.equal((m.field('Version') as HTMLInputElement).value, '1.4.0')

    await m.press(m.button('Create draft'), 2)
    assert.match(m.text(), /The title can|Give the release a title/, 'a title is asked for first')

    await m.setValue(m.field('Version')!, '1.3.0')
    await m.setValue(m.field('Title')!, 'Payroll')
    await m.setValue(m.field('Copy docs from')!, '1.2.0')
    await m.press(m.button('Create draft'), 5)

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/releases', { version: '1.3.0', title: 'Payroll', summary: null, release_date: null, copy_docs_from: '1.2.0' }]])
    assert.equal(query(m).get('v'), '1.3.0')
    assert.equal(m.k.one('[data-editor]')!.getAttribute('data-editor'), 'edit', 'the new release opens with Changes and Docs')
  })
})

/**
 * A server that keeps what it is sent, the way the real one does: a PUT with `items` replaces the list of changes, a PUT with `docs` replaces the docs, one without either leaves them
 * as they were, and the revision goes up. A form that dropped some text would then read it back missing, which is how these tests catch it.
 */
function keeping(stored: ReleaseDetailWithDocs): ReleasesWorld['answers'] {
  return {
    'PUT /releases/12': (call: Call) => {
      const body = call.body as { title?: string; items?: LineInput[]; docs?: DocInput[] }

      if (body.title !== undefined) stored.title = body.title

      if (body.items) {
        stored.items = body.items.map((item, at) => ({
          id: item.id ?? 900 + at,
          kind: item.kind,
          module_link: item.module_link ?? null,
          module_label: null,
          title: item.title,
          detail: item.detail ?? null,
          admin_action: item.admin_action ?? null,
          refs: item.refs ?? null,
          sort_order: at + 1,
        }))
      }

      if (body.docs) {
        stored.docs = body.docs.map((entry, at) => ({ id: entry.id ?? 800 + at, slug: entry.slug ?? `doc-${at}`, title: entry.title, module_link: entry.module_link ?? null, module_label: null, body: entry.body, sort_order: at + 1 }))
      }

      stored.rev = (stored.rev ?? 0) + 1

      return stored
    },
  }
}

/** A draft whose first change holds a detail, an action and pull requests, and whose second holds nothing but its title. */
function withDetail(): ReleaseDetailWithDocs {
  return detailForEdit(
    '1.2.0',
    [
      line('new', 'Release notes', { id: 31, module_link: MODULE.platform.link, module_label: 'Platform services', detail: 'Anyone signed in can read them.', admin_action: 'Tell your team where to find them', refs: 'hp_erp#677' }),
      line('fixed', 'A fix', { id: 32 }),
    ],
    [{ ...docIndex('how-it-works', 'How releases work'), body: '# How\n\nText' }],
    { status: 'draft', title: 'Releases and docs', id: 12, release_date: '2026-12-23' },
  )
}

const row = (m: Mounted, at: number) => m.k.one(`[data-change="${at}"]`)!
const doc = (m: Mounted, at: number) => m.k.one(`[data-doc-editor="${at}"]`)!
const toggle = (m: Mounted, within: Element) => within.querySelector('button[aria-expanded]') as HTMLButtonElement
const focused = (m: Mounted) => m.k.w.document.activeElement as HTMLElement | null

describe('the changes of the editor are one line each', () => {
  it('shows a change as its type, module and title with the buttons that move it, and keeps the rest behind "Details"', async () => {
    const m = await open(ownerWorld(withDetail()))
    const first = row(m, 1)

    assert.equal(m.k.all('[data-change]').length, 2)
    assert.deepEqual(Array.from(first.querySelectorAll('select, input')).map((el) => el.getAttribute('aria-label')), ['Type of change, change 1', 'Module, change 1', 'Title, change 1'])
    assert.deepEqual(m.buttons(first).map((el) => m.nameOf(el)), ['Details', 'Move change 1 up', 'Move change 1 down', 'Remove change 1'])
    assert.equal(first.querySelectorAll('textarea').length, 0, 'the detail is not on the page while the row is folded')
    assert.equal(first.querySelectorAll('input[type="text"]').length, 1, 'neither are the action and the pull requests')

    const details = toggle(m, first)

    assert.equal(details.textContent, 'Details')
    assert.equal(details.getAttribute('aria-expanded'), 'false')
    ok(m.k.w.document.getElementById(details.getAttribute('aria-controls')!), 'it names the part it opens, which is on the page')
  })

  it('says in words what a folded row holds, and nothing on a row that holds nothing', async () => {
    const m = await open(ownerWorld(withDetail()))

    assert.equal(row(m, 1).querySelector('[data-cue]')!.textContent, 'Detail, action, pull requests')
    absent(row(m, 2).querySelector('[data-cue]'), 'it is not on the page')
    assert.equal(toggle(m, row(m, 1)).getAttribute('aria-describedby'), row(m, 1).querySelector('[data-cue]')!.id, 'a screen reader hears the note with the button')

    await m.press(toggle(m, row(m, 1)))

    absent(row(m, 1).querySelector('[data-cue]'), 'once it is open the fields say it themselves')
  })

  it('opens the part behind "Details" on the same row, with the three fields, and folds it again without losing a word', async () => {
    const m = await open(ownerWorld(withDetail()))
    const first = row(m, 1)

    await m.press(toggle(m, first))

    assert.equal(toggle(m, first).getAttribute('aria-expanded'), 'true')
    assert.equal((m.field('Detail') as HTMLTextAreaElement).value, 'Anyone signed in can read them.')
    assert.equal((m.field('Action for administrators') as HTMLInputElement).value, 'Tell your team where to find them')
    assert.equal((m.field('Pull requests') as HTMLInputElement).value, 'hp_erp#677')

    await m.setValue(m.field('Detail')!, 'Edited detail')
    await m.press(toggle(m, first))

    assert.equal(first.querySelectorAll('textarea').length, 0, 'folded')
    assert.equal(first.querySelector('[data-cue]')!.textContent, 'Detail, action, pull requests')

    await m.press(toggle(m, first))

    assert.equal((m.field('Detail') as HTMLTextAreaElement).value, 'Edited detail', 'what was typed is still there')
  })

  it('opens a new row, because it is about to be written, and puts the keyboard in its title', async () => {
    const m = await open(ownerWorld(withDetail()))

    await m.press(m.button('Add change'))

    const added = row(m, 3)

    assert.equal(toggle(m, added).getAttribute('aria-expanded'), 'true')
    assert.equal(added.querySelectorAll('textarea').length, 1)
    ok(focused(m) === added.querySelector('input[type="text"]'), 'the title is where the keyboard is')
    assert.equal(toggle(m, row(m, 1)).getAttribute('aria-expanded'), 'false', 'the others stay as they were')
  })

  it('saves a folded row with all of its text: changing its title sends the detail, the action and the pull requests with it, and what the server then holds reads back the same', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))

    await m.setValue(row(m, 1).querySelector('input[aria-label="Title, change 1"]')!, 'Release notes, renamed')
    await m.press(m.button('Save'), 5)

    const put = m.calls.find((c) => c.method === 'PUT')!
    const items = put.body!.items as Array<Record<string, unknown>>

    assert.deepEqual(items[0], { id: 31, kind: 'new', module_link: MODULE.platform.link, title: 'Release notes, renamed', detail: 'Anyone signed in can read them.', admin_action: 'Tell your team where to find them', refs: 'hp_erp#677' })
    assert.equal(items[1].title, 'A fix')
    assert.equal(stored.items[0].detail, 'Anyone signed in can read them.', 'the server kept the folded text')

    // The page reads again after the save: the row shows what the server holds, folded, with its note.
    assert.equal((row(m, 1).querySelector('input[aria-label="Title, change 1"]') as HTMLInputElement).value, 'Release notes, renamed')
    assert.equal(row(m, 1).querySelector('[data-cue]')!.textContent, 'Detail, action, pull requests')

    await m.press(toggle(m, row(m, 1)))

    assert.equal((m.field('Detail') as HTMLTextAreaElement).value, 'Anyone signed in can read them.')
    assert.match(m.k.one('[data-notice="plain"]')!.textContent!, /Saved/)
  })

  it('saves text typed into a row that was then folded', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))

    await m.press(m.button('Add change'))
    await m.setValue(row(m, 3).querySelector('input[type="text"]')!, 'A third change')
    await m.setValue(m.field('Detail')!, 'Typed before folding')
    await m.press(toggle(m, row(m, 3)))

    assert.equal(row(m, 3).querySelectorAll('textarea').length, 0, 'the row is folded')
    assert.equal(row(m, 3).querySelector('[data-cue]')!.textContent, 'Detail')

    await m.press(m.button('Save'), 5)

    const items = m.calls.find((c) => c.method === 'PUT')!.body!.items as Array<Record<string, unknown>>

    assert.deepEqual(items.map((item) => [item.title, item.detail]), [['Release notes', 'Anyone signed in can read them.'], ['A fix', null], ['A third change', 'Typed before folding']])
    assert.equal(stored.items[2].detail, 'Typed before folding')
  })

  it('opens a row by itself, and moves the keyboard to the field, when its error is in the folded part', async () => {
    const m = await open(ownerWorld(withDetail()))
    const second = row(m, 2)

    await m.press(toggle(m, second))
    await m.setValue(m.field('Pull requests')!, 'nope')
    await m.press(toggle(m, second))

    assert.equal(toggle(m, second).getAttribute('aria-expanded'), 'false')

    await m.press(m.button('Save'))

    assert.equal(m.calls.filter((c) => c.method === 'PUT').length, 0, 'nothing was sent')
    assert.equal(toggle(m, second).getAttribute('aria-expanded'), 'true', 'the row opened')
    ok(focused(m) === m.field('Pull requests'), 'and the keyboard is in the field that is wrong')
    assert.equal(focused(m)!.getAttribute('aria-invalid'), 'true')
    assert.match(second.textContent!, /Write pull requests like hp_erp#677 or g2gv0#472/)

    // Folded by hand and saved again, it opens again: the person is shown what is wrong each time they ask.
    await m.press(toggle(m, second))
    await m.press(m.button('Save'))

    assert.equal(toggle(m, second).getAttribute('aria-expanded'), 'true')
    ok(focused(m) === m.field('Pull requests'), 'the keyboard is in the pull requests field')
  })

  it('writes an error in a part that is on the folded row under the row, and puts the keyboard in that field', async () => {
    const m = await open(ownerWorld(withDetail()))
    const title = row(m, 2).querySelector('input[aria-label="Title, change 2"]') as HTMLInputElement

    await m.setValue(title, '')
    await m.press(m.button('Save'))

    ok(focused(m) === title, 'the keyboard is in the title')
    assert.equal(title.getAttribute('aria-invalid'), 'true')
    assert.equal(row(m, 2).querySelector('[role="alert"]')!.textContent, 'Say what changed')
    assert.equal(title.getAttribute('aria-describedby'), row(m, 2).querySelector('[role="alert"]')!.id)
    assert.equal(toggle(m, row(m, 2)).getAttribute('aria-expanded'), 'false', 'a title error does not open the row: the title is on the line')
  })

  it('puts the keyboard in the first field that is wrong, in the order of the page, and sends the server\'s own field errors to the same place', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: { 'PUT /releases/12': failure(422, 'The release could not be saved.', { 'items.1.refs': ['That pull request does not exist'] }) } }))

    await m.setValue(m.field('Title')!, 'Renamed')
    await m.press(m.button('Save'), 4)

    assert.equal(toggle(m, row(m, 2)).getAttribute('aria-expanded'), 'true', 'the row the server found fault with opened')
    ok(focused(m) === m.field('Pull requests'), 'the keyboard is in the pull requests field')
    assert.match(row(m, 2).textContent!, /That pull request does not exist/)
  })

  it('draws thirty changes as thirty lines with nothing open: no text box, and a note on each row that holds text', async () => {
    const kinds = ['new', 'improved', 'fixed', 'security'] as const
    const thirty = detailForEdit(
      '1.2.0',
      Array.from({ length: 30 }, (_, at) => line(kinds[at % 4], `Change ${at + 1}`, { id: 100 + at, module_link: MODULE.hrms.link, module_label: 'HRMS', detail: at % 2 === 0 ? 'Some detail' : null })),
      [],
      { status: 'draft', title: 'Releases and docs', id: 12, release_date: '2026-12-23' },
    )
    const m = await open(ownerWorld(thirty))

    assert.equal(m.k.all('[data-change]').length, 30)
    assert.equal(m.k.all('[data-change] textarea').length, 0)
    assert.equal(m.k.all('[data-change] [aria-expanded="true"]').length, 0)
    assert.equal(m.k.all('[data-change] [data-cue]').length, 15)
    assert.match(m.k.one('#release-changes')!.textContent!, /30 of 300/)
  })
})

describe('the docs of the editor are one line each', () => {
  it('shows a doc as its title, its module and "Edit", and shows the text and "Preview" only when it is open', async () => {
    const m = await open(ownerWorld(withDetail()))
    const first = doc(m, 1)

    assert.deepEqual(m.buttons(first).map((el) => m.nameOf(el)), ['Edit', 'Move doc 1 up', 'Move doc 1 down', 'Remove doc 1'])
    assert.equal(first.querySelectorAll('textarea').length, 0)
    absent(m.button('Preview', first), 'it is not on the page')
    assert.equal(toggle(m, first).getAttribute('aria-expanded'), 'false')
    assert.deepEqual(Array.from(first.querySelectorAll('select, input')).map((el) => el.getAttribute('aria-label')), ['Title, doc 1', 'Module, doc 1'])

    await m.press(toggle(m, first))

    assert.equal(toggle(m, first).textContent, 'Close')
    assert.equal(toggle(m, first).getAttribute('aria-expanded'), 'true')
    assert.equal((m.field('Text') as HTMLTextAreaElement).value, '# How\n\nText')

    await m.press(m.button('Preview', first))

    ok(first.querySelector('[data-preview] h4'), 'the text drawn the way a reader will see it, its headings under the Docs heading of the editor')
    ok(m.button('Write', first), 'the way back to writing is offered')

    await m.press(m.button('Write', first))
    await m.press(toggle(m, first))

    assert.equal(first.querySelectorAll('textarea').length, 0, 'closed again')
    assert.equal(toggle(m, first).textContent, 'Edit')
  })

  it('opens a new doc, and opens a doc by itself, with the keyboard in its text, when the text is what is wrong', async () => {
    const m = await open(ownerWorld(withDetail()))

    await m.press(m.button('Add doc'))

    const added = doc(m, 2)

    assert.equal(toggle(m, added).getAttribute('aria-expanded'), 'true')
    ok(focused(m) === added.querySelector('input[type="text"]'), 'the title first')

    await m.setValue(added.querySelector('input[type="text"]')!, 'A second doc')
    await m.press(toggle(m, added))
    await m.press(m.button('Save'))

    assert.equal(toggle(m, added).getAttribute('aria-expanded'), 'true', 'its text is empty, so it opened')
    ok(focused(m) === added.querySelector('textarea'), 'the keyboard is in the text of the new doc')
    assert.match(added.textContent!, /Write the doc, or remove it/)
  })

  it('saves a doc that is folded, with its text', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))

    await m.setValue(doc(m, 1).querySelector('input[aria-label="Title, doc 1"]')!, 'How releases work, renamed')
    await m.press(m.button('Save'), 5)

    const docs = m.calls.find((c) => c.method === 'PUT')!.body!.docs as Array<Record<string, unknown>>

    assert.deepEqual(docs[0], { id: 101, slug: 'how-it-works', title: 'How releases work, renamed', module_link: null, body: '# How\n\nText' })
    assert.equal(stored.docs[0].body, '# How\n\nText')
  })
})

/**
 * A server that checks the revision of a status change as the real one does: a different revision answers 409 and changes nothing, the same one changes the status and moves the
 * revision on. Saves are kept as in `keeping`. A form that sent a stale revision (or none) is told so.
 */
function checking(stored: ReleaseDetailWithDocs): ReleasesWorld['answers'] {
  return {
    ...keeping(stored),
    'POST /releases/12/status': (call: Call) => {
      const body = call.body as { to: ReleaseDetailWithDocs['status']; rev?: number }

      if (body.rev !== undefined && body.rev !== stored.rev) return failure(409, 'Someone else changed this release. Reload it and try again')

      stored.status = body.to
      stored.rev = (stored.rev ?? 0) + 1

      return stored
    },
  }
}

describe('a status change and the revision', () => {
  it('sends the revision the editor read, and after a save the new one, so a Save followed by Publish and a Withdraw never meet themselves', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: checking(stored) }))

    await m.setValue(m.field('Title')!, 'Releases, docs and search')
    await m.press(m.button('Save'), 5)

    assert.equal(stored.rev, 4, 'the save moved the revision on')

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 5)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'published', rev: 4 }], 'the publish carried the revision the save was answered with')
    assert.equal(stored.status, 'published')
    assert.equal(m.k.one('[data-notice="plain"]')!.textContent, 'Published, and visible to everyone')
    absent(m.dialog(), 'it is not on the page')

    await m.press(m.k.one('button[data-action="withdraw"]'))
    await m.setValue(m.dialog()!.querySelector('textarea')!, 'Listed a feature that was not shipped')
    await m.press(m.button('Withdraw', m.dialog()!), 5)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'published', rev: 4 }, { to: 'withdrawn', reason: 'Listed a feature that was not shipped', rev: 5 }], 'and the withdrawal the one the publish was answered with')
    assert.equal(stored.status, 'withdrawn')
  })

  it('holds the revision the server answered a save with even when the read that follows the save fails, so Publish after Save still does not meet itself', async () => {
    const stored = withDetail()
    const server = checking(stored)!
    let saved = false
    const m = await open(ownerWorld(stored, {
      answers: {
        ...server,
        'PUT /releases/12': (call: Call) => {
          saved = true

          return (server['PUT /releases/12'] as (call: Call) => unknown)(call)
        },
        // The connection drops once the save has gone through: the editor's read of the release fails. The reader's read of the same version is untouched.
        'GET /releases/1.2.0': (call: Call) => (call.query.get('include') === 'docs' ? (saved ? failure(500, 'The server fell over') : stored) : current()),
      },
    }))

    await m.setValue(m.field('Title')!, 'Saved, then the read fails')
    await m.press(m.button('Save'), 6)

    assert.equal(stored.rev, 4, 'the save went through')
    assert.match(m.k.one('[data-notice="plain"]')!.textContent!, /Saved/, 'and it is told so, even though the release could not be read again')
    ok(m.k.one('[data-editor]'), 'the editor is still there: a failed refresh does not take it away')
    assert.equal((m.field('Title') as HTMLInputElement).value, 'Saved, then the read fails')

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 5)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'published', rev: 4 }], 'the revision the save was answered with, not the stale one the editor read')
    assert.equal(stored.status, 'published')
  })

  it('tells a 409 on a status change in the words of a stale save, with Reload, changes nothing on screen, and keeps what was typed and not saved', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: checking(stored) }))

    // Somebody else saves after this form was read: the server is now at revision 9.
    stored.rev = 9
    stored.title = 'Their title'

    await m.setValue(m.field('Title')!, 'My unsaved title')
    await m.press(m.k.one('button[data-action="publish"]'))

    assert.match(m.dialog()!.textContent!, /Your unsaved changes are not part of it\./, 'the question says what the status change does not carry')

    const reads = m.calls.filter((c) => c.method === 'GET').length

    await m.press(m.button('Publish', m.dialog()!), 4)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'published', rev: 3 }], 'the revision the form read')
    assert.equal(stored.status, 'draft', 'the server changed nothing')
    absent(m.dialog(), 'the question is closed')
    assert.match(m.k.one('[role="alert"]')!.textContent!, /Someone else changed this release\. Reload it and try again/)
    ok(m.button('Reload'), 'with the one button that reads it again')
    assert.equal((m.field('Title') as HTMLInputElement).value, 'My unsaved title', 'what was typed is still there')
    assert.equal(m.calls.filter((c) => c.method === 'GET').length, reads, 'and the page did not read anything again: nothing on screen changed')
    assert.match(m.text(), /You have unsaved changes/)

    await m.press(m.button('Reload'), 4)

    assert.equal((m.field('Title') as HTMLInputElement).value, 'Their title', 'Reload shows what the server holds now')
    ok(m.calls.filter((c) => c.method === 'GET').length > reads, 'the page read again')
  })

  it('keeps unsaved text through a status change that succeeds, and holds the revision it was answered with', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: checking(stored) }))

    await m.setValue(m.field('Title')!, 'Typed, not saved')
    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 5)

    assert.equal(stored.status, 'published')
    assert.equal(stored.title, 'Releases and docs', 'the stored release is as it was: only its status moved')
    assert.equal((m.field('Title') as HTMLInputElement).value, 'Typed, not saved', 'the form kept what was typed')
    assert.match(m.text(), /You have unsaved changes/)

    // The typed text can still be saved, with the revision the status change moved on to.
    await m.press(m.button('Save'), 5)

    const put = m.calls.find((c) => c.method === 'PUT')!

    assert.equal((put.body as { rev: number }).rev, 4)
    assert.equal(stored.title, 'Typed, not saved')
  })

  it('does not send a revision when the editor holds none, so a server without the check is not asked for it', async () => {
    const stored = { ...withDetail(), rev: null }
    const m = await open(ownerWorld(stored, { answers: { 'POST /releases/12/status': () => stored } }))

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 4)

    assert.deepEqual(posts(m).map((c) => c.body), [{ to: 'published' }], 'no revision key at all, not a zero')
  })
})

describe('the words on the screen', () => {
  /** CONTRACT.md section 0 rule 6: words a person does not use. "Platform owner" is allowed where the screen has to say who can publish; "owner" alone is not. */
  const BANNED = /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b/i
  const EMOJI = /\p{Extended_Pictographic}/u

  /** Everything a person reads or hears on the page: its text, and the labels, hints and titles that carry text a screen reader speaks. */
  const spoken = (m: Mounted): string => [
    m.text(),
    ...m.k.all('[aria-label], [placeholder], [title]').flatMap((el) => [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')]),
  ].filter(Boolean).join(' | ').replace(/platform owners?/gi, '')

  const clean = (m: Mounted, where: string) => {
    const said = spoken(m)

    assert.doesNotMatch(said, BANNED, `${where}: a word that is not used on screen`)
    assert.doesNotMatch(said, /\bowners?\b/i, `${where}: "owner" is only said as "platform owner"`)
    assert.doesNotMatch(said, /!/, `${where}: no exclamation marks`)
    assert.doesNotMatch(said, EMOJI, `${where}: no emoji`)
    ok(said.length > 100, `${where}: there was something to read`)
  }

  it('uses none of them, no exclamation marks and no emoji, for a reader in every part of the screen', async () => {
    const m = await mountReleases(readerWorld({ search: (q) => ({ query: q, results: [], truncated: false }) }))

    clean(m, 'the notes')

    await m.press(m.button('Search'))
    await m.setValue(m.k.one('input[role="combobox"]')!, 'zzz')
    await m.settle(4, 150)
    clean(m, 'the search')

    await m.k.press('Escape')
    await m.settle(3)
    await m.press(m.k.one('[role="tab"]:not([aria-selected="true"])'))
    clean(m, 'the docs')
  })

  it('uses none of them for a platform owner in the editor, in the question before a change, and in the form for a new release', async () => {
    const stored = editable('draft')
    const m = await mountReleases(readerWorld({ summary: ownerSummary(), edits: { '1.2.0': stored }, modules: [MODULE.hrms], answers: { 'POST /releases/12/status': () => stored } }))

    await m.press(m.button('Edit'))
    clean(m, 'the editor')

    await m.press(m.k.one('button[data-action="publish"]'))
    clean(m, 'the question before publishing')
    await m.press(m.button('Cancel', m.dialog()!))
    await m.press(m.k.one('button[aria-label="Remove doc 1"]'))
    clean(m, 'the question before removing a doc that has text')
    await m.press(m.button('Keep', m.dialog()!))
    await m.press(m.button('Close'))
    await m.press(m.buttons().filter((el) => m.nameOf(el) === 'New release')[0])
    clean(m, 'the form for a new release')
  })
})

describe('what a person never sees in the source of the page', () => {
  it('draws a doc\'s hostile text as text and gives the page no script, frame or image of the author\'s', async () => {
    const hostile = '# Notes\n\n<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1)) ![p](https://evil.example/p.png)\n\n[good](https://example.com)'
    const m = await mountReleases(readerWorld({ docs: { '1.2.0/how-it-works': docPage('1.2.0', 'how-it-works', 'Notes', hostile) } }), { search: 'tab=docs' })
    const body = m.k.one('[data-markdown]')!

    assert.equal(body.querySelectorAll('script, img, iframe, style, svg').length, 0)
    assert.equal(Array.from(body.querySelectorAll('a')).map((a) => a.getAttribute('href')).join(), 'https://example.com')
    assert.match(body.textContent!, /<script>alert\(1\)<\/script>/)
    assert.equal(Array.from(body.querySelectorAll('*')).some((el) => Array.from(el.attributes).some((attribute) => /^on/i.test(attribute.name))), false)
  })
})

/**
 * The second round on this screen: what a review against the Web Interface Guidelines found (23 December). Each describe below is one finding, written before it was fixed and shown to
 * fail on the code as it was. What they assert is what a person at a keyboard, or with a screen reader, meets, not how the code does it.
 */

const undoers: Array<() => void> = []

afterEach(() => { while (undoers.length > 0) undoers.pop()!() })

/**
 * What a real browser does with the keyboard and the fake one does not: a button that is disabled or taken off the page cannot keep it (it falls back to the page, the focus fixup of the
 * HTML standard), and `focus()` on a disabled control does nothing. A test of where the keyboard ends up calls this first, or it would pass on a page that loses it.
 */
function likeABrowser(m: Mounted) {
  const w = m.k.w
  const doc = w.document
  const proto = w.HTMLElement.prototype
  const original = proto.focus
  const toPage = () => { Object.defineProperty(doc, 'activeElement', { value: doc.body, configurable: true }) }

  proto.focus = function focus(this: HTMLElement, ...rest: unknown[]) {
    if ((this as HTMLButtonElement).disabled === true) return

    ;(original as (...args: unknown[]) => void).apply(this, rest)
  }

  const watcher = new w.MutationObserver(() => {
    const active = doc.activeElement as HTMLElement | null

    if (active && active !== doc.body && (!active.isConnected || (active as HTMLButtonElement).disabled === true)) toPage()
  })

  watcher.observe(doc.body, { attributes: true, childList: true, subtree: true })
  toPage()
  undoers.push(() => { watcher.disconnect(); proto.focus = original })
}

describe('the browser is asked before text that is not saved is thrown away', () => {
  /** What a refresh or a closed tab does: the browser asks the page whether it may go, and the page can say no. */
  const refusing = (m: Mounted) => {
    const event = new m.k.w.Event('beforeunload', { cancelable: true })

    m.k.w.dispatchEvent(event)

    return event.defaultPrevented
  }

  it('says no to a refresh or a closed tab while the form holds text that is not saved, and stops once the text is saved or the editor is closed', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))

    assert.equal(refusing(m), false, 'nothing has been typed')

    await m.setValue(m.field('Title')!, 'Typed, not saved')

    assert.equal(refusing(m), true, 'text that is not saved would be lost')

    await m.press(m.button('Save'), 5)

    assert.equal(stored.title, 'Typed, not saved', 'the server holds it now')
    assert.equal(refusing(m), false, 'so there is nothing left to lose')

    await m.setValue(m.field('Title')!, 'Typed again')

    assert.equal(refusing(m), true, 'text typed after a save is not saved')

    await m.press(m.button('Close'))
    await m.press(m.button('Leave without saving', m.dialog()!))

    assert.equal(m.k.all('[data-editor]').length, 0)
    assert.equal(refusing(m), false, 'the editor is gone and so is its question')
  })

  it('does the same in the form of a new release, and stops when it is cancelled', async () => {
    const m = await mountReleases(ownerWorld(editable('published'), { list: ROWS }))

    await m.press(m.buttons().filter((el) => m.nameOf(el) === 'New release')[0])

    assert.equal(refusing(m), false, 'nothing has been typed')

    await m.setValue(m.field('Title')!, 'Payroll')

    assert.equal(refusing(m), true, 'a title that is typed and not saved would be lost')

    await m.press(m.button('Cancel'))
    await m.press(m.button('Leave without saving', m.dialog()!))

    assert.equal(m.k.all('[data-editor]').length, 0)
    assert.equal(refusing(m), false, 'the form is gone and so is its question')
  })

  it('does not say no about text the server already holds when the read that follows the save fails', async () => {
    const stored = withDetail()
    const server = keeping(stored)!
    let saved = false
    const m = await open(ownerWorld(stored, {
      answers: {
        ...server,
        'PUT /releases/12': (call: Call) => {
          saved = true

          return (server['PUT /releases/12'] as (call: Call) => unknown)(call)
        },
        // The connection drops once the save has gone through: the editor's read of the release fails.
        'GET /releases/1.2.0': (call: Call) => (call.query.get('include') === 'docs' ? (saved ? failure(500, 'The server fell over') : stored) : current()),
      },
    }))

    await m.setValue(m.field('Title')!, 'Saved, then the read fails')

    assert.equal(refusing(m), true, 'it is not saved yet')

    await m.press(m.button('Save'), 6)

    assert.equal(stored.rev, 4, 'the save went through')
    assert.match(m.k.one('[data-notice="plain"]')!.textContent!, /Saved/)
    assert.equal(refusing(m), false, 'what the server holds is not lost, even though the page could not read it back')
    assert.doesNotMatch(m.text(), /You have unsaved changes/, 'and the page does not say that it is')
  })
})

describe('the search shows only the answer to what is typed now', () => {
  const HIT = { type: 'doc' as const, version: '1.1.0', title: 'Apply for leave', excerpt: 'Open Leave.', module_label: 'HRMS', kind: null, slug: 'leave-guide' }
  const THREE = [
    { type: 'line' as const, version: '1.2.0', title: 'First hit', excerpt: 'About first.', module_label: 'HRMS', kind: 'fixed' as const, slug: null },
    { type: 'line' as const, version: '1.2.0', title: 'Second hit', excerpt: 'About second.', module_label: 'HRMS', kind: 'new' as const, slug: null },
    { type: 'line' as const, version: '1.1.0', title: 'Third hit', excerpt: 'About third.', module_label: 'HRMS', kind: 'new' as const, slug: null },
  ]

  it('shows no hits, and Enter opens nothing, once the box is emptied or while the answer to the next words is on its way', async () => {
    let wait: Promise<void> | null = null
    const m = await mountReleases(readerWorld({
      answers: {
        'GET /releases/search': async (call: Call) => {
          if (wait) await wait

          return { query: call.query.get('q'), truncated: false, results: [HIT] }
        },
      },
    }))

    await m.press(m.button('Search'))

    const input = m.k.one('input[role="combobox"]') as HTMLInputElement

    await m.setValue(input, 'leave')
    await m.settle(4, 150)

    assert.equal(m.k.all('[role="option"]').length, 1, 'the answer to "leave" is shown')

    await m.setValue(input, '')
    await m.settle(2, 100)

    assert.equal(m.k.all('[role="option"]').length, 0, 'an emptied box shows no hits')
    assert.equal(m.k.one('[data-search-status]')!.textContent, 'Type at least 2 characters')

    await m.k.press('Enter', input)
    await m.settle(2)

    ok(m.dialog(), 'Enter opened nothing: the dialog is still there')
    absent(query(m).get('doc'), 'and nothing was chosen')

    await m.setValue(input, 'leave')
    await m.settle(4, 150)

    assert.equal(m.k.all('[role="option"]').length, 1, 'the answer to "leave" is shown again')

    let release!: () => void

    wait = new Promise<void>((resolve) => { release = resolve })

    await m.setValue(input, 'leaves')
    await m.settle(3, 150)

    assert.equal(m.k.one('[data-search-status]')!.textContent, 'Searching', 'the question is out')
    assert.equal(m.k.all('[role="option"]').length, 0, 'the answer to the old words is not shown as the answer to the new ones')

    await m.k.press('Enter', input)
    await m.settle(2)

    ok(m.dialog(), 'Enter opens nothing until the answer is in')
    absent(query(m).get('doc'), 'and nothing was chosen')

    release()
    await m.settle(4, 100)

    assert.equal(m.k.all('[role="option"]').length, 1, 'the answer is shown once it is in')

    await m.k.press('Enter', input)
    await m.settle(3)

    assert.equal(query(m).get('doc'), 'leave-guide', 'and Enter opens it')
    absent(m.dialog(), 'the dialog is closed')
  })

  it('scrolls the highlighted hit into view, as little as it takes, when the arrow keys move it', async () => {
    const seen: Array<{ id: string; arg: unknown }> = []
    const m = await mountReleases(readerWorld({ search: (q) => ({ query: q, truncated: false, results: THREE }) }))
    const proto = m.k.w.Element.prototype as { scrollIntoView: (this: Element, arg?: unknown) => void }
    const original = proto.scrollIntoView

    proto.scrollIntoView = function scrollIntoView(this: Element, arg?: unknown) { seen.push({ id: this.id, arg }) }
    undoers.push(() => { proto.scrollIntoView = original })

    await m.press(m.button('Search'))

    const input = m.k.one('input[role="combobox"]') as HTMLInputElement

    await m.setValue(input, 'hit')
    await m.settle(4, 150)

    const options = m.k.all('[role="option"]')

    assert.equal(options.length, 3)

    await m.k.press('ArrowDown', input)
    await m.k.press('ArrowDown', input)
    await m.k.press('ArrowUp', input)
    await m.settle(1)

    const onOptions = seen.filter((call) => options.some((option) => option.id === call.id))

    assert.deepEqual(onOptions.map((call) => [call.id, call.arg]), [[options[1].id, { block: 'nearest' }], [options[2].id, { block: 'nearest' }], [options[1].id, { block: 'nearest' }]])
  })
})

describe('the docs of a version and the keyboard', () => {
  it('leaves the keyboard on the Doc select when a doc is chosen from it, so the next arrow key chooses the next doc, and starts at the title when the list is used', async () => {
    const m = await mountReleases(readerWorld(), { search: 'tab=docs' })
    const select = m.k.one('[data-docs] select') as HTMLSelectElement

    select.focus()
    await m.setValue(select, 'leave-guide')
    await m.settle(4)

    assert.equal(query(m).get('doc'), 'leave-guide')
    assert.equal(m.k.one('[data-reading]')!.getAttribute('data-reading'), 'leave-guide', 'the doc was changed')
    same(focused(m), select, 'and the keyboard is still on the select')

    // A click on a button gives it the keyboard, as it does in a browser (the fake one does not).
    const entry = m.k.one('[data-doc="how-it-works"]')!

    entry.focus()
    await m.press(entry)
    await m.settle(4)

    assert.equal(m.k.one('[data-reading]')!.getAttribute('data-reading'), 'how-it-works')
    same(focused(m), m.k.one('[data-reading] h3'), 'a doc chosen from the list starts at its title')
  })
})

describe('the list of versions failing', () => {
  it('says so where a narrow window sees it too, with a way to try again', async () => {
    const m = await mountReleases(readerWorld({ list: failure(500, 'The server fell over') }))

    await m.settle(3)

    const notices = m.k.all('[data-notice="error"]').filter((el) => /versions could not be loaded/.test(el.textContent ?? ''))

    ok(notices.length >= 1, 'the sentence is on the page')

    const outside = notices.find((el) => el.closest('nav[aria-label="Versions"]') === null)

    ok(outside, 'one of them is outside the column that a narrow window hides')

    const before = gets(m, '/releases').length

    await m.press(m.button('Try again', outside))

    ok(gets(m, '/releases').length > before, 'Try again asks again')
  })
})

describe('the keyboard does not fall out of the editor', () => {
  const threeChanges = () => detailForEdit('1.2.0', [line('new', 'First', { id: 41 }), line('fixed', 'Second', { id: 42 }), line('improved', 'Third', { id: 43 })], [], { status: 'draft', title: 'Releases and docs', id: 12, release_date: '2026-12-23' })
  const twoDocs = () => detailForEdit('1.2.0', [line('new', 'First', { id: 41 })], [{ ...docIndex('how-it-works', 'How releases work'), body: 'Text' }, { ...docIndex('leave-guide', 'Apply for leave'), body: 'Open Leave.' }], { status: 'draft', title: 'Releases and docs', id: 12, release_date: '2026-12-23' })
  const control = (m: Mounted, label: string) => m.k.one(`button[aria-label="${label}"]`) as HTMLButtonElement

  it('stays on a move button that still works when a change reaches the top, and when it reaches the bottom', async () => {
    const m = await open(ownerWorld(threeChanges()))

    likeABrowser(m)
    control(m, 'Move change 3 up').focus()
    await m.press(control(m, 'Move change 3 up'))

    same(focused(m), control(m, 'Move change 2 up'), 'in the middle the same button is still the one to press again')

    await m.press(focused(m))

    same(focused(m), control(m, 'Move change 1 down'), 'at the top the keyboard moves to the button that still works')
    assert.equal((focused(m) as HTMLButtonElement).disabled, false)

    await m.press(focused(m))
    await m.press(focused(m))

    same(focused(m), control(m, 'Move change 3 up'), 'and at the bottom to the other one')
    assert.equal((focused(m) as HTMLButtonElement).disabled, false)
    assert.deepEqual(m.k.all('[data-change] input[aria-label^="Title"]').map((el) => (el as HTMLInputElement).value), ['First', 'Second', 'Third'], 'two steps up and two steps down put the row back where it began')
  })

  it('does the same for docs', async () => {
    const m = await open(ownerWorld(twoDocs()))

    likeABrowser(m)
    control(m, 'Move doc 1 down').focus()
    await m.press(control(m, 'Move doc 1 down'))

    same(focused(m), control(m, 'Move doc 2 up'), 'at the bottom the keyboard moves to the button that still works')
    assert.equal((focused(m) as HTMLButtonElement).disabled, false)

    await m.press(focused(m))

    same(focused(m), control(m, 'Move doc 1 down'), 'and back at the top to the other one')
  })

  it('starts at the heading of the editor when it opens, because the button that opened it is gone', async () => {
    const m = await mountReleases(ownerWorld(editable('published')))

    likeABrowser(m)

    const edit = m.button('Edit') as HTMLButtonElement

    edit.focus()
    await m.press(edit)

    const heading = m.k.one('[data-editor] h2')!

    assert.match(heading.textContent!, /Edit 1\.2\.0/)
    assert.equal(heading.getAttribute('tabindex'), '-1', 'a heading the keyboard can be put on, not one it can tab to')
    same(focused(m), heading, 'the keyboard is on it')
  })

  it('goes to Save when the button that asked for a status change is gone once the change is made', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: checking(stored) }))

    likeABrowser(m)

    const publish = m.k.one('button[data-action="publish"]') as HTMLButtonElement

    publish.focus()
    await m.press(publish)
    await m.press(m.button('Publish', m.dialog()!), 5)

    assert.equal(stored.status, 'published')
    absent(m.k.one('button[data-action="publish"]'), 'the button that asked is no longer offered')
    same(focused(m), m.button('Save', m.k.one('.sticky')!), 'the keyboard is on Save')
  })

  it('keeps the keyboard on Save through a save: the button is disabled while the request is out, and a disabled button takes the keyboard with it', async () => {
    const stored = withDetail()
    const server = keeping(stored)!
    let arrive!: () => void
    const wait = new Promise<void>((resolve) => { arrive = resolve })
    const m = await open(ownerWorld(stored, {
      answers: {
        ...server,
        // The server takes its time, as a real one does: the button is disabled for as long as the request is out.
        'PUT /releases/12': async (call: Call) => {
          await wait

          return (server['PUT /releases/12'] as (call: Call) => unknown)(call)
        },
      },
    }))

    likeABrowser(m)
    await m.setValue(m.field('Title')!, 'Renamed')

    const save = m.button('Save', m.k.one('.sticky')!) as HTMLButtonElement

    save.focus()
    await m.press(save, 2)

    const saving = m.button('Saving', m.k.one('.sticky')!) as HTMLButtonElement | null

    ok(saving, 'the request is out and the button says so')
    assert.equal(saving.disabled, true, 'it is disabled')
    ok(focused(m) !== saving, 'and a disabled button has lost the keyboard, as it does in a browser')

    arrive()
    await m.settle(5)

    assert.equal(stored.title, 'Renamed', 'it was saved')
    same(focused(m), m.button('Save', m.k.one('.sticky')!), 'and Save has the keyboard again')
  })

  it('goes back to the version it came from when the editor closes', async () => {
    const m = await open(ownerWorld(editable('published')))

    likeABrowser(m)

    const close = m.button('Close') as HTMLButtonElement

    close.focus()
    await m.press(close)

    absent(m.k.one('[data-editor]'), 'the editor is closed')
    same(focused(m), m.k.one('[data-strip] h2'), 'the keyboard is on the heading of the version')
  })

  it('goes back to what was on the page when the form of the first release is cancelled', async () => {
    const m = await mountReleases({ summary: summary({ viewer: { can_manage: true } }), list: [] })

    likeABrowser(m)

    const make = m.buttons().filter((el) => m.nameOf(el) === 'New release')[0] as HTMLButtonElement

    make.focus()
    await m.press(make)

    same(focused(m), m.k.one('[data-editor] h2'), 'the new release starts at its heading')

    const cancel = m.button('Cancel') as HTMLButtonElement

    cancel.focus()
    await m.press(cancel)

    ok(m.k.one('[data-empty]'), 'the page without releases is back')
    same(focused(m), m.k.one('[data-empty] p'), 'the keyboard is on its sentence')
  })
})

describe('what the editor says after a save, to a screen reader', () => {
  it('says "Saved" in a live region that was already on the page, so that it is announced', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))
    const region = m.k.one('[data-live="feedback"]')

    ok(region, 'the live region is on the page before anything is said')
    assert.equal(region.getAttribute('role'), 'status')
    assert.equal((region.textContent ?? '').trim(), '', 'and it is empty')

    await m.setValue(m.field('Title')!, 'Renamed')
    await m.press(m.button('Save'), 5)

    same(m.k.one('[data-live="feedback"]'), region, 'it is the same element, not a new one')
    assert.equal(region.textContent, 'Saved')
    absent(region.querySelector('[role]'), 'the message in it has no role of its own: one that appears already filled is the one that is not announced')
  })

  it('does the same after a status change', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: checking(stored) }))
    const region = m.k.one('[data-live="feedback"]')

    ok(region, 'the live region is on the page before anything is said')

    await m.press(m.k.one('button[data-action="publish"]'))
    await m.press(m.button('Publish', m.dialog()!), 5)

    same(m.k.one('[data-live="feedback"]'), region, 'it is the same element')
    assert.equal(region.textContent, 'Published, and visible to everyone')
  })
})

describe('removing a doc that has text', () => {
  it('asks first, says what is lost, and removes it only when told to', async () => {
    const stored = withDetail()
    const m = await open(ownerWorld(stored, { answers: keeping(stored) }))

    likeABrowser(m)

    const remove = m.k.one('button[aria-label="Remove doc 1"]') as HTMLButtonElement

    remove.focus()
    await m.press(remove)

    ok(m.dialog(), 'a question is on the page')
    assert.match(m.dialog()!.textContent!, /How releases work/, 'it names the doc')
    assert.match(m.dialog()!.textContent!, /11 characters of text/, 'and says how much text is lost')
    assert.deepEqual(m.buttons(m.dialog()!).map((el) => m.nameOf(el)), ['Keep', 'Remove'])
    assert.equal(m.k.all('[data-doc-editor]').length, 1, 'asking removes nothing')

    await m.press(m.button('Keep', m.dialog()!))

    absent(m.dialog(), 'the question is closed')
    assert.equal(m.k.all('[data-doc-editor]').length, 1, 'the doc is still there')
    same(focused(m), remove, 'and the keyboard is back on the button that asked')

    await m.press(remove)
    await m.press(m.button('Remove', m.dialog()!), 3)

    absent(m.dialog(), 'the question is closed')
    assert.equal(m.k.all('[data-doc-editor]').length, 0, 'the doc is gone from the form')

    await m.press(m.button('Save'), 5)

    assert.deepEqual(m.calls.find((c) => c.method === 'PUT')!.body!.docs, [], 'and from the release once it is saved')
  })

  it('removes a doc that has no text at once, and a change is never asked about', async () => {
    const m = await open(ownerWorld(withDetail()))

    await m.press(m.button('Add doc'))

    assert.equal(m.k.all('[data-doc-editor]').length, 2)

    await m.press(m.k.one('button[aria-label="Remove doc 2"]'))

    absent(m.dialog(), 'nothing was asked: there was nothing to lose')
    assert.equal(m.k.all('[data-doc-editor]').length, 1)

    await m.press(m.k.one('button[aria-label="Remove change 2"]'))

    absent(m.dialog(), 'a change goes at once: nothing is saved until Save')
    assert.equal(m.k.all('[data-change]').length, 1)
  })
})

describe('the headings of a doc nest under its title', () => {
  const SOURCE = '# one\n\n## two\n\n### three\n\n#### four\n\n> ## quoted'
  const HEADINGS = '[data-markdown] h1, [data-markdown] h2, [data-markdown] h3, [data-markdown] h4, [data-markdown] h5, [data-markdown] h6'

  it('draws the doc\'s own headings below the level it is given, keeps their ids, and stops at h6', async () => {
    const k = await kit()
    const { SafeMarkdown } = await import('../../components/domain/releases/safe-markdown')

    await k.render(k.h(SafeMarkdown, { source: SOURCE }))

    assert.deepEqual(k.all(HEADINGS).map((h) => h.tagName), ['H2', 'H3', 'H4', 'H5', 'H3'], 'with no offset a "#" is an h2, as before')

    await k.render(k.h(SafeMarkdown, { source: SOURCE, headingOffset: 2 }))

    assert.deepEqual(k.all(HEADINGS).map((h) => h.tagName), ['H4', 'H5', 'H6', 'H6', 'H5'], 'two levels down, and there is no h7')
    assert.deepEqual(k.all(HEADINGS).map((h) => h.id), ['doc-one', 'doc-two', 'doc-three', 'doc-four', 'doc-quoted'], 'the anchors do not move')
    assert.match(k.one('[data-markdown] h4')!.className, /text-xl/, 'and a "#" keeps the size of a "#"')
  })

  it('has one h3 for the title of the doc and no heading above it in the doc itself', async () => {
    const m = await mountReleases(readerWorld(), { search: 'tab=docs' })
    const article = m.k.one('[data-reading]')!

    assert.deepEqual(Array.from(article.querySelectorAll('h1, h2, h3')).map((h) => h.tagName), ['H3'], 'only the title is at h3 or above')
  })
})
