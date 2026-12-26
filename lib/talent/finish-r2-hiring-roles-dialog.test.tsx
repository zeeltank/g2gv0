import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Talent > Administration > Hiring team > Manage roles (25 Dec 2026, Talent round 2): every hiring role with the two options it carries, the system role it is linked to, whether it
 * is switched on and how many people hold it, and a form to add one. The real dialog, hook and service in a fake browser; only `fetch` is a stand-in.
 */

const role = (id: number, key: string, name: string, over: Record<string, unknown> = {}) => ({
  id, role_key: key, name, can_recruit: true, can_interview: true, profile_id: null, profile_name: null, sort_order: id * 10, active: true, member_count: 0, ...over,
})

const ROLES = [
  role(11, 'hr_manager', 'HR Manager', { profile_id: 19, profile_name: 'HR Manager', member_count: 1 }),
  role(12, 'recruiter', 'Recruiter', { profile_id: 22, profile_name: 'Recruiter', member_count: 2 }),
  role(13, 'interviewer', 'Interviewer', { can_recruit: false }),
]
const PROFILES = [
  { id: 19, name: 'HR Manager', role_key: 'hr_manager' },
  { id: 22, name: 'Recruiter', role_key: 'recruiter' },
  { id: 17, name: 'Employee', role_key: 'employee' },
]
const EVERYTHING = { can_manage: true, can_add: true, can_edit: true, can_delete: true }
const NOTHING = { can_manage: false, can_add: false, can_edit: false, can_delete: false }

const answer = (over: Record<string, unknown> = {}) => ({ status: 1, message: 'ok', data: { roles: ROLES, profiles: PROFILES, permissions: EVERYTHING, ready: true, ...over } })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  list?: (call: Call) => unknown
  write?: (call: Call) => unknown
}

async function openDialog(opts: OpenOptions = {}) {
  const changed: number[] = []
  const screen = await screenKit({
    pathname: '/module/talent-management/administration',
    respond: (call: Call) => {
      if (call.path.endsWith('/talent/hiring-roles') && call.method === 'GET') return opts.list ? opts.list(call) : answer()
      if (opts.write && call.method !== 'GET') {
        const written = opts.write(call)
        if (written !== undefined) return written
      }
      if (call.path.endsWith('/talent/hiring-roles') && call.method === 'POST') {
        const body = call.body as { name: string; can_recruit: boolean; can_interview: boolean; profile_id: number | null }
        const profile = PROFILES.find((candidate) => candidate.id === body.profile_id)
        return { status: 1, message: 'Hiring role added', data: role(14, 'panel_chair', body.name, { can_recruit: body.can_recruit, can_interview: body.can_interview, profile_id: body.profile_id, profile_name: profile?.name ?? null }) }
      }
      if (/\/talent\/hiring-roles\/\d+$/.test(call.path) && call.method === 'PUT') {
        const id = Number(call.path.split('/').pop())
        const change = call.body as Record<string, unknown>
        const profileId = 'profile_id' in change ? (change.profile_id as number | null) : undefined
        const base = ROLES.find((candidate) => candidate.id === id) as Record<string, unknown>
        return {
          status: 1,
          message: 'Hiring role updated',
          data: {
            ...base,
            ...(change.can_recruit !== undefined ? { can_recruit: change.can_recruit } : {}),
            ...(change.can_interview !== undefined ? { can_interview: change.can_interview } : {}),
            ...(change.active !== undefined ? { active: change.active } : {}),
            ...(profileId !== undefined ? { profile_id: profileId, profile_name: PROFILES.find((candidate) => candidate.id === profileId)?.name ?? null } : {}),
          },
        }
      }
      return undefined
    },
  })
  active = screen

  const { HiringRolesDialog } = await import('../../components/domain/talent/administration/hiring-roles-dialog')
  await screen.mount(screen.k.h(HiringRolesDialog, { open: true, onOpenChange: () => {}, onCloseAutoFocus: () => {}, onChanged: () => { changed.push(1) } }), 80)

  const { k } = screen
  const dialog = () => k.one('[role="dialog"]') as HTMLElement | null
  const button = (name: string) => k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const switchOf = (label: string) => k.one(`[role="dialog"] input[aria-label="${label}"]`) as HTMLInputElement | null
  const combo = (label: string) => (k.one(`[role="combobox"][aria-label="${label}"]`) ?? k.one(`[aria-label="${label}"] [role="combobox"]`)) as HTMLElement | null
  /** Opens a select and returns the options it has just drawn (a list that was opened earlier may still be in the page). */
  const openSelect = async (trigger: HTMLElement | null) => {
    assert.ok(trigger, 'the select is drawn')
    const before = new Set(k.all('[role="option"]'))
    await k.click(trigger)
    await settle(k, 4)
    return k.all('[role="option"]').filter((option) => !before.has(option))
  }
  const choose = async (trigger: HTMLElement | null, optionText: string) => {
    const option = (await openSelect(trigger)).find((candidate) => textOf(candidate) === optionText)
    assert.ok(option, `${optionText} is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 6)
  }
  const optionsOf = async (trigger: HTMLElement | null) => {
    const options = (await openSelect(trigger)).map((option) => textOf(option))
    await k.press('Escape')
    await settle(k, 4)
    return options
  }
  const writes = (method: string) => screen.calls.filter((call) => call.path.includes('/talent/hiring-roles') && call.method === method)

  return { ...screen, changed, dialog, button, switchOf, combo, choose, optionsOf, writes }
}

describe('the list', () => {
  it('lists every role with how many people hold it, its two options, its system role and whether it is on, and says what a role does not do', async () => {
    const s = await openDialog()

    const text = textOf(s.dialog())
    assert.ok(text.includes('These roles do not give anyone access by themselves.'), text)
    assert.ok(text.includes('What a person can open is decided by their system role in Roles & Permissions.'), text)

    const rows = s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li')
    assert.equal(rows.length, 3)
    const header = (row: Element) => Array.from(row.querySelectorAll('span')).slice(0, 2).map((span) => textOf(span))
    assert.deepEqual(header(rows[0]), ['HR Manager', '1 person'])
    assert.deepEqual(header(rows[1]), ['Recruiter', '2 people'])

    assert.equal(s.switchOf('Recruiter: can be assigned as recruiter')?.checked, true)
    assert.equal(s.switchOf('Interviewer: can be assigned as recruiter')?.checked, false)
    assert.equal(s.switchOf('Interviewer: can sit on interview panels')?.checked, true)
    assert.equal(s.switchOf('Recruiter: switched on')?.checked, true)
    assert.ok(textOf(s.combo('Recruiter: system role')).startsWith('Recruiter'))
    assert.ok(textOf(s.combo('Interviewer: system role')).startsWith('None'))
    assert.deepEqual(await s.optionsOf(s.combo('Interviewer: system role')), ['None', 'HR Manager', 'Recruiter', 'Employee'])
  })

  it('a role that is switched off is still listed, marked as switched off', async () => {
    const s = await openDialog({ list: () => answer({ roles: [...ROLES.slice(0, 2), role(13, 'interviewer', 'Interviewer', { active: false })] }) })

    assert.equal(s.switchOf('Interviewer: switched on')?.checked, false)
    assert.ok(textOf(s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li')[2]).includes('Switched off'))
  })
})

describe('changing a role', () => {
  it('a switch saves its own change and nothing else, and does not send the signed-in person\'s own role as the system role', async () => {
    const s = await openDialog()

    await s.k.click(s.switchOf('Interviewer: can be assigned as recruiter') as HTMLElement)
    await settle(s.k, 8)

    const puts = s.writes('PUT')
    assert.equal(puts.length, 1)
    assert.ok(puts[0].path.endsWith('/talent/hiring-roles/13'))
    const body = puts[0].body as Record<string, unknown>
    assert.equal(body.can_recruit, true)
    assert.equal('profile_id' in body, false, 'the signed-in person\'s own role is not the system role of this hiring role')
    assert.equal(s.switchOf('Interviewer: can be assigned as recruiter')?.checked, true, 'the list shows what the server saved')
    assert.equal(s.changed.length, 1, 'the roster behind the dialog is told')

    await s.k.click(s.switchOf('Recruiter: switched on') as HTMLElement)
    await settle(s.k, 8)
    assert.equal((s.writes('PUT')[1].body as { active?: boolean }).active, false)
  })

  it('a system role is chosen from the list, and None takes the link away', async () => {
    const s = await openDialog()

    await s.choose(s.combo('Interviewer: system role'), 'Employee')
    assert.equal((s.writes('PUT')[0].body as { profile_id?: number | null }).profile_id, 17)
    assert.ok(textOf(s.combo('Interviewer: system role')).startsWith('Employee'))

    await s.choose(s.combo('Recruiter: system role'), 'None')
    assert.ok(s.writes('PUT')[1].path.endsWith('/talent/hiring-roles/12'), 'the Recruiter role, not the one that was changed before')
    assert.equal((s.writes('PUT')[1].body as { profile_id?: number | null }).profile_id, null)
  })

  it('shows the server\'s own sentence when it refuses a change', async () => {
    const s = await openDialog({ write: (call) => (call.method === 'PUT' ? { status: 0, message: 'That system role cannot be linked. Only the standard roles of this organisation can be.', __status: 422 } : undefined) })

    await s.choose(s.combo('Interviewer: system role'), 'Employee')
    assert.ok(textOf(s.k.one('[role="dialog"] [role="alert"]')).includes('That system role cannot be linked.'))
    assert.ok(textOf(s.combo('Interviewer: system role')).startsWith('None'), 'the list still shows what is saved')
    assert.equal(s.changed.length, 0)
  })
})

describe('adding a role', () => {
  it('adds a role with its two options and its system role, shows it in the list and clears the form', async () => {
    const s = await openDialog()

    const name = s.k.one('#hr-new-name') as HTMLInputElement
    assert.equal(name.getAttribute('maxlength'), '30', 'a name is at most 30 characters, and the box says so by stopping there')
    assert.equal(s.button('Add role')?.hasAttribute('disabled'), true, 'nothing to add yet')

    await typeInto(s.k, name, 'Panel chair')
    await s.k.click(s.switchOf('New role: can be assigned as recruiter') as HTMLElement)
    await s.choose(s.combo('hr-new-profile') ?? (s.k.one('#hr-new-profile [role="combobox"]') as HTMLElement | null), 'Recruiter')
    await s.k.click(s.button('Add role') as HTMLElement)
    await settle(s.k, 8)

    const posts = s.writes('POST')
    assert.equal(posts.length, 1)
    const body = posts[0].body as Record<string, unknown>
    assert.deepEqual([body.name, body.can_recruit, body.can_interview, body.profile_id], ['Panel chair', true, true, 22])
    assert.equal(s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li').length, 4)
    assert.equal((s.k.one('#hr-new-name') as HTMLInputElement).value, '', 'the form is empty again')
    assert.equal(s.changed.length, 1)
  })

  it('does not send an empty name, and keeps what was typed when the server refuses it', async () => {
    const s = await openDialog({ write: (call) => (call.method === 'POST' ? { status: 0, message: 'There is already a role called "Recruiter". Choose a different name.', __status: 422 } : undefined) })

    await typeInto(s.k, s.k.one('#hr-new-name') as Element, 'recruiter')
    await s.k.click(s.button('Add role') as HTMLElement)
    await settle(s.k, 8)

    assert.ok(textOf(s.k.one('[role="dialog"] [role="alert"]')).includes('There is already a role called "Recruiter". Choose a different name.'))
    assert.equal((s.k.one('#hr-new-name') as HTMLInputElement).value, 'recruiter')
    assert.equal(s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li').length, 3)
  })
})

describe('what the caller may do, and a server that is not ready', () => {
  it('a caller who may not change roles sees them, every switch is off limits and there is no form', async () => {
    const s = await openDialog({ list: () => answer({ permissions: NOTHING }) })

    assert.ok(s.switchOf('Recruiter: can be assigned as recruiter')?.disabled)
    assert.ok(s.switchOf('Recruiter: switched on')?.disabled)
    assert.equal(s.k.one('#hr-new-name'), null)
    assert.equal(s.button('Add role'), undefined)
  })

  it('before the server is updated it lists the three built-in roles, read-only, and says so', async () => {
    const s = await openDialog({ list: () => ({ status: 0, message: 'Not Found', __status: 404 }) })

    assert.ok(textOf(s.dialog()).includes('Roles cannot be changed until this server is updated.'))
    assert.deepEqual(s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li').map((row) => textOf(row.querySelector('span'))), ['HR Manager', 'Recruiter', 'Interviewer'])
    assert.ok(s.switchOf('Recruiter: can be assigned as recruiter')?.disabled)
    assert.equal(s.k.one('#hr-new-name'), null)
  })
})

describe('when the roles cannot be read', () => {
  it('a refusal says so in one sentence and offers nothing to press', async () => {
    const s = await openDialog({ list: () => ({ status: 0, message: 'You do not have permission to perform this action.', __status: 403 }) })

    assert.ok(textOf(s.dialog()).includes('You do not have access to this.'))
    assert.equal(s.button('Try again'), undefined)
  })

  it('any other failure says what happened and Try again reads them again', async () => {
    let failing = true
    const s = await openDialog({ list: () => (failing ? { status: 0, message: 'The roles are not answering.', __status: 500 } : answer()) })

    assert.ok(textOf(s.dialog()).includes('The roles are not answering.'))
    failing = false
    await s.k.click(s.button('Try again') as HTMLElement)
    await settle(s.k, 10)
    assert.equal(s.k.all('[role="dialog"] ul[aria-label="Hiring roles"] > li').length, 3)
  })
})
