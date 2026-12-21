import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import { screenKit, type Call } from '../leads/screen-kit'
import type { CrmEmailTemplate } from '../../types/crm'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Add / Edit Email Template dialog of Sales and Marketing > Support. The real dialog, hook, section and
 * service client; only the network is replaced. The server's own checks are not run here.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const NOTE: ResolvedField = {
  id: 85, key: 'template_note', label: 'Template note', type: 'text', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const EXISTING = { id: '9', legacyId: null, name: 'Renewal reminder', folder: 'Sales', subject: 'Your renewal', body: 'Hello', assignedTo: null, createdBy: '2', createdAt: null, updatedAt: null } as unknown as CrmEmailTemplate

interface Setup {
  template?: CrmEmailTemplate | null
  canManage?: boolean
  stored?: string | null
  reply?: unknown
}

async function open(setup: Setup = {}) {
  const surface = setup.template ? 'edit' : 'create'
  const screen = await screenKit({
    pathname: '/module/crm/support/email-templates',
    respond: (call: Call) => {
      if (call.path.includes(`/field-settings/resolve/crm_email_templates/${surface}`)) {
        return { success: true, message: 'ok', data: { entity: 'crm_email_templates', surface, can_manage: setup.canManage ?? false, fields: [{ ...NOTE, value: setup.stored ?? null }] } }
      }
      if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
      if (call.method === 'POST' || call.method === 'PUT') return setup.reply ?? { status: 1, message: 'Email template created.', data: EXISTING }
      return undefined
    },
  })
  active = screen
  const { CreateEmailTemplateModal } = await import('../../components/domain/crm/create-email-template-modal')
  const events = { closed: 0, saved: [] as string[] }
  await screen.mount(screen.k.h(CreateEmailTemplateModal, {
    isOpen: true, template: setup.template ?? null, onClose: () => { events.closed += 1 }, onSaved: (message: string) => { events.saved.push(message) },
  }), 120)

  const { k } = screen
  const box = () => {
    const label = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\s*\*\s*$/, '').trim() === NOTE.label)
    const id = label?.getAttribute('for')
    return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
  }
  const press = async (label: string) => {
    const button = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === label)
    assert.ok(button, `${label} is drawn`)
    await k.click(button)
    await k.tick(100)
  }
  const fill = async () => {
    await typeInto(k, k.one('#et-name')!, 'Renewal reminder')
    await typeInto(k, k.one('#et-subject')!, 'Your renewal')
    await typeInto(k, k.one('#et-body')!, 'Hello, your plan renews soon.')
  }
  const writes = (method: string) => screen.calls.filter((call) => call.method === method && call.path.includes('/crm/email-templates'))
  return { ...screen, events, box, press, fill, writes }
}

describe('email template custom fields', () => {
  it('draws the shared section in the existing New Email Template dialog after asking the server once for the create screen', async () => {
    const s = await open()
    assert.ok(s.box(), 'the question is drawn')
    assert.equal(s.box()!.getAttribute('aria-required'), 'true')
    assert.deepEqual(
      s.calls.filter((call) => call.path.includes('/field-settings/resolve/')).map((call) => call.path.replace(/^.*\/platform/, '')),
      ['/field-settings/resolve/crm_email_templates/create'],
    )
  })

  it('stops an empty required answer on the client, beside the field, and sends no request', async () => {
    const s = await open()
    await s.fill()
    await s.press('Create Template')
    assert.equal(s.writes('POST').length, 0, 'nothing was created')
    assert.match(textOf(s.k.one('[role="dialog"]')), /This field is required\./)
    assert.equal(s.events.saved.length, 0)
    assert.equal(s.events.closed, 0)
  })

  it('sends a filled answer in the one create request, next to the template\'s own fields', async () => {
    const s = await open()
    await s.fill()
    await typeInto(s.k, s.box()!, 'Use for renewals')
    await s.press('Create Template')

    const made = s.writes('POST')
    assert.equal(made.length, 1, 'one create request')
    const body = made[0].body as Record<string, unknown>
    assert.deepEqual(body.custom_fields, { 85: 'Use for renewals' })
    assert.equal(body.name, 'Renewal reminder')
    assert.equal(body.subject, 'Your renewal')
    assert.equal(s.events.saved.length, 1)
    assert.equal(s.events.closed, 1)
  })

  it('sends only the changed answer when an existing template is edited, to its own address', async () => {
    const s = await open({ template: EXISTING, stored: 'Old note' })
    assert.equal(s.box()!.value, 'Old note', 'the stored answer is drawn')

    await s.press('Save Changes')
    assert.equal((s.writes('PUT')[0].body as Record<string, unknown>).custom_fields, undefined, 'an untouched answer is not rewritten')

    await typeInto(s.k, s.box()!, 'New note')
    await s.press('Save Changes')
    const puts = s.writes('PUT')
    assert.equal(puts.length, 2)
    assert.ok(puts[1].path.endsWith('/crm/email-templates/9'))
    assert.deepEqual((puts[1].body as Record<string, unknown>).custom_fields, { 85: 'New note' })
  })

  it('puts the server sentence about a refused answer beside the question and keeps the dialog open with what was typed', async () => {
    const s = await open({ reply: { __status: 422, status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.85': ['That is not a note we accept.'] } } })
    await s.fill()
    await typeInto(s.k, s.box()!, 'Walk-in')
    await s.press('Create Template')

    assert.equal(s.writes('POST').length, 1)
    assert.match(textOf(s.k.one('[role="dialog"]')), /That is not a note we accept\./)
    assert.equal(s.box()!.value, 'Walk-in', 'what was typed is kept')
    assert.equal(s.events.closed, 0)
    assert.equal(s.events.saved.length, 0)
  })

  it('says so, in the message the screen shows, when the template was made but its custom fields were not saved', async () => {
    const s = await open({ reply: { status: 1, message: 'Email template created.', data: EXISTING, custom_fields: { error: 'The answers could not be written.' } } })
    await s.fill()
    await typeInto(s.k, s.box()!, 'Use for renewals')
    await s.press('Create Template')

    assert.equal(s.events.saved.length, 1)
    assert.match(s.events.saved[0], /Email template created\./)
    assert.match(s.events.saved[0], /Its custom fields were NOT saved: The answers could not be written\./)
  })

  it('shows the Add or change custom fields link only to a person who may manage fields', async () => {
    const yes = await open({ canManage: true })
    assert.match(textOf(yes.k.one('[role="dialog"]')), /Add or change custom fields/)
    active?.restore()
    await disposeAll()

    const no = await open({ canManage: false })
    assert.doesNotMatch(textOf(no.k.one('[role="dialog"]')), /Add or change custom fields/)
  })
})
