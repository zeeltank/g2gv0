import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'
import type { DataConnectorInfo, DataConnectorsResponse } from '@/services/signals/opportunities'

/**
 * Blog (feed), Newsletter inbound (signed webhook shown once) and Google Business Profile (needs Google approval: listed honestly, never connectable).
 * The service is MOCKED: these prove what the screen shows and sends, not that any provider or mailbox works.
 */
const connector = (id: number, over: Partial<DataConnectorInfo> = {}): DataConnectorInfo => ({
  id, type: 'newsletter_inbound', name: `Connector ${id}`, url: null, external_account_id: null, account_name: null, product_key: 'scholarclone',
  offer_id: null, customer_model: 'b2b', regions: null, connection_status: 'not_configured', sync_enabled: true, schedule_enabled: false, schedule_interval_minutes: 60,
  schedule_timezone: 'UTC', next_sync_at: null, available_accounts: [], last_sync_at: null, last_successful_sync_at: null, last_error: null, history: [], ...over,
})

const context = { token: 't', subInstituteId: '1', userId: '1' } as never
const entry = (key: string, label: string, auth: 'token' | 'public_url' | 'unavailable', over: Record<string, unknown> = {}) =>
  ({ key, label, auth, requirements: [], ready: auth !== 'unavailable', available: auth !== 'unavailable', unavailable_reason: null, ...over })
const CATALOG = [
  entry('public_web_page', 'Public website or article', 'public_url'),
  entry('blog_feed', 'Blog (RSS / Atom feed)', 'public_url'),
  entry('newsletter_inbound', 'Newsletter (forwarded email)', 'token'),
  entry('google_business_profile', 'Google Business Profile', 'unavailable', { ready: false, available: false, unavailable_reason: 'Google gives Business Profile data only to approved applications.' }),
]

async function mount(data: DataConnectorInfo[]) {
  const k = await kit()
  const { opportunitiesService } = await import('@/services/signals/opportunities')
  const { DataConnectorsPanel } = await import('@/components/domain/signals/data-connectors-panel')
  const answer: DataConnectorsResponse = { status: 1, tables_migrated: true, global_schedule_enabled: false, available: CATALOG as never, data }
  mock.method(opportunitiesService, 'listConnectors', async () => answer)
  await k.render(k.h(DataConnectorsPanel, { context, productKey: 'scholarclone', requestTimeoutMs: 200 }))
  await k.tick(10)
  return { k, opportunitiesService }
}

type K = Awaited<ReturnType<typeof kit>>
const type = async (k: K, id: string, value: string) => {
  const el = k.w.document.getElementById(id) as HTMLInputElement
  await k.act(async () => {
    Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}
const submit = async (k: K) => {
  await k.act(async () => { k.one('form')!.dispatchEvent(new k.w.Event('submit', { bubbles: true, cancelable: true })) })
  await k.tick(10)
}
const dialogText = (k: K) => k.one('[role="dialog"]')?.textContent ?? ''

describe('catalog honesty on the panel', () => {
  afterEach(async () => { mock.restoreAll(); await disposeAll() })

  it('offers Blog and Newsletter as connectable and never offers Google Business Profile (needs Google approval)', async () => {
    const { k } = await mount([])
    assert.ok(k.one('[data-testid="connector-new-blog_feed"]'), 'Blog is offered')
    assert.ok(k.one('[data-testid="connector-new-newsletter_inbound"]'), 'Newsletter is offered')
    assert.equal(k.one('[data-testid="connector-new-google_business_profile"]'), null, 'no card that could never connect')
    assert.doesNotMatch(k.bodyText(), /Google Business Profile/)
  })

  it('a blog connector is a no-sign-in source: Sync is available and there is no OAuth redirect', async () => {
    const blog = connector(3, { type: 'blog_feed', name: 'Competitor blog', url: 'https://blog.example.com/feed', connection_status: 'connected' })
    const { k, opportunitiesService } = await mount([blog])
    const oauth = mock.method(opportunitiesService, 'authorizeConnector', async () => ({ status: 1, data: { authorization_url: 'https://x.test' } }))
    assert.ok(k.withText('Sync Now'), 'a connected blog can be synced')
    assert.equal(oauth.mock.callCount(), 0)
    assert.match(k.bodyText(), /Competitor blog/)
  })
})

describe('Newsletter inbound connect dialog', () => {
  afterEach(async () => { mock.restoreAll(); await disposeAll() })

  it('opens the newsletter dialog (not OAuth), sends the optional sender, shows the address and signing secret once and never again', async () => {
    const nl = connector(7, { name: 'Vendor news' })
    const { k, opportunitiesService } = await mount([nl])
    const oauth = mock.method(opportunitiesService, 'authorizeConnector', async () => ({ status: 1, data: { authorization_url: 'https://x.test' } }))
    const calls: unknown[] = []
    mock.method(opportunitiesService, 'connectWithCredentials', async (_c: unknown, _id: number, body: unknown) => {
      calls.push(body)
      return {
        status: 1, data: { ...nl, connection_status: 'connected', external_account_id: 'vendor.com' },
        webhook: {
          url: 'https://api.test/api/signals/webhooks/newsletter/7/TOKEN-ONCE', signing_secret: 'g2gns_SECRET-ONCE-77', signature_header: 'X-G2G-Signature',
          signature_format: 'sha256=<hex HMAC>', body_format: 'JSON {from, subject, text|html}', shown_once: true,
        },
      }
    })
    await k.click(k.withText('Connect account')!)
    assert.equal(oauth.mock.callCount(), 0, 'no OAuth redirect')
    assert.match(dialogText(k), /never logs into your mailbox/i)
    await type(k, 'nl-sender', 'vendor.com')
    await submit(k)
    assert.deepEqual(calls, [{ sender: 'vendor.com' }])
    assert.equal((k.w.document.getElementById('nl-secret') as HTMLInputElement).value, 'g2gns_SECRET-ONCE-77')
    assert.equal((k.w.document.getElementById('nl-url') as HTMLInputElement).value, 'https://api.test/api/signals/webhooks/newsletter/7/TOKEN-ONCE')
    assert.ok(k.one('[aria-label="Copy signing secret"]') && k.one('[aria-label="Copy webhook address"]'))
    assert.match(dialogText(k), /shown only once/i)
    assert.match(dialogText(k), /Nothing arrives until you set up the forwarding/)

    await k.click(k.withText('I have saved it, close')!)
    assert.equal(k.one('[role="dialog"]'), null)
    assert.doesNotMatch(k.w.document.body.innerHTML, /SECRET-ONCE-77|TOKEN-ONCE/, 'the secrets leave with the dialog')
  })

  it('shows the server refusal for a bad sender and keeps nothing', async () => {
    const { k, opportunitiesService } = await mount([connector(7)])
    const { ApiError } = await import('@/services/core')
    mock.method(opportunitiesService, 'connectWithCredentials', async () => { throw new ApiError('Enter the sender as an email address or a domain.', 422) })
    await k.click(k.withText('Connect account')!)
    await type(k, 'nl-sender', 'not a sender')
    await submit(k)
    assert.match(dialogText(k), /Enter the sender as an email address or a domain\./)
    assert.equal(k.one('[data-testid="newsletter-webhook-once"]'), null)
  })

  it('a connected newsletter card says that nothing arrives until forwarding is set up', async () => {
    const { k } = await mount([connector(7, { connection_status: 'connected', external_account_id: 'vendor.com' })])
    await k.click(k.withText('Details')!)
    assert.match(k.one('[data-testid="newsletter-note"]')?.textContent ?? '', /none arrive until that forwarding is set up/)
    assert.match(k.bodyText(), /Sender: vendor\.com/)
  })
})

describe('Add Connector for the new sources', () => {
  afterEach(async () => { mock.restoreAll(); await disposeAll() })

  async function open(defaultType: string) {
    const k = await kit()
    const { opportunitiesService } = await import('@/services/signals/opportunities')
    const { ConnectorFormDialog } = await import('@/components/domain/signals/connector-form-dialog')
    const created: Array<Record<string, unknown>> = []
    mock.method(opportunitiesService, 'createConnector', async (_c: unknown, body: Record<string, unknown>) => { created.push(body); return { status: 1, data: connector(9, { type: body.type as never }) } })
    mock.method(opportunitiesService, 'saveConnectorSchedule', async () => ({ status: 1 }) as never)
    await k.render(k.h(ConnectorFormDialog, { context, open: true, mode: 'create', products: null, defaultProductKey: 'scholarclone', defaultType, catalog: CATALOG as never, canManageSettings: false, onClose: () => undefined, onSaved: () => undefined }))
    await k.tick(5)
    return { k, created }
  }

  const fillName = async (k: K, name: string) => {
    const input = k.one('input[placeholder^="e.g. Industry"]') as HTMLInputElement
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(input, name)
      input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
  }

  it('Blog requires an address and sends it as url', async () => {
    const { k, created } = await open('blog_feed')
    await fillName(k, 'Our blog watch')
    const url = k.one('input[type="url"]') as HTMLInputElement
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(url, 'https://blog.example.com/feed')
      url.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
    await submit(k)
    assert.equal(created.length, 1)
    assert.equal(created[0].type, 'blog_feed')
    assert.equal(created[0].url, 'https://blog.example.com/feed')
    assert.match(k.bodyText(), /article pages are never opened|never the article pages/i)
  })

  it('Newsletter needs no address here and explains that forwarding is set up by the user', async () => {
    const { k, created } = await open('newsletter_inbound')
    assert.match(k.bodyText(), /signed webhook address and secret/i)
    assert.match(k.bodyText(), /never reads a mailbox|never logs into a mailbox/i)
    await fillName(k, 'Vendor news')
    await submit(k)
    assert.equal(created.length, 1)
    assert.equal(created[0].type, 'newsletter_inbound')
    assert.equal('url' in created[0], false)
  })

  it('Google Business Profile is shown with the server reason, disabled, and can never be created', async () => {
    const { k, created } = await open('google_business_profile')
    const tile = k.all('button').find((b) => /Google Business Profile/.test(b.textContent ?? '') && /approved applications/.test(b.textContent ?? ''))!
    assert.ok(tile, 'listed with the server reason')
    assert.equal(tile.hasAttribute('disabled'), true)
    const create = k.all('button').find((b) => /Create/.test(b.textContent ?? ''))!
    assert.equal(create.hasAttribute('disabled'), true)
    await submit(k)
    assert.equal(created.length, 0)
  })
})
