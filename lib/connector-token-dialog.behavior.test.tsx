import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'
import type { DataConnectorInfo, DataConnectorsResponse } from '@/services/signals/opportunities'
import { ApiError } from '@/services/core'

/**
 * Telegram and WhatsApp connect with credentials typed into a dialog. The service is MOCKED: these tests prove what the screen sends and shows, never that
 * Telegram or Meta accept a real token.
 */
const connector = (id: number, over: Partial<DataConnectorInfo> = {}): DataConnectorInfo => ({
  id, type: 'telegram_channel', name: `Connector ${id}`, url: null, external_account_id: '@mychannel', account_name: null, product_key: 'scholarclone',
  offer_id: null, customer_model: 'b2b', regions: null, connection_status: 'not_configured', sync_enabled: true, schedule_enabled: false, schedule_interval_minutes: 60,
  schedule_timezone: 'UTC', next_sync_at: null, available_accounts: [], last_sync_at: null, last_successful_sync_at: null, last_error: null, history: [], ...over,
})

const context = { token: 't', subInstituteId: '1', userId: '1' } as never
const tokenEntry = (key: string, label: string) => ({ key, label, auth: 'token' as const, requirements: [], ready: true, available: true, unavailable_reason: null })

async function mount(data: DataConnectorInfo[]) {
  const k = await kit()
  const { opportunitiesService } = await import('@/services/signals/opportunities')
  const { DataConnectorsPanel } = await import('@/components/domain/signals/data-connectors-panel')
  const answer: DataConnectorsResponse = {
    status: 1, tables_migrated: true, global_schedule_enabled: false,
    available: [tokenEntry('telegram_channel', 'Telegram'), tokenEntry('whatsapp_business', 'WhatsApp Business')],
    data,
  }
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

describe('connecting Telegram and WhatsApp with credentials', () => {
  afterEach(async () => {
    mock.restoreAll()
    await disposeAll()
  })

  it('Connect account on a Telegram connector opens the dialog instead of the OAuth redirect, and an empty form sends nothing', async () => {
    const { k, opportunitiesService } = await mount([connector(1)])
    const sent: unknown[] = []
    const oauth = mock.method(opportunitiesService, 'authorizeConnector', async () => ({ status: 1, data: { authorization_url: 'https://x.test' } }))
    mock.method(opportunitiesService, 'connectWithCredentials', async (_c: unknown, _id: number, body: unknown) => { sent.push(body); throw new Error('unused') })
    await k.click(k.withText('Connect account')!)
    assert.ok(k.one('[role="dialog"]'), 'the dialog is open')
    assert.match(dialogText(k), /@BotFather/)
    assert.equal(oauth.mock.callCount(), 0, 'no OAuth redirect')
    assert.equal((k.w.document.getElementById('tg-token') as HTMLInputElement).type, 'password', 'the bot token is a password field')
    await submit(k)
    assert.match(dialogText(k), /Enter the bot token/)
    assert.equal(sent.length, 0)
  })

  it('submits the bot token and chat to connectWithCredentials, then closes and clears everything typed', async () => {
    const { k, opportunitiesService } = await mount([connector(1)])
    const calls: Array<{ id: number; body: unknown }> = []
    mock.method(opportunitiesService, 'connectWithCredentials', async (_c: unknown, id: number, body: unknown) => {
      calls.push({ id, body })
      return { status: 1, message: 'Connected Our Channel.', data: connector(1, { connection_status: 'connected', account_name: 'Our Channel' }) }
    })
    await k.click(k.withText('Connect account')!)
    await type(k, 'tg-token', '123456:SECRET-BOT-TOKEN')
    await submit(k)
    assert.deepEqual(calls, [{ id: 1, body: { bot_token: '123456:SECRET-BOT-TOKEN', chat: '@mychannel' } }], 'the chat is prefilled from the connector')
    assert.equal(k.one('[role="dialog"]'), null, 'the dialog closes on success')
    assert.match(k.bodyText(), /Connected Our Channel\./)
    assert.doesNotMatch(k.w.document.body.innerHTML, /SECRET-BOT-TOKEN/, 'the token is nowhere on the page')
  })

  it('shows the server\'s refusal verbatim and does not keep the secret in the field', async () => {
    const { k, opportunitiesService } = await mount([connector(1)])
    mock.method(opportunitiesService, 'connectWithCredentials', async () => { throw new ApiError('This bot is not an administrator of @mychannel.', 422) })
    await k.click(k.withText('Connect account')!)
    await type(k, 'tg-token', '123456:SECRET-BOT-TOKEN')
    await submit(k)
    assert.match(dialogText(k), /This bot is not an administrator of @mychannel\./)
    assert.equal((k.w.document.getElementById('tg-token') as HTMLInputElement).value, '')
    assert.doesNotMatch(k.w.document.body.innerHTML, /SECRET-BOT-TOKEN/)
  })

  it('WhatsApp: shows the verify token once with copy buttons and a warning, and never again after closing', async () => {
    const wa = connector(5, { type: 'whatsapp_business', name: 'Support line', external_account_id: '109876', webhook_url: null })
    const { k, opportunitiesService } = await mount([wa])
    const calls: unknown[] = []
    mock.method(opportunitiesService, 'connectWithCredentials', async (_c: unknown, _id: number, body: unknown) => {
      calls.push(body)
      return {
        status: 1, data: { ...wa, connection_status: 'connected', webhook_url: 'https://api.test/webhooks/whatsapp/5' },
        webhook: { url: 'https://api.test/webhooks/whatsapp/5', verify_token: 'VERIFY-ONCE-9f3a', subscribe_field: 'messages', shown_once: true, instructions: 'Paste both into Meta.' },
      }
    })
    await k.click(k.withText('Connect account')!)
    for (const id of ['wa-access', 'wa-secret']) assert.equal((k.w.document.getElementById(id) as HTMLInputElement).type, 'password')
    await submit(k)
    assert.match(dialogText(k), /Enter the access token/, 'empty fields are refused')
    await type(k, 'wa-access', 'ACCESS-TOKEN-1')
    await type(k, 'wa-secret', 'APP-SECRET-1')
    await submit(k)
    assert.deepEqual(calls, [{ phone_number_id: '109876', access_token: 'ACCESS-TOKEN-1', app_secret: 'APP-SECRET-1' }])
    assert.equal((k.w.document.getElementById('wa-verify-token') as HTMLInputElement).value, 'VERIFY-ONCE-9f3a')
    assert.equal((k.w.document.getElementById('wa-webhook-url') as HTMLInputElement).value, 'https://api.test/webhooks/whatsapp/5')
    assert.ok(k.one('[aria-label="Copy verify token"]') && k.one('[aria-label="Copy webhook URL"]'), 'copy buttons for both')
    assert.match(dialogText(k), /shown only once/i)
    assert.match(dialogText(k), /Reconnecting/i)
    assert.doesNotMatch(k.w.document.body.innerHTML, /ACCESS-TOKEN-1|APP-SECRET-1/, 'the typed secrets are gone')

    await k.click(k.withText('I have saved it, close')!)
    assert.equal(k.one('[role="dialog"]'), null)
    assert.doesNotMatch(k.w.document.body.innerHTML, /VERIFY-ONCE-9f3a/, 'the verify token is gone with the dialog')
    await k.click(k.withText('Connect account')!)
    assert.doesNotMatch(k.w.document.body.innerHTML, /VERIFY-ONCE-9f3a/, 'and does not come back when the dialog is opened again')
    assert.equal((k.w.document.getElementById('wa-access') as HTMLInputElement).value, '')
  })

  it('a connected WhatsApp card shows its webhook URL in Details, never a verify token', async () => {
    const wa = connector(5, { type: 'whatsapp_business', name: 'Support line', external_account_id: '109876', connection_status: 'connected', webhook_url: 'https://api.test/webhooks/whatsapp/5' })
    const { k } = await mount([wa])
    await k.click(k.withText('Details')!)
    assert.match(k.bodyText(), /https:\/\/api\.test\/webhooks\/whatsapp\/5/)
    assert.ok(k.one('[aria-label="Copy webhook URL for Support line"]'))
    assert.doesNotMatch(k.bodyText(), /VERIFY-/i)
  })
})

describe('Add Connector for the new platforms', () => {
  afterEach(async () => {
    mock.restoreAll()
    await disposeAll()
  })

  async function open(defaultType: string, onSaved: (c: DataConnectorInfo) => void = () => undefined) {
    const k = await kit()
    const { opportunitiesService } = await import('@/services/signals/opportunities')
    const { ConnectorFormDialog } = await import('@/components/domain/signals/connector-form-dialog')
    const created: Array<Record<string, unknown>> = []
    mock.method(opportunitiesService, 'createConnector', async (_c: unknown, body: Record<string, unknown>) => { created.push(body); return { status: 1, data: connector(9, { type: body.type as never }) } })
    mock.method(opportunitiesService, 'saveConnectorSchedule', async () => ({ status: 1 }) as never)
    const catalog = [tokenEntry('telegram_channel', 'Telegram'), { key: 'quora', label: 'Quora', auth: 'unavailable' as const, requirements: [], ready: false, available: false, unavailable_reason: 'No public API.' }]
    await k.render(k.h(ConnectorFormDialog, { context, open: true, mode: 'create', products: null, defaultProductKey: 'scholarclone', defaultType, catalog, canManageSettings: false, onClose: () => undefined, onSaved }))
    await k.tick(5)
    return { k, created }
  }

  it('Telegram needs the channel and sends it as external_account_id', async () => {
    const saved: DataConnectorInfo[] = []
    const { k, created } = await open('telegram_channel', (c) => saved.push(c))
    await type(k, 'cf-telegram-chat', '')
    await submit(k)
    assert.equal(created.length, 0, 'the channel is required')
    const name = k.one('input[placeholder^="e.g. Industry"]') as HTMLInputElement
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(name, 'Our Telegram')
      name.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
    await type(k, 'cf-telegram-chat', '@mychannel')
    await submit(k)
    assert.equal(created.length, 1)
    assert.equal(created[0].type, 'telegram_channel')
    assert.equal(created[0].external_account_id, '@mychannel')
    assert.equal(saved.length, 1, 'the panel is told, and opens the credentials dialog')
  })

  it('Quora can be seen but never selected or created', async () => {
    const { k, created } = await open('quora')
    const quora = k.all('button').find((b) => /Quora/.test(b.textContent ?? '') && /No public API/.test(b.textContent ?? ''))!
    assert.ok(quora, 'listed with the server’s reason')
    assert.equal(quora.hasAttribute('disabled'), true)
    const create = k.all('button').find((b) => /Create/.test(b.textContent ?? ''))!
    assert.equal(create.hasAttribute('disabled'), true)
    await submit(k)
    assert.equal(created.length, 0)
  })
})
