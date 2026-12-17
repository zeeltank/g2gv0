import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'

afterEach(async () => { await disposeAll() })

const FIELD = {
  id: 71,
  key: 'integration_owner_note',
  label: 'Integration owner note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
} as const

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('integration custom fields', () => {
  it('shows the required field, blocks an empty SMS save, and sends the answer', async () => {
    const saves: Record<string, unknown>[] = []
    const screen = await screenKit({
      pathname: '/module/settings/delivery',
      respond: (call) => {
        if (call.path.endsWith('/field-settings/resolve/g2g_integration_credentials/create')) {
          return { success: true, message: 'ok', data: { entity: 'g2g_integration_credentials', surface: 'create', can_manage: false, fields: [FIELD] } }
        }
        if (call.path.endsWith('/organization/delivery/sms') && call.method === 'POST') {
          saves.push(call.body as Record<string, unknown>)
          return { status: 1, message: 'SMS gateway configuration saved successfully.', data: { id: 81 } }
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { SmsConfigModal } = await import('../../components/settings/sections/sms-config-modal')

    await screen.mount(screen.k.h(SmsConfigModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, initialConfig: null }))
    await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the integration custom field')

    for (const [id, value] of [['sms-url', 'https://sms.example.test/send'], ['sms-pram', 'sender=demo'], ['sms-mobile-var', 'mobile'], ['sms-text-var', 'text']] as const) {
      const input = screen.k.w.document.getElementById(id)
      assert.ok(input, `${id} is drawn`)
      await typeInto(screen.k, input!, value)
    }

    const save = () => screen.k.all('button').find((button) => textOf(button) === 'Save configuration')
    assert.ok(save(), 'SMS save is drawn')
    await screen.k.click(save()!)
    await screen.k.tick(40)
    assert.equal(saves.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const label = screen.k.all('label').find((node) => textOf(node).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
    const customId = label?.getAttribute('for')
    const custom = customId ? screen.k.w.document.getElementById(customId) : null
    assert.ok(custom, 'the custom answer input is drawn')
    await typeInto(screen.k, custom!, 'Gateway owner note')
    await screen.k.click(save()!)
    await waitFor(screen.k, () => saves.length === 1, 'the SMS request')
    assert.deepEqual((saves[0] as { custom_fields?: unknown }).custom_fields, { '71': 'Gateway owner note' })
  })

  it('shows the required field in the central credential form and sends it with the vault save', async () => {
    const saves: Record<string, unknown>[] = []
    const screen = await screenKit({
      pathname: '/platform-services/integration',
      respond: (call) => {
        if (call.path.endsWith('/field-settings/resolve/g2g_integration_credentials/create')) {
          return { success: true, message: 'ok', data: { entity: 'g2g_integration_credentials', surface: 'create', can_manage: false, fields: [FIELD] } }
        }
        if (call.path.endsWith('/platform/integrations/smtp') && call.method === 'POST') {
          saves.push(call.body as Record<string, unknown>)
          return { success: true, message: 'Saved.', data: { provider: { id: 91 } } }
        }
        return { success: true, message: 'ok', data: { providers: [] } }
      },
    })
    const { CredentialForm } = await import('../../app/platform-services/integration/page')

    await screen.mount(screen.k.h(CredentialForm, {
      provider: { key: 'smtp', label: 'SMTP email', description: 'Test', module: 'events', kind: 'credential', status: 'not_configured', fields: [] },
      onChanged: () => undefined,
    } as never))
    await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the central custom field')

    const save = () => screen.k.all('button').find((button) => textOf(button) === 'Save')
    assert.ok(save(), 'central Save is drawn')
    await screen.k.click(save()!)
    await screen.k.tick(40)
    assert.equal(saves.length, 0, 'an empty required answer blocks the central host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const label = screen.k.all('label').find((node) => textOf(node).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
    const customId = label?.getAttribute('for')
    const custom = customId ? screen.k.w.document.getElementById(customId) : null
    assert.ok(custom, 'the central custom answer input is drawn')
    await typeInto(screen.k, custom!, 'Central owner note')
    await screen.k.click(save()!)
    await waitFor(screen.k, () => saves.length === 1, 'the central integration request')
    assert.deepEqual((saves[0] as { custom_fields?: unknown }).custom_fields, { '71': 'Central owner note' })
  })
})
