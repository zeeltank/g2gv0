import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

/**
 * Talent > Administration > Hiring team: the existing Add dialog draws the organisation's own questions, sends the answers WITH the member, and says so when they were not
 * saved. The real panel, hook, section and service; only `fetch` is a stand-in. The roster has no edit form (a row's Deactivate button sends `active` alone), so only Add is wired.
 */

const NOTE: ResolvedField = {
  id: 92,
  key: 'panel_note',
  label: 'Panel note',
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
}

// The roles come from the server (the organisation's own list), in list order: the first one is what the dialog starts on.
const ROLES = [
  { id: 11, role_key: 'hr_manager', name: 'HR Manager', can_recruit: true, can_interview: true, profile_id: null, profile_name: null, sort_order: 10, active: true, member_count: 0 },
  { id: 12, role_key: 'recruiter', name: 'Recruiter', can_recruit: true, can_interview: true, profile_id: null, profile_name: null, sort_order: 20, active: true, member_count: 0 },
  { id: 13, role_key: 'interviewer', name: 'Interviewer', can_recruit: false, can_interview: true, profile_id: null, profile_name: null, sort_order: 30, active: true, member_count: 0 },
]

const ROSTER = {
  status: 1,
  message: 'ok',
  data: {
    members: [],
    summary: { total: 0, active: 0, by_role: { 'HR Manager': 0, Recruiter: 0, Interviewer: 0 } },
    roles: ROLES,
    assignable: [{ id: 5, name: 'Ravi Shah', employee_no: 'E-5', department_id: null, department: null }],
    assignable_total: 1,
    assignable_capped: false,
    departments: [],
    permissions: { can_manage: true, can_add: true, can_edit: true, can_delete: true },
  },
}

const MEMBER = {
  id: 31, user_id: 5, name: 'Ravi Shah', initials: 'RS', employee_no: 'E-5', email: null, department_id: null, department: null, role: 'Recruiter', role_id: 12, role_key: 'recruiter', role_active: true,
  can_recruit: true, can_interview: true, active: true, added_on: '2026-12-21', system_role: null, can_open_recruitment: null,
}

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  create?: (call: Call) => unknown
}

async function openPanel(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: '/module/talent/administration',
    respond: (call: Call) => {
      if (call.path.endsWith('/talent/hiring-team') && call.method === 'GET') return ROSTER
      if (call.path.endsWith('/talent/hiring-team') && call.method === 'POST') return opts.create ? opts.create(call) : { status: 1, message: 'Added to the hiring team', data: MEMBER }
      if (call.path.includes('/field-settings/resolve/talent_team_members/create')) {
        return { success: true, message: 'ok', data: { entity: 'talent_team_members', surface: 'create', can_manage: opts.canManage ?? false, fields: opts.fields ?? [] } }
      }
      return undefined
    },
  })
  active = screen

  const { HiringTeamPanel } = await import('../../components/domain/talent/administration/hiring-team-panel')
  await screen.mount(screen.k.h(HiringTeamPanel), 80)

  const { k } = screen
  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const dialog = () => k.one('[role="dialog"]') as HTMLElement | null

  // Opens the Add dialog and picks the one employee the roster offers.
  const openAdd = async () => {
    const add = button('Add the first member') ?? button('Add member')
    assert.ok(add, 'the existing Add action is drawn')
    await k.click(add)
    await settle(k, 10)
  }
  const pickEmployee = async () => {
    const trigger = k.one('#ht-user [role="combobox"]') as HTMLElement | null
    assert.ok(trigger, 'the employee picker is in the dialog')
    await k.click(trigger)
    await settle(k, 4)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith('Ravi Shah'))
    assert.ok(option, 'Ravi Shah is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  const note = () => {
    const label = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).startsWith(NOTE.label)) as HTMLLabelElement | undefined
    return label?.htmlFor ? (k.one(`[id="${label.htmlFor}"]`) as HTMLInputElement | null) : null
  }
  const save = async () => {
    const submit = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Add member') as HTMLButtonElement | undefined
    assert.ok(submit, 'the dialog has its own Add member button')
    await k.click(submit)
    await settle(k, 10)
  }
  const posts = () => screen.calls.filter((call) => call.path.endsWith('/talent/hiring-team') && call.method === 'POST')

  return { ...screen, button, dialog, openAdd, pickEmployee, note, save, posts }
}

describe('Hiring team custom fields', () => {
  it('draws the shared custom section in the existing Add dialog and sends the typed answer with the member', async () => {
    const s = await openPanel({ fields: [NOTE] })
    await s.openAdd()
    await s.pickEmployee()

    const box = s.note()
    assert.ok(box, 'the organisation’s question is drawn in the dialog')
    assert.ok(textOf(s.dialog()).includes('Additional details'), 'under its own heading')
    await typeInto(s.k, box, 'Engineering panel')
    await s.save()

    assert.equal(s.posts().length, 1)
    const body = s.posts()[0].body as { role_id?: number; user_id?: number; custom_fields?: unknown }
    assert.deepEqual(body.custom_fields, { '92': 'Engineering panel' })
    assert.equal(body.role_id, 11, 'the role is the first one the server lists (it is switched on), sent by its id')
    assert.equal(body.user_id, 5, 'and the person is the one picked in the dialog, never the signed-in person')
    assert.equal(s.dialog(), null, 'the dialog closes after the save')
  })

  it('blocks the save while a required answer is empty, with the sentence beside the question', async () => {
    const s = await openPanel({ fields: [NOTE] })
    await s.openAdd()
    await s.pickEmployee()

    await s.save()

    assert.equal(s.posts().length, 0, 'nothing was sent')
    assert.ok(s.dialog(), 'the dialog stays open')
    const box = s.note()
    assert.ok(box)
    assert.equal(box.getAttribute('aria-invalid'), 'true')
    assert.ok(textOf(s.dialog()).includes('This field is required.'))
  })

  it('shows the server’s sentence beside the question when it refuses the answer, and keeps what was typed', async () => {
    const s = await openPanel({
      fields: [NOTE],
      create: () => ({ status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.92': ['That panel name is taken.'] }, __status: 422 }),
    })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.note() as Element, 'Engineering panel')
    await s.save()

    assert.equal(s.posts().length, 1)
    assert.ok(textOf(s.dialog()).includes('That panel name is taken.'))
    assert.equal((s.note() as HTMLInputElement).value, 'Engineering panel')
  })

  it('says so when the member was added but its custom fields were not saved', async () => {
    const s = await openPanel({
      fields: [NOTE],
      create: () => ({ status: 1, message: 'Added to the hiring team', data: MEMBER, custom_fields: { error: 'The answers could not be stored. Send them again from the record’s page.' } }),
    })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.note() as Element, 'Engineering panel')
    await s.save()

    assert.equal(s.posts().length, 1)
    assert.equal(s.dialog(), null, 'the member was added, so the dialog closes')
    assert.ok(s.k.bodyText().includes('Its custom fields were NOT saved: The answers could not be stored.'), 'and the roster says the answers were not kept')
  })

  it('offers the Field settings link only to a person who may manage the fields', async () => {
    const manager = await openPanel({ fields: [NOTE], canManage: true })
    await manager.openAdd()
    assert.ok(textOf(manager.dialog()).includes('Add or change custom fields'))
    assert.ok(manager.k.all('[role="dialog"] a').some((link) => (link.getAttribute('href') ?? '').includes('entity=talent_team_members&surface=create')))
  })

  it('is the dialog it always was when the organisation has no questions of its own', async () => {
    const s = await openPanel({ fields: [] })
    await s.openAdd()
    await s.pickEmployee()

    assert.equal(textOf(s.dialog()).includes('Additional details'), false)
    assert.equal(textOf(s.dialog()).includes('Add or change custom fields'), false)
    await s.save()

    assert.equal(s.posts().length, 1)
    assert.equal((s.posts()[0].body as { custom_fields?: unknown }).custom_fields, undefined, 'no custom_fields key is sent')
  })
})
