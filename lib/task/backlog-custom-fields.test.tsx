import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Add / Edit backlog item dialog of Task Management. The real board, dialog, hook, section and task
 * service client; only the network is replaced. The server's own checks are not run here.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const NOTE: ResolvedField = {
  id: 96, key: 'backlog_note', label: 'Backlog note', type: 'text', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const ITEM = {
  id: '12', title: 'Post the offer on social media', notes: null, type: 'ROUTINE', priority: 'Medium', status: 'OPEN', rank: 0,
  project_id: null, workstream_id: null, task_id: null, project_name: null, project_code: null, workstream_name: null, task_title: null, task_status: null,
  created_at: '2026-12-01 10:00:00', updated_at: '2026-12-01 10:00:00',
}

interface Setup {
  /** Start with this item's Edit dialog instead of the Add dialog. */
  edit?: boolean
  canManage?: boolean
  stored?: string | null
  reply?: unknown
}

async function open(setup: Setup = {}) {
  const surface = setup.edit ? 'edit' : 'create'
  const screen = await screenKit({
    pathname: '/module/task-management/backlog',
    respond: (call: Call) => {
      if (call.path.includes(`/field-settings/resolve/task_management_backlog_items/${surface}`)) {
        return { success: true, message: 'ok', data: { entity: 'task_management_backlog_items', surface, can_manage: setup.canManage ?? false, fields: [{ ...NOTE, value: setup.stored ?? null }] } }
      }
      if (call.method === 'GET' && call.path.endsWith('/task-management/backlog')) {
        return { status: 1, message: 'ok', data: { items: setup.edit ? [ITEM] : [], options: { types: ['NEW', 'FIX', 'IMPROVE', 'SETUP', 'ROUTINE', 'REQUEST'], priorities: ['High', 'Medium', 'Low'], statuses: ['OPEN', 'ASSIGNED', 'DONE', 'DROPPED'] } } }
      }
      if (call.method === 'POST' || call.method === 'PUT') return setup.reply ?? { status: 1, message: 'Added to the backlog.', data: { id: '13' } }
      return undefined
    },
  })
  active = screen
  const { k } = screen
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }))
  const { BacklogBoard } = await import('../../components/domain/task/backlog-board')
  await screen.mount(k.h(BacklogBoard, { projectId: null, autoOpenAdd: !setup.edit }), 120)

  if (setup.edit) {
    const edit = k.all('button').find((button) => button.getAttribute('aria-label') === `Edit ${ITEM.title}`)
    assert.ok(edit, 'the item\'s Edit button is drawn')
    await k.click(edit)
    await k.tick(120)
  }

  const dialog = () => k.one('[role="dialog"]')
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
  const title = () => k.all('[role="dialog"] input').find((input) => input.getAttribute('placeholder') === 'e.g. Post on social media') as HTMLInputElement | undefined
  const writes = (method: string) => screen.calls.filter((call) => call.method === method && call.path.includes('/task-management/backlog'))
  return { ...screen, dialog, box, press, title, writes }
}

describe('backlog custom fields', () => {
  it('draws the shared section in the existing Add to backlog dialog after asking the server once for the create screen', async () => {
    const s = await open()
    assert.ok(s.box(), 'the question is drawn')
    assert.equal(s.box()!.getAttribute('aria-required'), 'true')
    assert.deepEqual(
      s.calls.filter((call) => call.path.includes('/field-settings/resolve/')).map((call) => call.path.replace(/^.*\/platform/, '')),
      ['/field-settings/resolve/task_management_backlog_items/create'],
    )
  })

  it('stops an empty required answer on the client, beside the field, and sends no request', async () => {
    const s = await open()
    await typeInto(s.k, s.title()!, 'Post the offer on social media')
    await s.press('Add to backlog')
    assert.equal(s.writes('POST').length, 0, 'nothing was created')
    assert.match(textOf(s.dialog()), /This field is required\./)
  })

  it('sends a filled answer in the one create request, next to the item\'s own fields', async () => {
    const s = await open()
    await typeInto(s.k, s.title()!, 'Post the offer on social media')
    await typeInto(s.k, s.box()!, 'Ask the finance team')
    await s.press('Add to backlog')

    const made = s.writes('POST')
    assert.equal(made.length, 1, 'one create request')
    const body = made[0].body as Record<string, unknown>
    assert.deepEqual(body.custom_fields, { 96: 'Ask the finance team' })
    assert.equal(body.title, 'Post the offer on social media')
    assert.equal(s.dialog(), null, 'the dialog closes once the item is saved')
  })

  it('sends only the changed answer when an existing item is edited, to its own address', async () => {
    const s = await open({ edit: true, stored: 'Old note' })
    assert.equal(s.box()!.value, 'Old note', 'the stored answer is drawn')

    await s.press('Save changes')
    assert.equal((s.writes('PUT')[0].body as Record<string, unknown>).custom_fields, undefined, 'an untouched answer is not rewritten')

    // The dialog closed after that save; open it again and change the answer.
    const edit = s.k.all('button').find((button) => button.getAttribute('aria-label') === `Edit ${ITEM.title}`)
    await s.k.click(edit!)
    await s.k.tick(120)
    await typeInto(s.k, s.box()!, 'New note')
    await s.press('Save changes')

    const puts = s.writes('PUT')
    assert.equal(puts.length, 2)
    assert.ok(puts[1].path.endsWith('/task-management/backlog/12'))
    assert.deepEqual((puts[1].body as Record<string, unknown>).custom_fields, { 96: 'New note' })
  })

  it('puts the server sentence about a refused answer beside the question and keeps the dialog open with what was typed', async () => {
    const s = await open({ reply: { __status: 422, status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.96': ['That is not a note we accept.'] } } })
    await typeInto(s.k, s.title()!, 'Post the offer on social media')
    await typeInto(s.k, s.box()!, 'Walk-in')
    await s.press('Add to backlog')

    assert.equal(s.writes('POST').length, 1)
    assert.ok(s.dialog(), 'the dialog stays open')
    assert.match(textOf(s.dialog()), /That is not a note we accept\./)
    assert.equal(s.box()!.value, 'Walk-in', 'what was typed is kept')
  })

  it('says so, in the message the board shows, when the item was added but its custom fields were not saved', async () => {
    const s = await open({ reply: { status: 1, message: 'Added to the backlog.', data: { id: '13' }, custom_fields: { error: 'The answers could not be written.' } } })
    await typeInto(s.k, s.title()!, 'Post the offer on social media')
    await typeInto(s.k, s.box()!, 'Ask the finance team')
    await s.press('Add to backlog')

    assert.equal(s.writes('POST').length, 1)
    assert.match(s.k.bodyText(), /Its custom fields were NOT saved: The answers could not be written\./)
  })

  it('shows the Add or change custom fields link only to a person who may manage fields', async () => {
    const yes = await open({ canManage: true })
    assert.match(textOf(yes.dialog()), /Add or change custom fields/)
    active?.restore()
    await disposeAll()

    const no = await open({ canManage: false })
    assert.doesNotMatch(textOf(no.dialog()), /Add or change custom fields/)
  })
})
