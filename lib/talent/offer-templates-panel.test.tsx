import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure } from './my-talent-kit'
import { NOT_ALLOWED, SINGLE, TEACHER, VISITING, helpers, openPanel, type PanelScreen } from './offer-templates-kit'

/**
 * Administration > Templates, the list. The REAL panel, hooks, service and API client in a fake browser; only `fetch` is a stand-in, answering in the contract's shapes.
 */

let active: PanelScreen | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.screen.restore()
  active = null
  await disposeAll()
})

async function open(options: Parameters<typeof openPanel>[0] = {}) {
  active = await openPanel(options)
  return { ...active, ui: await helpers(active) }
}

function hold() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  releases.push(release)
  return { promise, release }
}

const LIST = '/talent/admin/offer-templates'

describe('the list', () => {
  it('shows each template with its title, status, how many offers use it and when it last changed, in plain words', async () => {
    const { ui, k } = await open()
    const page = ui.text()

    assert.match(page, /Offer letter templates/)
    assert.match(page, /The letters your organisation sends with an offer\. A template that is archived stays usable by the offers already using it\./)

    const heads = k.all('th').map((cell) => ui.textOf(cell))
    assert.deepEqual(heads, ['Title', 'Status', 'Used in', 'Last changed'])

    const rows = k.all('tbody tr').map((row) => Array.from(row.querySelectorAll('td')).map((cell) => ui.textOf(cell)))
    assert.deepEqual(rows, [ // active first, as the server orders them
      ['Teacher offer letter Created by Meera Shah', 'Active', '3 offers', '12 Jan 2027'],
      ['Support staff Created by Dev Patel', 'Active', '1 offer', '31 Dec 2026'],
      ['Visiting faculty', 'Archived', 'No offers yet', '2 Dec 2026'],
    ])
    assert.ok(ui.button('New template'), 'and a way to add one')
    assert.equal(k.one('table')?.getAttribute('aria-label'), 'Offer letter templates', 'the table is named for a screen reader')
  })

  it('writes no id on the page', async () => {
    const { ui } = await open()
    for (const id of [TEACHER.id, VISITING.id, SINGLE.id]) assert.ok(!ui.text().includes(String(id)), `${id} is on the page`)
  })

  it('asks for the list once, with nothing that names an organisation or a person, and only the list (no details, no preview, until a template is opened)', async () => {
    const { screen } = await open()
    assert.deepEqual(screen.calls.map((call) => `${call.method} ${call.path.slice(call.path.indexOf(LIST))}`), [`GET ${LIST}`])
    assert.equal(screen.calls[0].search, '')
    assert.equal(screen.calls[0].headers.Authorization, 'Bearer test-token')
  })

  it('uses sentence case for its column heads: no uppercase, no tracking', async () => {
    const { k } = await open()
    for (const cell of k.all('th')) {
      assert.match(cell.className, /normal-case/)
      assert.match(cell.className, /tracking-normal/)
      assert.doesNotMatch(cell.className, /uppercase|tracking-wide/)
    }
  })

  it('opens a template from its title, which is a real button a keyboard can reach', async () => {
    const { ui, k, screen } = await open()
    const title = k.all('tbody button').find((candidate) => ui.textOf(candidate) === 'Teacher offer letter')
    assert.ok(title, 'the title is a button')
    assert.notEqual(title.getAttribute('tabindex'), '-1')
    await k.click(title)
    await k.tick(80)
    assert.ok(ui.sheet(), 'the side sheet is open')
    assert.equal(ui.calls('GET', `${LIST}/${TEACHER.id}`).length, 1)
    assert.equal(screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith(`${LIST}/${VISITING.id}`)).length, 0, 'only the one that was opened')
  })

  it('shows loading skeletons while the list is on its way', async () => {
    const gate = hold()
    const { ui, k } = await open({ respond: async (call) => { if (call.method === 'GET' && call.path.endsWith(LIST)) await gate.promise; return undefined }, settle: 20 })
    const busy = k.one('[aria-busy="true"]')
    assert.ok(busy, 'a busy region is drawn')
    assert.match(ui.textOf(busy), /Loading the letter templates…/)
    assert.equal(k.all('table').length, 0)
    gate.release()
    await k.tick(60)
    assert.equal(k.one('[aria-busy="true"]'), null)
    assert.ok(k.one('table'))
  })
})

describe('with no templates', () => {
  it('says so, and that offers use the standard letter until one is added', async () => {
    const { ui, k } = await open({ records: [] })
    assert.match(ui.text(), /No templates yet\. Offers use the standard letter until you add one\./)
    assert.equal(k.all('table').length, 0)
    assert.ok(ui.button('New template'), 'the way to add one is still there')
  })
})

describe('when the list cannot be loaded', () => {
  it('says what went wrong, offers Retry, and asks again when it is pressed', async () => {
    let failing = true
    const { ui, k, screen } = await open({
      respond: (call) => (failing && call.method === 'GET' && call.path.endsWith(LIST) ? failure(500, 'The database is busy. Try again in a minute.') : undefined),
    })
    const alert = k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(ui.textOf(alert), /The letter templates could not be loaded\./)
    assert.match(ui.textOf(alert), /The database is busy\. Try again in a minute\./)
    assert.equal(k.all('table').length, 0)

    failing = false
    await ui.press('Retry')
    assert.equal(screen.calls.filter((call) => call.path.endsWith(LIST)).length, 2, 'it asked again')
    assert.ok(k.one('table'), 'and the list is there now')
    assert.equal(k.one('[role="alert"]'), null)
  })

  it('says a refusal is a refusal (no retry-with-the-same-words), and still lets the person ask again', async () => {
    const { ui, k } = await open({ respond: (call) => (call.method === 'GET' && call.path.endsWith(LIST) ? failure(403, NOT_ALLOWED) : undefined) })
    const alert = k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(ui.textOf(alert), /You do not have access to offer letter templates\. Ask an administrator for the permission\./)
    assert.doesNotMatch(ui.textOf(alert), /could not be loaded/)
    assert.ok(ui.button('Retry'), 'the permission may have been granted since')
  })

  it('keeps the list on screen when only a refresh fails, and says so with Retry', async () => {
    let calls = 0
    const { ui, k } = await open({
      respond: (call) => {
        if (call.method === 'GET' && call.path.endsWith(LIST)) {
          calls += 1
          if (calls >= 2) return failure(500, 'Server Error')
        }
        return undefined
      },
    })
    // a save in the editor refreshes the list; here the refresh is asked for the way the editor asks for it
    await k.click(ui.button('New template')!)
    await k.tick(80)
    await ui.type(ui.title(), 'Brand new')
    await ui.type(ui.letter(), 'Hello {candidate_name}')
    await ui.press('Save template', 120)
    assert.match(ui.text(), /The list could not be refreshed\./)
    assert.ok(k.all('tbody tr').length >= 3, 'the rows that were there are still there')
    assert.ok(ui.button('Retry'))
  })
})

describe('who is offered what', () => {
  for (const role of ['administrator', 'hr_manager', 'hr_executive']) {
    it(`${role}: "New template" is offered`, async () => {
      const { ui } = await open({ role })
      assert.ok(ui.button('New template'), 'the button is there')
    })
  }

  for (const role of ['auditor', 'executive']) {
    it(`${role} may read the templates but is not offered "New template", and the sheet is a read-only view`, async () => {
      const { ui, k } = await open({ role })
      assert.equal(ui.button('New template'), undefined, 'a button that would only be refused is not drawn')
      assert.ok(ui.button('Teacher offer letter'), 'the templates can still be opened')

      await ui.press('Teacher offer letter', 120)
      assert.ok(ui.sheet(), 'the sheet is open')
      assert.match(ui.text(), /You can read this template\. Only an administrator or HR can change it\./)
      assert.equal(ui.button('Save template'), undefined, 'no Save')
      assert.equal(ui.button('Archive template'), undefined, 'no Archive')
      assert.equal(k.one('[role="toolbar"]'), null, 'no formatting toolbar')
      assert.equal(ui.letter().hasAttribute('readonly'), true, 'the letter cannot be typed into')
      assert.equal(ui.title().hasAttribute('readonly'), true, 'nor the title')
      assert.ok(ui.button('Close'), 'and it can be closed')
      assert.equal(ui.calls('PUT', '').length + ui.calls('POST', '').length, 0, 'nothing was written')
    })
  }
})
