/* The forms in a browser: errors sit beside their fields, and a failed send loses nothing the person typed or attached. */
// First: it installs the fake browser before anything below is loaded.
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LoginView } from '../../components/portal/views/login-view'
import { NewRequestView } from '../../components/portal/views/new-request-view'
import { routerHarness } from '../signals/router-harness'
import type { Me, TicketDetail } from './types'

// next/link reads `self`, which the shared fake browser does not set.
;(globalThis as { self?: unknown }).self = w

const me: Me = {
  contact: { name: 'Test Person', email: 'person@example.test', mobile: null },
  organization: { id: 1, name: 'Sample Organisation' },
  supplier: { name: 'Example Supplier' },
  permissions: { billing: true, tickets: true },
}

const realFetch = globalThis.fetch
afterEach(async () => {
  globalThis.fetch = realFetch
  w.sessionStorage.clear()
  await disposeAll()
})

/** Answers each send in turn and keeps what was sent; reads (after a success) get the same account back. */
function backend(...answers: Response[]) {
  const sent: { url: string; body: unknown }[] = []
  globalThis.fetch = (async (url: string | URL | Request, init: RequestInit = {}) => {
    if (init.method !== 'POST') return Response.json({ status: 1, data: String(url).endsWith('/me') ? me : [] })
    sent.push({ url: String(url), body: init.body })
    return answers.shift()!
  }) as typeof fetch
  return sent
}
const refused = (status: number, message: string) => Response.json({ status: 0, message }, { status })

async function open(view: 'new-request' | 'login') {
  const dom = await kit()
  // gcTime Infinity: no clean-up timer is left running to hold the test process open.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } })
  client.setQueryData(['portal', 'me'], me)
  client.setQueryData(['portal', 'products'], [])
  const router = await routerHarness('', '/portal')
  const element = view === 'login' ? <LoginView next="" reason="" /> : <NewRequestView productId="" subject="" />
  await dom.render(router.wrap(<QueryClientProvider client={client}>{element}</QueryClientProvider>))

  const type = async (selector: string, text: string) => {
    const field = dom.one(selector) as HTMLInputElement
    const proto = field.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype
    await dom.act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, text)
      field.dispatchEvent(new w.Event('input', { bubbles: true }))
    })
  }
  const submit = async () => {
    await dom.click(dom.one('form button[type="submit"]')!)
    await dom.tick(40)
  }
  const value = (selector: string) => (dom.one(selector) as HTMLInputElement).value
  /** The words attached to a field for screen readers: its hint and its error. */
  const about = (selector: string) =>
    (dom.one(selector)!.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => w.document.getElementById(id)?.textContent ?? '')
      .join(' ')
  const focused = () => (w.document.activeElement as HTMLElement | null)?.id
  return { ...dom, router, type, submit, value, about, focused }
}

describe('a new request', () => {
  it('names what is missing beside each field and goes to the first one', async () => {
    const sent = backend()
    const page = await open('new-request')
    await page.submit()
    assert.match(page.about('#subject'), /Write a short title/)
    assert.match(page.about('#description'), /Tell us what happened/)
    assert.equal(page.focused(), 'subject')
    assert.equal(sent.length, 0)
  })

  it('keeps the text and the file when sending fails, then sends them again', async () => {
    const ticket = { id: '7' } as unknown as TicketDetail
    const sent = backend(
      refused(422, 'The description field must not be greater than 10000 characters.'),
      refused(500, 'Server Error'),
      Response.json({ status: 1, data: ticket }, { status: 201 }),
    )
    const page = await open('new-request')
    await page.type('#subject', 'Cannot sign in')
    await page.type('#description', 'The page shows an error.')
    const picker = page.one('input[type="file"]') as HTMLInputElement
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'shot.png')], configurable: true })
    await page.act(async () => { picker.dispatchEvent(new w.Event('change', { bubbles: true })) })

    await page.submit()
    assert.match(page.about('#description'), /must not be greater/)
    assert.equal(page.focused(), 'description')

    await page.submit()
    assert.match(page.bodyText(), /Your request was not sent\. Something went wrong on our side/)
    assert.doesNotMatch(page.bodyText(), /Server Error/)
    assert.equal(page.value('#subject'), 'Cannot sign in')
    assert.equal(page.value('#description'), 'The page shows an error.')
    assert.match(page.bodyText(), /shot\.png/)
    assert.match(Object.values(w.sessionStorage).join(), /The page shows an error/)

    await page.submit()
    const form = sent[2].body as FormData
    assert.equal(sent[2].url, '/api/portal/tickets')
    assert.equal(form.get('subject'), 'Cannot sign in')
    assert.equal((form.get('files[]') as File).name, 'shot.png')
    assert.deepEqual(page.router.written, ['/portal/support/7?sent=1'])
    assert.equal(w.sessionStorage.length, 0)
  })
})

describe('signing in', () => {
  it('says a wrong password plainly and keeps what was typed', async () => {
    backend(refused(401, 'Wrong e-mail or mobile number, or password.'), refused(423, 'Too many tries. Please wait 15 minutes and try again.'))
    const page = await open('login')
    await page.type('#login', 'person@example.test')
    await page.type('#password', 'not-it')
    await page.submit()
    assert.match(page.one('[role="alert"]')!.textContent ?? '', /do not match/)
    assert.equal(page.value('#login'), 'person@example.test')
    assert.equal(page.value('#password'), 'not-it')

    await page.submit()
    assert.match(page.one('[role="alert"]')!.textContent ?? '', /wait 15 minutes/)
  })
})
