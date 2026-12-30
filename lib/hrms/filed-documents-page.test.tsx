import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { failure, myTalentScreen, type Call } from '../talent/my-talent-kit'
import { buttonNamed, pageText } from '../talent/my-test-kit'
import { FILED, FORMER } from './filed-documents-kit'

/**
 * MY HR, WITH AND WITHOUT "DOCUMENTS FILED FOR YOU" (30 Dec 2026, exit closes the doors).
 *
 * The real My HR page, the real services and the real API client, as a signed-in person; only the network is replaced. A person whose work access is closed (the tab holds the sentence the
 * server gave them) finds what is filed on their record on My HR, because Settings > Profile, where everybody else finds it, is closed to them; and My HR no longer offers them the two buttons
 * that lead to pages the server closes (My attendance, Apply for leave). For everybody else My HR is as it was: no card, both buttons, and the list of documents is never asked for. Pinned
 * here as well: everything My HR asks of the server for a person who has left is a read of something the server keeps open for them.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SUMMARY = { year: 2026, leave_balances: [{ leave_type: 'Casual leave', total: 12, used: 2, remaining: 10 }], pending_leave: 0, awaiting: [], latest_payslip: null, payslip_count: 0, unread_notifications: 0, salary_structure_years: [] }

/** What the server answers My HR with: its own three reads, and the list of the person's filed documents. */
function respond(call: Call): unknown {
  if (call.path.endsWith('/my-hr/summary')) return { status: 1, data: SUMMARY }
  if (call.path.endsWith('/my-hr/payslips')) return { status: 1, data: [] }
  if (call.path.endsWith('/my-hr/pay-breakdown')) return { status: 1, data: { months: [], years: [] } }
  if (call.path.endsWith('/account/documents')) return FILED

  return undefined
}

async function openPage(options: { notice?: boolean; respond?: (call: Call) => unknown } = {}): Promise<Screen> {
  const screen = await myTalentScreen({ pathname: '/module/hrit-solutions/my-hr', respond: options.respond ?? respond })
  active = screen
  // The kit clears the tab's storage when it is made: the sentence is put there after.
  if (options.notice) screen.k.w.sessionStorage.setItem('gtg-former-employee-notice', FORMER)

  const MyHrPage = (await import('../../components/domain/hrms/hrit/my-hr/page')).default
  await screen.mount(screen.k.h(MyHrPage, null), 80)
  await waitFor(screen.k, () => pageText(screen).includes('My leave balance'), 'the page', 80)
  if (options.notice) await waitFor(screen.k, () => pageText(screen).includes('Documents filed for you') && screen.k.one('[aria-label="Loading your filed documents"]') === null, 'the filed documents', 80)

  return screen
}

/** Every call so far as "METHOD path", the path from the first /api on (the address of the server is whatever the test environment holds). */
const ask = (screen: Screen) => screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*?\/api(?=\/)/, '')}`)
const listed = (screen: Screen) => screen.calls.filter((call) => /\/account\/documents$/.test(call.path))
const attendance = (screen: Screen) => buttonNamed(screen, 'My attendance')
const apply = (screen: Screen) => buttonNamed(screen, 'Apply for leave')
const CARD = 'Documents filed for you'

describe('for a person who has not left', () => {
  it('is as it was: no filed documents card, both buttons, and the list of documents is never asked for', async () => {
    const screen = await openPage()
    const text = pageText(screen)

    assert.doesNotMatch(text, new RegExp(CARD))
    assert.doesNotMatch(text, /Relieving letter/)
    assert.ok(attendance(screen), 'My attendance')
    assert.ok(apply(screen), 'Apply for leave')
    assert.match(text, /My leave balance/)
    assert.match(text, /My pay/)
    assert.match(text, /My documents/)
    assert.equal(listed(screen).length, 0)
    assert.deepEqual(ask(screen).sort(), ['GET /my-hr/pay-breakdown', 'GET /my-hr/payslips', 'GET /my-hr/summary'])
  })

  it('has each button exactly once', async () => {
    const screen = await openPage()

    assert.equal(screen.k.all('button').filter((button) => button.textContent?.trim() === 'My attendance').length, 1)
    assert.equal(screen.k.all('button').filter((button) => button.textContent?.trim() === 'Apply for leave').length, 1)
  })
})

describe('for a person who has left', () => {
  it('shows the card with their filed documents, between "My pay" and "My documents", under the sentence that says why', async () => {
    const screen = await openPage({ notice: true })
    const text = pageText(screen)

    assert.ok(text.includes(FORMER), 'the sentence at the top')
    assert.equal(text.split(CARD).length - 1, 1, 'the card, once')
    assert.match(text, /Relieving letter Dated 18 Dec 2026/)
    assert.match(text, /Experience letter for Asha Patel Experience letter · Filed on 19 Dec 2026/)
    assert.ok(text.indexOf(FORMER) < text.indexOf(CARD), 'under the sentence')
    assert.ok(text.indexOf('My pay') < text.indexOf(CARD), 'after My pay')
    assert.ok(text.indexOf(CARD) < text.indexOf('My documents'), 'before My documents')
    assert.equal(screen.k.all('li button').filter((button) => button.textContent?.trim() === 'Download').length, 3)
  })

  it('does not offer My attendance or Apply for leave: both lead to pages the server closes', async () => {
    const screen = await openPage({ notice: true })

    assert.equal(attendance(screen), null)
    assert.equal(apply(screen), null)
    assert.doesNotMatch(pageText(screen), /My attendance|Apply for leave/)
  })

  it('keeps the rest of the page: the balances, the pay and the two documents they can issue themselves', async () => {
    const screen = await openPage({ notice: true })
    const text = pageText(screen)

    assert.match(text, /My leave balance/)
    assert.match(text, /Casual leave/)
    assert.match(text, /My pay/)
    assert.match(text, /My documents/)
  })

  it('asks the server for nothing but what it keeps open for them: reads of My HR, the list of their documents, and one document', async () => {
    const screen = await openPage({ notice: true })
    // The browser's own save is a click on a link made for the purpose; the fake browser cannot navigate, so the click is written down instead.
    const saved: string[] = []
    const prototype = screen.k.w.HTMLAnchorElement.prototype
    const realClick = prototype.click
    prototype.click = function click(this: HTMLAnchorElement) {
      saved.push(this.download)
    }

    try {
      await screen.k.click(screen.k.all('li button')[1])
      await screen.k.tick(40)
    } finally {
      prototype.click = realClick
    }

    assert.deepEqual(saved, ['experience.pdf'], 'saved under the document’s own file name')

    const kept = [/\/my-hr\/[\w/-]+$/, /\/account\/documents$/, /\/account\/documents\/\d+\/download$/]
    for (const call of screen.calls) {
      assert.equal(call.method, 'GET', `${call.method} ${call.path}`)
      assert.ok(kept.some((pattern) => pattern.test(call.path)), `${call.method} ${call.path} is not one of the three kinds the server keeps open`)
    }
    assert.equal(listed(screen).length, 1, 'the list, once')
    assert.deepEqual(screen.calls.filter((call) => /\/download$/.test(call.path)).map((call) => call.path.replace(/^.*\/account/, '/account')), ['/account/documents/22/download'])
  })

  it('says the server’s sentence in the card, and keeps the rest of the page, when the list is refused', async () => {
    const screen = await openPage({ notice: true, respond: (call) => (call.path.endsWith('/account/documents') ? failure(500, 'The documents could not be read just now.') : respond(call)) })
    const text = pageText(screen)

    assert.match(text, /The documents could not be read just now\./)
    assert.match(text, /Try again/)
    assert.match(text, /My leave balance/)
    assert.equal(attendance(screen), null)
  })

  it('says one plain sentence in the card when the server will not show the list to them', async () => {
    const screen = await openPage({ notice: true, respond: (call) => (call.path.endsWith('/account/documents') ? failure(403, 'This action is unauthorized.') : respond(call)) })
    const text = pageText(screen)

    assert.match(text, /You do not have permission to see the documents filed on your record\./)
    assert.doesNotMatch(text, /unauthorized/i)
  })
})

describe('at the moment the server closes the doors, with My HR already open', () => {
  it('brings the card, and takes the two buttons away, when the sentence arrives; the list is asked for once', async () => {
    const screen = await openPage()
    assert.ok(attendance(screen) && apply(screen), 'both buttons first')
    assert.equal(listed(screen).length, 0)

    const { browserEnvironment } = await import('../auth/exit-access-actions')
    await screen.k.act(async () => {
      browserEnvironment.rememberFormerNotice(FORMER)
    })
    await waitFor(screen.k, () => pageText(screen).includes('Relieving letter'), 'the card', 80)
    const text = pageText(screen)

    assert.ok(text.includes(FORMER), 'the sentence at the top')
    assert.ok(text.includes(CARD), 'the card')
    assert.equal(attendance(screen), null)
    assert.equal(apply(screen), null)
    assert.equal(listed(screen).length, 1)
  })
})

describe('the words', () => {
  it('say nothing in the card of a person but "you" and "your", whatever the state', async () => {
    const screen = await openPage({ notice: true })
    const card = screen.k.all('h2').find((heading) => heading.textContent?.trim() === CARD)!.closest('.rounded-2xl')!

    assert.doesNotMatch(card.textContent ?? '', /\b(he|she|his|her|hers|him|himself|herself)\b/i)
  })
})
