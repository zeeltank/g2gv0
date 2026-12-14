/**
 * Shared fixtures for the Role & Permissions tests. Nothing here may import React or a component: the DOM tests load the fake browser first and their
 * components after it, and this module is imported before either.
 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import type { kit } from '../scaffolds/dom-test-kit'
import type { RolePermissionsResult } from '../../hooks/use-role-permissions'
import type { MenuRightsModuleNode, MenuRightsSubmenuNode, RoleProfile } from '../../services/navigation/menu-rights'
import { toPermissionTree } from '../role-permissions'

const NO_RIGHTS = { can_view: 0, can_add: 0, can_edit: 0, can_delete: 0, dashboard_right: 0, is_mobile: 0 }

type Flags = Partial<typeof NO_RIGHTS>

const row = (id: number, label: string, flags: Flags = {}) => ({
  id,
  label,
  icon: null,
  access_link: null,
  page_type: null,
  sort_order: id,
  ...NO_RIGHTS,
  ...flags,
})

/**
 * What ajax_groupwiserights_g2g returns, for one role:
 *
 *   People (View)
 *     Attendance (View)            Daily register (View), Monthly report (View)
 *     Leave                        Apply for leave, Approve leave
 *   Sales
 *     Leads                        Lead inbox
 *   Attendance Analytics           (a module whose own label says "attend")
 *     Heatmap
 *   Signals                        (FOUR levels, the shape of the CRM branch: module > menu > menu > screens)
 *     Market intelligence
 *       Signal engine              Signal inbox, Ingestion engine, Product portfolio, Sales kit
 *
 * People holds 3 of its 6 screens, and the Attendance branch is fully granted while the module as a whole is not. The Signals branch is written the way
 * the server sends it (`submenus` on every row, empty on a leaf); the older rows leave `submenus` out of a leaf, which is also accepted.
 */
export function modulesFixture(): MenuRightsModuleNode[] {
  return [
    {
      ...row(1, 'People', { can_view: 1 }),
      menus: [
        {
          ...row(2, 'Attendance', { can_view: 1 }),
          submenus: [row(3, 'Daily register', { can_view: 1 }), row(4, 'Monthly report', { can_view: 1 })],
        },
        { ...row(5, 'Leave'), submenus: [row(6, 'Apply for leave'), row(7, 'Approve leave')] },
      ],
    },
    { ...row(10, 'Sales'), menus: [{ ...row(11, 'Leads'), submenus: [row(12, 'Lead inbox')] }] },
    { ...row(20, 'Attendance Analytics'), menus: [{ ...row(21, 'Heatmap'), submenus: [] }] },
    {
      ...row(30, 'Signals'),
      menus: [
        {
          ...row(31, 'Market intelligence'),
          submenus: [
            {
              ...row(32, 'Signal engine'),
              submenus: [
                { ...row(33, 'Signal inbox'), submenus: [] },
                { ...row(34, 'Ingestion engine'), submenus: [] },
                { ...row(35, 'Product portfolio'), submenus: [] },
                { ...row(36, 'Sales kit'), submenus: [] },
              ],
            },
          ],
        },
      ],
    },
  ]
}

export const treeFixture = () => toPermissionTree(modulesFixture())

/** The same menus with nothing granted anywhere, at any depth. */
export function emptyModulesFixture(): MenuRightsModuleNode[] {
  const clear = <Row extends MenuRightsSubmenuNode>(row: Row): Row => ({
    ...row,
    ...NO_RIGHTS,
    ...(row.submenus ? { submenus: row.submenus.map(clear) } : {}),
  })
  return modulesFixture().map((module) => ({ ...clear(module), menus: module.menus.map(clear) }))
}

export function roleFixture(overrides: Partial<RoleProfile> = {}): RoleProfile {
  return {
    id: 2,
    name: 'Sales Lead',
    description: 'Runs the sales team',
    sort_order: 2,
    user_count: 3,
    member_count: 4,
    granted_screens: 5,
    protected: false,
    is_administrator: false,
    ...overrides,
  }
}

export const rolesFixture = (): RoleProfile[] => [
  roleFixture({ id: 1, name: 'Administrator', description: 'Full access', sort_order: 1, user_count: 2, member_count: 2, granted_screens: 40, protected: true, is_administrator: true }),
  roleFixture({ id: 2 }),
  roleFixture({ id: 3, name: 'Intern', description: null, sort_order: 3, user_count: 0, member_count: 0, granted_screens: 0 }),
  roleFixture({ id: 4, name: 'Observer', description: 'Read only', sort_order: 4, user_count: 2, member_count: 2, granted_screens: 0 }),
]

type Kit = Awaited<ReturnType<typeof kit>>
type Spy = ReturnType<typeof mock.fn>

/** The callbacks of a screen state, as spies a test can read. */
export interface Spies {
  setActiveRoleId: Spy
  toggleAction: Spy
  toggleNodeAll: Spy
  toggleModuleColumn: Spy
  save: Spy
  discardChanges: Spy
  reloadRole: Spy
  retryRoles: Spy
  dismissSaveNotice: Spy
  createRole: Spy
  updateRole: Spy
  deleteRole: Spy
}

/**
 * What useRolePermissions returns, for the screen to be drawn from: the role with id 2 of rolesFixture() selected (or the one `activeRoleId` names), its
 * tree loaded, an administrator looking at it, nothing edited. Every callback is a spy (available as `spies`); pass `overrides` to change any field or replace a callback.
 */
export function stateFixture(overrides: Partial<RolePermissionsResult> = {}) {
  const roles = overrides.roles ?? rolesFixture()
  const activeRoleId = overrides.activeRoleId ?? '2'
  const spies: Spies = {
    setActiveRoleId: mock.fn(),
    toggleAction: mock.fn(),
    toggleNodeAll: mock.fn(),
    toggleModuleColumn: mock.fn(),
    save: mock.fn(),
    discardChanges: mock.fn(),
    reloadRole: mock.fn(async () => undefined),
    retryRoles: mock.fn(),
    dismissSaveNotice: mock.fn(),
    createRole: mock.fn(async () => ({ ok: true as const, data: roleFixture({ id: 9, name: 'Created' }) })),
    updateRole: mock.fn(async () => ({ ok: true as const, data: undefined })),
    deleteRole: mock.fn(async () => ({ ok: true as const, data: undefined })),
  }
  const state: RolePermissionsResult = {
    roles,
    rolesLoading: false,
    rolesFailure: null,
    activeRoleId,
    activeRole: roles.find((role) => String(role.id) === activeRoleId),
    canManage: true,
    permissions: treeFixture(),
    permissionsLoading: false,
    error: null,
    staleMessage: null,
    hasChanges: false,
    saving: false,
    saveNotice: null,
    animateKey: 0,
    ...(spies as unknown as Partial<RolePermissionsResult>),
    ...overrides,
  } as RolePermissionsResult
  return { state, spies }
}

/**
 * Asserts that a lookup found nothing. Use this, not assert.equal(element, null): when that fails Node prints the jsdom element it was given, which is a
 * graph so large the whole test process runs out of memory and reports nothing at all.
 */
export function absent(found: unknown, message?: string) {
  assert.ok(found === null || found === undefined, message)
}

/** Types into a controlled input the way a person does: through the native setter, then an input event, so React sees the change. */
export async function typeInto(k: Kit, input: Element, text: string) {
  await k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, text)
    input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

/** Lets pending promises and timers run until `ready()` is true (a lazy import, a request answered), failing with `what` if it never is. */
export async function waitFor(k: Kit, ready: () => boolean, what: string, attempts = 60) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (ready()) return
    await k.tick(10)
  }
  throw new Error(`Timed out waiting for ${what}`)
}
