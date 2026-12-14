/**
 * A small stand-in for the Laravel side of Role & Permissions, for the tests that run the real hook: it keeps the roles and what each holds, and answers
 * the way the real endpoints do where the screen depends on it - a save carries the revision it was built on and is refused (409) when the role has
 * changed since, a built-in role cannot be renamed or deleted, a role with people in it cannot be deleted, names are checked, a reader is told
 * `can_manage: false` and refused on a write. It is a fixture, not a copy of the back end: the real one has its own tests.
 *
 * Nothing here may import React or a component (it is loaded before the fake DOM).
 */
import type { MenuRightsSubmenuNode } from '../../services/navigation/menu-rights'
import { modulesFixture } from './fixtures'

const ALL = ['can_view', 'can_add', 'can_edit', 'can_delete', 'dashboard_right', 'is_mobile'] as const
type Flags = Record<(typeof ALL)[number], number>
const NONE: Flags = { can_view: 0, can_add: 0, can_edit: 0, can_delete: 0, dashboard_right: 0, is_mobile: 0 }
const FULL: Flags = { can_view: 1, can_add: 1, can_edit: 1, can_delete: 1, dashboard_right: 1, is_mobile: 1 }

/** Every menu row the fake organisation has, at every depth (30 > 31 > 32 > 33..36 is four levels deep). */
export const MENU_IDS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 20, 21, 30, 31, 32, 33, 34, 35, 36]

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

interface FakeRole {
  id: number
  name: string
  description: string | null
  protectedRole: boolean
  administrator: boolean
  members: number
  active: number
  revision: number
  rights: Record<number, Flags>
}

export const STALE_MESSAGE =
  'Someone else changed this role\'s permissions after you opened it. Reload to see their changes, then make yours again.'
export const ADMIN_MESSAGE = 'The Administrator role must keep View on Role & Permissions and the menus above it.'
export const NO_VIEW_MESSAGE = 'Your role does not have View on Role & Permissions. An administrator can grant it there.'

export function fakeServer() {
  const roles: FakeRole[] = [
    { id: 1, name: 'Administrator', description: 'Full access', protectedRole: true, administrator: true, members: 2, active: 2, revision: 1, rights: Object.fromEntries(MENU_IDS.map((id) => [id, { ...FULL }])) },
    { id: 2, name: 'Sales Lead', description: 'Runs the sales team', protectedRole: false, administrator: false, members: 4, active: 3, revision: 1, rights: Object.fromEntries([1, 2, 3, 4, 30, 31, 32, 33, 34].map((id) => [id, { ...NONE, can_view: 1 }])) },
    { id: 3, name: 'Intern', description: null, protectedRole: false, administrator: false, members: 0, active: 0, revision: 1, rights: {} },
    { id: 4, name: 'Observer', description: 'Read only', protectedRole: false, administrator: false, members: 2, active: 2, revision: 1, rights: {} },
  ]

  const log: Call[] = []
  const holds: Array<{ match: (call: Call) => boolean; promise: Promise<void>; release: () => void }> = []
  const everHeld: Array<() => void> = []

  const state = {
    canManage: true,
    canRead: true,
    /** When set, the roles list (and only that) is refused with this status and sentence. */
    failRoles: null as { status: number; message: string } | null,
    /** When set, a save of the Administrator role is refused with this sentence (422). */
    refuseAdminSave: null as string | null,
    /** When set, a save reports this many rows as normalised, whatever it did. */
    reportNormalized: null as number | null,
  }

  const find = (id: number) => roles.find((role) => role.id === id)
  const revisionOf = (role: FakeRole) => `rev-${role.revision}`
  const grantedScreens = (role: FakeRole) => Object.values(role.rights).filter((flags) => flags.can_view === 1).length

  const reply = (status: number, body: Record<string, unknown>) => ({ status, body })
  const refuse = (status: number, message: string, extra: Record<string, unknown> = {}) => reply(status, { status_code: 0, message, ...extra })

  const profile = (role: FakeRole) => ({
    id: role.id,
    name: role.name,
    description: role.description,
    sort_order: role.id,
    user_count: role.active,
    member_count: role.members,
    granted_screens: grantedScreens(role),
    protected: role.protectedRole,
    is_administrator: role.administrator,
  })

  // The real endpoint sends `submenus` on every row at every depth, empty on a leaf, so that is what this sends.
  const tree = (role: FakeRole) => {
    const stamp = (row: MenuRightsSubmenuNode): MenuRightsSubmenuNode => ({
      ...row,
      ...(role.rights[row.id] ?? NONE),
      submenus: (row.submenus ?? []).map(stamp),
    })
    return modulesFixture().map((module) => ({ ...module, ...(role.rights[module.id] ?? NONE), menus: module.menus.map(stamp) }))
  }

  const clean = (name: unknown) => String(name ?? '').replace(/\s+/g, ' ').trim()

  function handle(call: Call) {
    const writes = call.method !== 'GET'
    if (!state.canRead) return refuse(403, NO_VIEW_MESSAGE)
    if (writes && !state.canManage) return refuse(403, 'Only an administrator can do that.')

    const name = call.path.replace(/.*\/user\//, '')
    const idInPath = Number(name.split('/')[1])

    if (call.method === 'GET' && name === 'ajax_user_profiles_g2g') {
      if (state.failRoles) return refuse(state.failRoles.status, state.failRoles.message)
      return reply(200, { status_code: 1, message: 'Success', data: roles.map(profile), can_manage: state.canManage })
    }

    if (call.method === 'GET' && name === 'ajax_groupwiserights_g2g') {
      const role = find(Number(call.query.get('profile_id')))
      if (!role) return refuse(404, 'Profile not found')
      return reply(200, {
        status_code: 1,
        message: 'Success',
        data: tree(role),
        revision: revisionOf(role),
        can_manage: state.canManage,
        profile: { id: role.id, name: role.name, protected: role.protectedRole, is_administrator: role.administrator },
      })
    }

    if (call.method === 'POST' && name === 'save_groupwiserights_g2g') {
      const role = find(Number(call.body?.profile_id))
      if (!role) return refuse(404, 'Profile not found')
      if (role.administrator && state.refuseAdminSave) return refuse(422, state.refuseAdminSave, { code: 'administrator_access' })
      if (call.body?.revision && call.body.revision !== revisionOf(role)) {
        return refuse(409, STALE_MESSAGE, { code: 'stale_revision', revision: revisionOf(role) })
      }

      let normalized = 0
      const next: Record<number, Flags> = {}
      for (const row of (call.body?.rights ?? []) as Array<Record<string, number>>) {
        const flags: Flags = { ...NONE }
        for (const key of ALL) flags[key] = row[key] ? 1 : 0
        if (!flags.can_view && ALL.some((key) => flags[key])) {
          flags.can_view = 1
          normalized += 1
        }
        if (ALL.some((key) => flags[key])) next[row.menu_id] = flags
      }
      role.rights = next
      role.revision += 1
      return reply(200, {
        status_code: 1,
        message: 'Groupwise rights saved successfully',
        data: { saved: Object.keys(next).length, normalized: state.reportNormalized ?? normalized, kept_unlisted: 0, revision: revisionOf(role) },
      })
    }

    if (call.method === 'POST' && name === 'save_user_profile_g2g') {
      const wanted = clean(call.body?.name)
      if (!wanted) return refuse(400, 'The name field is required.')
      if (['admin', 'administrator', 'hr'].includes(wanted.toLowerCase())) {
        return refuse(422, `"${wanted}" is a reserved role name: a role with that name would carry administrator or HR rights.`, { code: 'reserved_name' })
      }
      if (roles.some((role) => role.name.toLowerCase() === wanted.toLowerCase())) {
        return refuse(422, 'A role with that name already exists.', { code: 'duplicate_name' })
      }
      const created: FakeRole = {
        id: Math.max(...roles.map((role) => role.id)) + 1,
        name: wanted,
        description: clean(call.body?.description) || null,
        protectedRole: false,
        administrator: false,
        members: 0,
        active: 0,
        revision: 1,
        rights: {},
      }
      roles.push(created)
      return reply(200, { status_code: 1, message: 'Role created successfully', data: profile(created) })
    }

    if (call.method === 'PUT' && name.startsWith('update_user_profile_g2g/')) {
      const role = find(idInPath)
      if (!role) return refuse(404, 'Profile not found')
      if (call.body && 'name' in call.body) {
        const wanted = clean(call.body.name)
        if (wanted !== role.name && wanted.toLowerCase() !== role.name.toLowerCase()) {
          if (role.protectedRole) return refuse(409, 'This is a built-in role, so its name cannot be changed. You can still change its description.', { code: 'protected_role' })
          if (roles.some((other) => other.id !== role.id && other.name.toLowerCase() === wanted.toLowerCase())) {
            return refuse(422, 'A role with that name already exists.', { code: 'duplicate_name' })
          }
        }
        role.name = wanted
      }
      if (call.body && 'description' in call.body) role.description = clean(call.body.description) || null
      return reply(200, { status_code: 1, message: 'Role updated successfully', data: { id: role.id, name: role.name, description: role.description, protected: role.protectedRole } })
    }

    if (call.method === 'DELETE' && name.startsWith('delete_user_profile_g2g/')) {
      const role = find(idInPath)
      if (!role) return refuse(404, 'Profile not found')
      if (role.protectedRole) return refuse(409, 'This is a built-in role and cannot be deleted.', { code: 'protected_role' })
      if (role.members > 0) {
        return refuse(409, `${role.members} ${role.members === 1 ? 'person still holds' : 'people still hold'} this role. Move them to another role first.`, { code: 'role_in_use', member_count: role.members })
      }
      roles.splice(roles.indexOf(role), 1)
      return reply(200, { status_code: 1, message: 'Role deleted successfully' })
    }

    return refuse(404, `No such route: ${call.method} ${name}`)
  }

  return {
    state,
    roles,
    log,
    handle,
    /** Calls made so far, by method and the end of the path. */
    calls: (method: string, endsWith: string) => log.filter((call) => call.method === method && call.path.includes(endsWith)),
    revisionOf: (id: number) => revisionOf(find(id)!),
    /** Somebody else saves this role: its revision moves on, and it now grants View on Approve leave. */
    someoneElseSaves(id: number) {
      const role = find(id)!
      role.rights = { ...role.rights, 7: { ...NONE, can_view: 1 }, 5: { ...NONE, can_view: 1 }, 1: { ...NONE, can_view: 1 } }
      role.revision += 1
    },
    /** Somebody is given the role, so it can no longer be deleted. */
    giveTheRoleToSomeone(id: number) {
      const role = find(id)!
      role.members += 1
      role.active += 1
    },
    /** Holds the answer to the next request that `match` accepts until the returned function is called. */
    hold(match: (call: Call) => boolean) {
      let release = () => {}
      const promise = new Promise<void>((resolve) => {
        release = resolve
      })
      holds.push({ match, promise, release })
      everHeld.push(release)
      return release
    },
    /** Lets every held request go, so a test that failed before it could does not leave a request hanging. */
    releaseAll() {
      for (const release of everHeld.splice(0)) release()
    },
    takeHold(call: Call) {
      const index = holds.findIndex((hold) => hold.match(call))
      return index === -1 ? null : holds.splice(index, 1)[0].promise
    },
  }
}

export type FakeServer = ReturnType<typeof fakeServer>
