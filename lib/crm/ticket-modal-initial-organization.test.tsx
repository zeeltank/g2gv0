import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * R1 of the Support Projects effort: the ticket form takes `initialOrganizationId` (a NEW ticket starts with that organisation chosen) and hands the saved ticket back as the second argument of
 * `onSaved`, so the page of a Support Project can link what was just raised. The real dialog, the real service client and the real hook, with only the network replaced by a small server.
 * Both props are optional: the form without them is the form it always was.
 */

afterEach(async () => { await disposeAll() })

type Screen = Awaited<ReturnType<typeof screenKit>>
type Kit = Screen['k']

const page = (items: unknown[]) => ({ status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total: items.length } } })

interface Saved { method: string; path: string; body: Record<string, unknown> }

async function open(props: Record<string, unknown> = {}) {
  const saved: Saved[] = []
  const handed: Array<{ message: string; ticket: unknown }> = []
  const screen = await screenKit({
    pathname: '/module/crm/support/projects/52',
    respond: (call: Call): unknown => {
      const resolve = /\/field-settings\/resolve\/([^/]+)\/([^/]+)$/.exec(call.path)
      if (resolve) return { success: true, message: 'ok', data: { entity: resolve[1], surface: resolve[2], can_manage: false, fields: [] } }
      if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
      if (call.method === 'GET' && /\/crm\/(organizations|contacts|opportunities|assets|service-contracts)$/.test(call.path)) {
        return page(call.path.endsWith('/organizations') ? [{ id: '135', name: 'Greenfield Public School' }] : [])
      }
      if ((call.method === 'POST' || call.method === 'PUT') && call.path.includes('/crm/')) {
        saved.push({ method: call.method, path: call.path, body: call.body as Record<string, unknown> })
        return { status: 1, message: 'Ticket saved.', data: { id: '77', title: 'Printer on fire', organizationId: '135' } }
      }
      return undefined
    },
  })
  const { CreateTicketModal } = await import('../../components/domain/crm/create-ticket-modal')
  await screen.mount(screen.k.h(CreateTicketModal, {
    isOpen: true,
    onClose: () => {},
    onSaved: (message: string, ticket?: unknown) => { handed.push({ message, ticket }) },
    ticket: null,
    ticketStatuses: [],
    ticketPriorities: [],
    ...props,
  }), 100)
  return { ...screen, saved, handed }
}

async function createTicket(k: Kit) {
  const title = k.one('#ticket-title')
  assert.ok(title, 'the title box is drawn')
  await typeInto(k, title, 'Printer on fire')
  await k.tick(20)
  const button = k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === 'Create Ticket')
  assert.ok(button, 'Create Ticket is drawn')
  await k.click(button)
  await k.tick(120)
}

describe('the ticket form, opened from a Support Project (R1)', () => {
  it('starts a NEW ticket with the given organisation chosen: the one request carries it', async () => {
    const s = await open({ initialOrganizationId: '135' })
    await createTicket(s.k)
    assert.equal(s.saved.length, 1)
    assert.equal(s.saved[0].method, 'POST')
    assert.equal(s.saved[0].body.organizationId, '135')
  })

  it('hands the saved ticket back as the second argument of onSaved, after the server\'s own sentence', async () => {
    const s = await open({ initialOrganizationId: '135' })
    await createTicket(s.k)
    assert.equal(s.handed.length, 1)
    assert.equal(s.handed[0].message, 'Ticket saved.')
    assert.deepEqual((s.handed[0].ticket as { id: string }).id, '77', 'the ticket the server answered with, so the page can link it')
  })

  it('without the prop a new ticket starts with no organisation, as it always did', async () => {
    const s = await open()
    await createTicket(s.k)
    assert.equal(s.saved.length, 1)
    assert.equal(s.saved[0].body.organizationId, null)
  })
})
