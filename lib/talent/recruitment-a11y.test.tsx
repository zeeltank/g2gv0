import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { mountScreen } from './recruitment-bulk-kit'

/**
 * Two things axe found on the REAL Recruitment screen on 23 Dec 2026 and that must not come back:
 *  - every icon-only "..." menu on a row had no accessible name (a screen reader said "button, menu"), so it did not say WHOSE actions it opens;
 *  - the bulk bar's "Move Stage" and "More" buttons were 16 px high next to the three new buttons that are 24 px (WCAG 2.5.8 target size).
 * The screen is mounted with its real hooks, services and API client; only `fetch` is replaced by the stand-in backend of the bulk kit.
 */

let active: Awaited<ReturnType<typeof mountScreen>> | null = null

afterEach(async () => {
  active?.screen.restore()
  active = null
  await disposeAll()
})

type Opened = Awaited<ReturnType<typeof mountScreen>>

async function openTable(): Promise<Opened> {
  const opened = await mountScreen({})
  active = opened
  const toggle = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Table')
  assert.ok(toggle, 'the Table view is offered')
  await opened.k.click(toggle)
  await opened.k.tick(40)
  return opened
}

const nameOf = (opened: Opened, el: Element) => (el.getAttribute('aria-label') ?? opened.ui.textOf(el)).trim()

describe('the Recruitment table is usable with a screen reader', () => {
  it('every row menu says whose actions it opens', async () => {
    const opened = await openTable()
    const rows = opened.k.all('tbody tr')
    assert.ok(rows.length > 0, 'the table has rows')

    for (const row of rows) {
      const menus = Array.from(row.querySelectorAll('button[aria-haspopup="menu"]'))
      assert.ok(menus.length >= 1, 'each row has its actions menu')
      for (const menu of menus) {
        const name = nameOf(opened, menu)
        assert.match(name, /^Actions for .+/, `the row menu is named, got "${name}"`)
        assert.ok(!/undefined|null|\[object/i.test(name), `the name has a real person in it, got "${name}"`)
      }
    }
  })

  it('the names differ from row to row, so two rows are never read the same', async () => {
    const opened = await openTable()
    const names = opened.k.all('tbody tr').flatMap((row) => Array.from(row.querySelectorAll('button[aria-haspopup="menu"]')).map((menu) => nameOf(opened, menu)))
    assert.ok(names.length >= 2, 'at least two rows')
    assert.equal(new Set(names).size, names.length, `every name is unique: ${names.join(' | ')}`)
  })
})

describe('the bulk bar has one size for every button', () => {
  it('Move Stage, Assign Recruiter, Send Email, Add Tag and More are all at least 24 px high', async () => {
    const opened = await openTable()
    for (const label of ['Move Stage', 'Assign Recruiter', 'Send Email', 'Add Tag', 'More']) {
      const button = opened.k.all('button').find((candidate) => opened.ui.textOf(candidate) === label)
      assert.ok(button, `"${label}" is on the bar`)
      assert.match(button.getAttribute('class') ?? '', /\bmin-h-6\b/, `"${label}" keeps a 24 px minimum height`)
      assert.match(button.getAttribute('class') ?? '', /focus-visible:ring-2/, `"${label}" shows a focus ring for the keyboard`)
    }
  })
})
