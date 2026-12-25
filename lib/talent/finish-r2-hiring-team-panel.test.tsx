import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Talent > Administration > Hiring team, made real (25 Dec 2026, Talent round 2): the roles come from the server, a person's role can be changed on the row, each member shows the
 * system role they really have, the Add dialog's picker asks the server, and every button follows what the server says the caller may do. The real panel, hooks and service in a
 * fake browser; only `fetch` is a stand-in.
 */

const role = (id: number, key: string, name: string, over: Record<string, unknown> = {}) => ({
  id, role_key: key, name, can_recruit: true, can_interview: true, profile_id: null, profile_name: null, sort_order: id * 10, active: true, member_count: 0, ...over,
})

const ROLES = [
  role(11, 'hr_manager', 'HR Manager'),
  role(12, 'recruiter', 'Recruiter'),
  role(13, 'interviewer', 'Interviewer', { can_recruit: false }),
  role(14, 'panel_chair', 'Panel Chair', { can_recruit: false }),
]

const member = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id, user_id: 100 + id, name, initials: name.split(' ').map((part) => part[0]).join(''), employee_no: `E-${id}`, email: null, department_id: null, department: null,
  role: 'Recruiter', role_id: 12, role_key: 'recruiter', role_active: true, can_recruit: true, can_interview: true, active: true, added_on: '2026-12-21',
  system_role: { id: 22, name: 'Recruiter', key: 'recruiter' }, can_open_recruitment: true, ...over,
})

const RAVI = { id: 5, name: 'Ravi Shah', employee_no: 'E-5', department_id: null, department: null }
const EVERYTHING = { can_manage: true, can_add: true, can_edit: true, can_delete: true }
const NOTHING = { can_manage: false, can_add: false, can_edit: false, can_delete: false }

function roster(over: Record<string, unknown> = {}) {
  return {
    status: 1,
    message: 'ok',
    data: {
      members: [member(31, 'Ana Patel')],
      summary: { total: 1, active: 1, by_role: { 'HR Manager': 0, Recruiter: 1, Interviewer: 0, 'Panel Chair': 0 } },
      roles: ROLES,
      assignable: [RAVI],
      assignable_total: 1,
      assignable_capped: false,
      departments: [],
      permissions: EVERYTHING,
      ...over,
    },
  }
}

const node = (id: number, label: string, link: string, parent: number | null, children: unknown[] = []) => ({
  id, label, icon: null, access_link: link, page_type: children.length ? null : 'page', sort_order: id, parent_id: parent, children,
})

/** The two screens the warning links to, in the signed-in person's own menu. */
const MENU_WITH_BOTH = [node(300, 'Organization', '/module/organizational-management', null, [
  node(301, 'User Management', '/module/organizational-management/user-management', 300, [
    node(302, 'Employee Directory', '/module/organizational-management/user-management/employee-directory', 301),
    node(303, 'Roles & Permissions', '/module/organizational-management/user-management/role-and-permissions', 301),
  ]),
])]

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  roster?: (call: Call) => unknown
  menu?: unknown[]
  respond?: (call: Call) => unknown
}

async function openPanel(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: '/module/talent-management/administration',
    respond: (call: Call) => {
      const answered = opts.respond?.(call)
      if (answered !== undefined) return answered
      if (call.path.endsWith('/talent/hiring-team') && call.method === 'GET') return opts.roster ? opts.roster(call) : roster()
      if (call.path.endsWith('/talent/hiring-team') && call.method === 'POST') return { status: 1, message: 'Added to the hiring team', data: member(32, 'Ravi Shah') }
      if (/\/talent\/hiring-team\/\d+$/.test(call.path) && call.method === 'PUT') return { status: 1, message: 'Hiring team updated', data: member(31, 'Ana Patel') }
      if (call.path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { entity: 'talent_team_members', surface: 'create', can_manage: false, fields: [] } }
      return undefined
    },
  })
  active = screen

  if (opts.menu) screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: opts.menu }))

  const { HiringTeamPanel } = await import('../../components/domain/talent/administration/hiring-team-panel')
  await screen.mount(screen.k.h(HiringTeamPanel), 80)

  const { k } = screen
  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const combo = (label: string) => (k.one(`[role="combobox"][aria-label="${label}"]`) ?? k.one(`[aria-label="${label}"] [role="combobox"]`)) as HTMLElement | null
  /** Opens a select and returns the options it has just drawn (a list that was opened earlier may still be in the page). */
  const openSelect = async (trigger: HTMLElement | null) => {
    assert.ok(trigger, 'the select is drawn')
    const before = new Set(k.all('[role="option"]'))
    await k.click(trigger)
    await settle(k, 4)
    return k.all('[role="option"]').filter((option) => !before.has(option))
  }
  /** Opens a select, reads what it offers, and closes it again. */
  const optionsOf = async (trigger: HTMLElement | null) => {
    const options = (await openSelect(trigger)).map((option) => textOf(option))
    await k.press('Escape')
    await settle(k, 4)
    return options
  }
  const choose = async (trigger: HTMLElement | null, optionText: string) => {
    const option = (await openSelect(trigger)).find((candidate) => textOf(candidate).startsWith(optionText))
    assert.ok(option, `${optionText} is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 6)
  }
  const dialog = () => k.one('[role="dialog"]') as HTMLElement | null
  const rosterReads = () => screen.calls.filter((call) => call.path.endsWith('/talent/hiring-team') && call.method === 'GET')
  const writes = (method: string) => screen.calls.filter((call) => call.path.includes('/talent/hiring-team') && call.method === method)

  return { ...screen, button, combo, optionsOf, choose, dialog, rosterReads, writes }
}

describe('the roles come from the server', () => {
  it('draws a card for each role it sends, offers them in the role filter and in the Add dialog, and starts the dialog on the first', async () => {
    const s = await openPanel({
      roster: () => roster({ summary: { total: 6, active: 6, by_role: { 'HR Manager': 1, Recruiter: 2, Interviewer: 0, 'Panel Chair': 3 } } }),
    })

    const card = s.k.all('span').find((candidate) => textOf(candidate) === 'Panel Chair')
    assert.ok(card, 'a card for a role the organisation made')
    assert.equal(textOf(card.nextElementSibling), '3', 'with how many hold it')
    assert.equal(textOf(s.k.all('span').find((candidate) => textOf(candidate) === 'Interviewer')?.nextElementSibling), '0', 'every role shows, even at zero')

    assert.deepEqual(await s.optionsOf(s.combo('Filter by role')), ['All roles', 'HR Manager', 'Recruiter', 'Interviewer', 'Panel Chair'])

    await s.k.click(s.button('Add member') as HTMLElement)
    await settle(s.k, 10)
    // read before the list is opened: Escape on a list inside a dialog closes the whole dialog
    assert.ok(textOf(s.k.one('#ht-role [role="combobox"]')).startsWith('HR Manager'), 'the first role that is switched on is the default')
    assert.deepEqual(await s.optionsOf(s.k.one('#ht-role [role="combobox"]')), ['HR Manager', 'Recruiter', 'Interviewer', 'Panel Chair'])
  })

  it('sends the person that was picked and the role by its id', async () => {
    const s = await openPanel()
    await s.k.click(s.button('Add member') as HTMLElement)
    await settle(s.k, 10)
    await s.choose(s.k.one('#ht-user [role="combobox"]'), 'Ravi Shah')
    await s.choose(s.k.one('#ht-role [role="combobox"]'), 'Interviewer')
    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Add member') as HTMLElement)
    await settle(s.k, 10)

    const posts = s.writes('POST')
    assert.equal(posts.length, 1)
    const body = posts[0].body as { user_id?: number; role_id?: number; role?: string }
    assert.equal(body.user_id, 5, 'the picked employee, never the signed-in person')
    assert.equal(body.role_id, 13)
    assert.equal(body.role, undefined, 'no word: the id says which role')
  })

  it('changes the role on the row, and keeps a role that has been switched off in the list marked as such', async () => {
    const s = await openPanel({
      roster: () => roster({
        members: [member(31, 'Ana Patel'), member(32, 'Old Hand', { role: 'Retired role', role_id: 15, role_key: 'retired_role', role_active: false, can_recruit: false, can_interview: false })],
      }),
    })

    const select = s.combo('Role of Ana Patel')
    assert.ok(select, 'the role is a select for somebody who may edit')
    assert.ok(textOf(select).startsWith('Recruiter'))

    const before = s.rosterReads().length
    await s.choose(select, 'Interviewer')
    const puts = s.writes('PUT')
    assert.equal(puts.length, 1)
    assert.ok(puts[0].path.endsWith('/talent/hiring-team/31'))
    assert.equal((puts[0].body as { role_id?: number }).role_id, 13)
    assert.equal(s.rosterReads().length, before + 1, 'the roster is read again after the change')

    const retired = await s.optionsOf(s.combo('Role of Old Hand'))
    assert.equal(retired[0], 'Retired role (inactive role)', 'the role they hold is always on the list, marked')
    assert.deepEqual(retired.slice(1), ['HR Manager', 'Recruiter', 'Interviewer', 'Panel Chair'])
  })
})

describe('the system role each member really has', () => {
  const people = [
    member(31, 'Asha Rao', { system_role: { id: 17, name: 'Employee', key: 'employee' }, can_open_recruitment: false }),
    member(32, 'Bo Mehta', { system_role: { id: 22, name: 'Recruiter', key: 'recruiter' }, can_open_recruitment: true }),
    member(33, 'Cy Nair', { system_role: null, can_open_recruitment: null }),
  ]

  it('says in one plain sentence that a system role cannot open Recruitment, with the two places to change it, and says nothing for anybody else', async () => {
    const s = await openPanel({ roster: () => roster({ members: people }), menu: MENU_WITH_BOTH })

    const text = textOf(s.k.one('table'))
    assert.ok(text.includes("Asha's system role is Employee, which cannot open Recruitment."))
    assert.equal(text.split('cannot open Recruitment').length - 1, 1, 'only for the person whose system role cannot')
    assert.ok(textOf(s.k.all('td')[2]).startsWith('Employee'), 'the System role column shows the role')

    const links = s.k.all('table a').map((link) => [textOf(link), link.getAttribute('href')])
    assert.deepEqual(links, [
      ['Change their system role in Employee Directory', '/module/organizational-management/user-management/employee-directory'],
      ['Change what that role can open in Roles & Permissions', '/module/organizational-management/user-management/role-and-permissions'],
    ])
  })

  it('draws no link to a screen the signed-in person cannot open', async () => {
    const s = await openPanel({ roster: () => roster({ members: people }) })   // the default menu holds neither screen

    assert.ok(textOf(s.k.one('table')).includes("Asha's system role is Employee, which cannot open Recruitment."))
    assert.equal(s.k.all('table a').length, 0)
  })
})

describe('the Add dialog asks the server who can be added', () => {
  const FIFTY = Array.from({ length: 50 }, (_, index) => ({ id: 200 + index, name: `Person ${index}`, employee_no: `P-${index}`, department_id: null, department: null }))

  it('waits for the person to stop typing, asks once, shows the real employee number, and says how many there are when the list is cut', async () => {
    const s = await openPanel({
      roster: (call) => (call.query.get('q')
        ? roster({ assignable: [RAVI], assignable_total: 1, assignable_capped: false })
        : roster({ assignable: FIFTY, assignable_total: 312, assignable_capped: true })),
    })
    await s.k.click(s.button('Add member') as HTMLElement)
    await settle(s.k, 10)

    assert.ok(textOf(s.dialog()).includes('Showing the first 50 of 312: type to narrow.'))

    const find = s.k.one('#ht-find') as HTMLInputElement
    assert.ok(find, 'a box to find somebody')
    const searches = () => s.rosterReads().filter((call) => call.query.get('q'))
    for (const typed of ['r', 'ra', 'rav']) {
      await typeInto(s.k, find, typed)
      await s.k.tick(100)
    }
    assert.equal(searches().length, 0, 'nothing is asked while the person is still typing')

    await s.k.tick(400)
    await settle(s.k, 6)
    assert.deepEqual(searches().map((call) => call.query.get('q')), ['rav'], 'one question, with what was typed')
    assert.deepEqual(await s.optionsOf(s.k.one('#ht-user [role="combobox"]')), ['Ravi Shah (E-5)'])
    assert.equal(textOf(s.dialog()).includes('type to narrow'), false, 'the note goes when everybody who matches is listed')
  })

  it('says so when nobody matches, and goes back to the first list when the box is emptied', async () => {
    const s = await openPanel({ roster: (call) => (call.query.get('q') ? roster({ assignable: [], assignable_total: 0 }) : roster()) })
    await s.k.click(s.button('Add member') as HTMLElement)
    await settle(s.k, 10)

    await typeInto(s.k, s.k.one('#ht-find') as Element, 'zzz')
    await s.k.tick(450)
    await settle(s.k, 6)
    assert.ok(textOf(s.k.one('#ht-user')).includes('No one matches that'))

    await typeInto(s.k, s.k.one('#ht-find') as Element, '')
    await settle(s.k, 6)
    assert.deepEqual(await s.optionsOf(s.k.one('#ht-user [role="combobox"]')), ['Ravi Shah (E-5)'])
  })
})

describe('what the caller may do', () => {
  it('draws no write button for a caller the server says may not write, and no role select', async () => {
    const s = await openPanel({ roster: () => roster({ permissions: NOTHING, assignable: [], assignable_total: 0 }) })

    for (const name of ['Add member', 'Manage roles', 'Deactivate']) assert.equal(s.button(name), undefined, `${name} is not drawn`)
    assert.equal(s.k.all('button[aria-label^="Remove "]').length, 0, 'no remove button')
    assert.equal(s.combo('Role of Ana Patel'), null, 'the role is plain text')
    assert.ok(textOf(s.k.one('table')).includes('Ana Patel'), 'but the roster itself is there')
  })

  it('draws each button by its own right', async () => {
    const edit = await openPanel({ roster: () => roster({ permissions: { can_manage: true, can_add: false, can_edit: true, can_delete: false } }) })
    assert.ok(edit.button('Deactivate'))
    assert.ok(edit.button('Manage roles'), 'Manage roles for somebody who may change a role')
    assert.equal(edit.button('Add member'), undefined)
    assert.equal(edit.k.all('button[aria-label^="Remove "]').length, 0)
    assert.ok(edit.combo('Role of Ana Patel'))
  })

  it('offers no first-member button to a caller who may not add, in an empty roster', async () => {
    const s = await openPanel({ roster: () => roster({ members: [], permissions: NOTHING }) })

    assert.ok(s.k.bodyText().includes('No one on the hiring team yet'))
    assert.equal(s.button('Add the first member'), undefined)
  })

  it('a refusal says so in one sentence, with nothing to press and not the empty state', async () => {
    const s = await openPanel({ roster: () => ({ status: 0, message: 'You do not have permission to perform this action.', __status: 403 }) })

    const text = s.k.bodyText()
    assert.ok(text.includes('You do not have access to this.'))
    assert.equal(text.includes('No one on the hiring team yet'), false)
    assert.equal(s.button('Try again'), undefined, 'asking again can only be refused again')
    assert.equal(s.button('Add member'), undefined)
  })

  it('a failure that is not a refusal says what happened and offers Try again, which works', async () => {
    let failing = true
    const s = await openPanel({ roster: () => (failing ? { status: 0, message: 'The roster is not answering.', __status: 500 } : roster()) })

    assert.ok(s.k.bodyText().includes('The roster is not answering.'))
    const retry = s.button('Try again')
    assert.ok(retry, 'Try again is drawn')
    failing = false
    await s.k.click(retry)
    await settle(s.k, 10)
    assert.ok(textOf(s.k.one('table')).includes('Ana Patel'))
  })
})

describe('a server older than this screen', () => {
  const OLD = {
    status: 1,
    message: 'ok',
    data: {
      members: [{ id: 1, user_id: 2, name: 'Old Member', initials: 'OM', employee_no: null, email: null, department_id: null, department: null, role: 'Recruiter', active: true, added_on: '2026-12-01' }],
      summary: { total: 1, active: 1, by_role: { 'HR Manager': 0, Recruiter: 1, Interviewer: 0 } },
      roles: ['HR Manager', 'Recruiter', 'Interviewer'],
      assignable: [RAVI],
      departments: [],
    },
  }

  it('shows the three default roles read-only, still adds by the role word, and has no Manage roles or role select', async () => {
    const s = await openPanel({ roster: () => OLD })

    assert.deepEqual(await s.optionsOf(s.combo('Filter by role')), ['All roles', 'HR Manager', 'Recruiter', 'Interviewer'])
    assert.equal(s.button('Manage roles'), undefined, 'the roles cannot be changed on a server that does not store them')
    assert.equal(s.combo('Role of Old Member'), null, 'no ids, so no select on the row')
    assert.ok(s.button('Deactivate'), 'what it always had is still drawn: the server decides')
    assert.ok(textOf(s.k.one('table')).includes('Recruiter'))

    await s.k.click(s.button('Add member') as HTMLElement)
    await settle(s.k, 10)
    await s.choose(s.k.one('#ht-user [role="combobox"]'), 'Ravi Shah')
    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Add member') as HTMLElement)
    await settle(s.k, 10)

    const body = s.writes('POST')[0].body as { role?: string; role_id?: number; user_id?: number }
    assert.equal(body.role, 'HR Manager', 'the word, because there is no id')
    assert.equal(body.role_id, undefined)
    assert.equal(body.user_id, 5)
  })
})

describe('Manage roles', () => {
  it('opens the roles dialog and reads the roster again, once, after something was changed in it', async () => {
    const s = await openPanel({
      respond: (call) => {
        if (call.path.endsWith('/talent/hiring-roles') && call.method === 'GET') {
          return { status: 1, message: 'ok', data: { roles: ROLES, profiles: [], permissions: EVERYTHING, ready: true } }
        }
        if (/\/talent\/hiring-roles\/\d+$/.test(call.path) && call.method === 'PUT') return { status: 1, message: 'Hiring role updated', data: { ...ROLES[2], can_recruit: true } }
        return undefined
      },
    })

    await s.k.click(s.button('Manage roles') as HTMLElement)
    await settle(s.k, 12)
    assert.ok(textOf(s.dialog()).includes('Manage hiring roles'))

    const before = s.rosterReads().length
    const toggle = s.k.one('[role="dialog"] input[aria-label="Interviewer: can be assigned as recruiter"]') as HTMLInputElement
    assert.ok(toggle, 'a switch for each option of each role')
    await s.k.click(toggle)
    await settle(s.k, 8)
    assert.equal(s.rosterReads().length, before, 'not while the dialog is open')

    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Close') as HTMLElement)
    await settle(s.k, 10)
    assert.equal(s.rosterReads().length, before + 1, 'once, when it closes')
  })
})
