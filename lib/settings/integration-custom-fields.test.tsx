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

// The second test of this file drove the central Platform Services Integrations form (app/platform-services/integration/page.tsx, CredentialForm). That page was removed on
// 21 Dec 2026, and with it the test; the Delivery SMS modal below is the surviving host of the vault's custom fields.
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
})
