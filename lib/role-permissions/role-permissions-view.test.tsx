/**
 * The Role & Permissions screen, drawn from a fixture of what the hook returns (RolePermissionsView takes that object as its props): what a reader is
 * not offered, the question asked before edits are thrown away, the banner for a stale save, the warning for a role nobody can reach through, what the
 * role actions allow, and the server's own sentence appearing where the person is looking.
 *
 * Elements are compared with assert.ok(a === b), never assert.equal(a, b): a failing equal on two jsdom nodes tries to print both object graphs and
 * runs the whole test process out of memory instead of reporting the failure.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { applyAction, toPermissionTree } from '../role-permissions'
import { absent, emptyModulesFixture, rolesFixture, stateFixture, treeFixture, typeInto, waitFor } from './fixtures'

afterEach(disposeAll)

async function mount(overrides: Parameters<typeof stateFixture>[0] = {}) {
  const k = await kit()
  // The matrix is loaded lazily by the screen. Loading it first means the screen does not have to wait for the loader to find it.
  await import('../../components/domain/organization/role-permissions-matrix')
  const { RolePermissionsView } = await import('../../components/domain/organization/role-permissions-view')
  const { state, spies } = stateFixture(overrides)
  const view = (next: Record<string, unknown> = {}) => k.h(RolePermissionsView, { ...state, ...next })
  await k.render(view())

  const expectsMatrix = state.permissions.length > 0 && !state.permissionsLoading && !(state.error && state.permissions.length === 0)
  if (expectsMatrix) await waitFor(k, () => k.one('input[aria-label="Search screens"]') !== null, 'the matrix')

  const rolesList = () => k.all('button[type="button"]').filter((button) => button.firstElementChild?.tagName === 'DIV' && button.firstElementChild.firstElementChild?.tagName === 'SPAN')
  const roleRow = (name: string) => rolesList().find((button) => button.firstElementChild?.firstElementChild?.textContent === name)!
  const dialog = () => k.one('[role="dialog"]')
  const alertDialog = () => k.one('[role="alertdialog"]')
  const buttonIn = (root: Element | null, text: string) =>
    Array.from(root?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === text) as HTMLButtonElement | undefined
  const fieldIn = (root: Element | null, label: string) => {
    const element = Array.from(root?.querySelectorAll('label') ?? []).find((candidate) => candidate.textContent?.trim() === label)
    return (element ? root!.ownerDocument.getElementById((element as HTMLLabelElement).htmlFor) : null) as HTMLInputElement | null
  }
  const named = (text: string) => k.all('button').find((button) => button.textContent?.trim() === text) as HTMLButtonElement | undefined
  const notices = () => k.all('[role="status"], [role="alert"]').map((element) => element.textContent?.trim() ?? '')
  return { k, state, spies, view, roleRow, rolesList, dialog, alertDialog, buttonIn, fieldIn, named, notices }
}

const roles = rolesFixture()
const asRole = (id: number) => ({ activeRoleId: String(id) })

describe('a reader (can_manage is false)', () => {
  it('is told so in one calm line, and is offered no way to change anything', async () => {
    const { k, named } = await mount({ canManage: false })
    assert.match(k.bodyText(), /You can view roles and their permissions\. Only an administrator can change them\./)
    for (const label of ['Save Changes', 'Saved', 'Saving...', 'Add', 'Edit role', 'Delete role']) {
      absent(named(label), `no "${label}" button`)
    }
  })

  it('can still read the roles and the rights, open a module, search, and look at another role', async () => {
    const { k, spies, roleRow, named } = await mount({ canManage: false })
    assert.match(k.bodyText(), /Sales Lead Permissions/)
    await k.click(k.all('button').find((button) => button.querySelector('h3')?.textContent === 'People')!)
    assert.ok(k.one('input[aria-label="View on Attendance"]'))

    await k.click(roleRow('Intern'))
    assert.deepEqual(spies.setActiveRoleId.mock.calls.map((call) => call.arguments), [['3']])
    absent(named('Add'))
  })

  it('has every checkbox and quick-select button in the matrix disabled', async () => {
    const { k } = await mount({ canManage: false })
    await k.click(k.all('button').find((button) => button.querySelector('h3')?.textContent === 'People')!)
    const boxes = k.all('input[type="checkbox"]') as HTMLInputElement[]
    assert.ok(boxes.length > 0 && boxes.every((box) => box.disabled))
    const quick = k.all('button').filter((button) => /^(Select|Deselect) All$/.test(button.textContent ?? '')) as HTMLButtonElement[]
    assert.ok(quick.length > 0 && quick.every((button) => button.disabled))
  })

  it('a manager is told none of this and is offered all of it', async () => {
    const { k, named } = await mount()
    assert.doesNotMatch(k.bodyText(), /Only an administrator can change them/)
    for (const label of ['Add', 'Edit role', 'Delete role', 'Saved']) assert.ok(named(label), `"${label}" is there`)
  })

  it('shows the server\'s sentence when it refused to let the person in at all, and offers nothing else', async () => {
    const message = 'Your role does not have View on Role & Permissions. An administrator can grant it there.'
    const { k, named } = await mount({ roles: [], activeRoleId: '', activeRole: undefined, permissions: [], canManage: false, error: message })
    assert.match(k.bodyText(), /Your role does not have View on Role & Permissions\./)
    assert.doesNotMatch(k.bodyText(), /Select a role from the sidebar/, 'there is no list to select from')
    absent(named('Add'))
    absent(k.one('input[aria-label="Search screens"]'), 'no matrix')
  })
})

describe('unsaved edits', () => {
  it('ask before another role is opened, and open it only when told to discard', async () => {
    const { k, spies, roleRow, alertDialog, buttonIn } = await mount({ hasChanges: true })
    await k.click(roleRow('Intern'))

    assert.ok(alertDialog(), 'a question is asked')
    assert.match(alertDialog()!.textContent ?? '', /Discard your unsaved changes\?/)
    assert.match(alertDialog()!.textContent ?? '', /Your edits to Sales Lead have not been saved\./)
    assert.equal(spies.setActiveRoleId.mock.callCount(), 0, 'and nothing has happened yet')
    assert.equal(spies.discardChanges.mock.callCount(), 0)

    await k.click(buttonIn(alertDialog(), 'Discard')!)
    assert.deepEqual(spies.setActiveRoleId.mock.calls.map((call) => call.arguments), [['3']])
    assert.equal(spies.discardChanges.mock.callCount(), 1)
    absent(alertDialog(), 'the question is gone')
  })

  it('stay on screen when the person says to keep editing', async () => {
    const { k, spies, roleRow, alertDialog, buttonIn } = await mount({ hasChanges: true })
    await k.click(roleRow('Intern'))
    await k.click(buttonIn(alertDialog(), 'Keep editing')!)

    absent(alertDialog())
    assert.equal(spies.setActiveRoleId.mock.callCount(), 0)
    assert.equal(spies.discardChanges.mock.callCount(), 0)
    assert.match(k.bodyText(), /Sales Lead Permissions/)
  })

  it('are never thrown away by dismissing the question: Escape means keep editing', async () => {
    const { k, spies, roleRow, alertDialog } = await mount({ hasChanges: true })
    await k.click(roleRow('Intern'))
    assert.ok(alertDialog())

    await k.press('Escape')
    absent(alertDialog(), 'the question closed')
    assert.equal(spies.discardChanges.mock.callCount(), 0)
    assert.equal(spies.setActiveRoleId.mock.callCount(), 0)
  })

  it('are not asked about when there are none: another role opens at once', async () => {
    const { k, spies, roleRow, alertDialog } = await mount({ hasChanges: false })
    await k.click(roleRow('Intern'))
    absent(alertDialog())
    assert.deepEqual(spies.setActiveRoleId.mock.calls.map((call) => call.arguments), [['3']])
  })

  it('are not asked about when the role that is already open is clicked again', async () => {
    const { k, spies, roleRow, alertDialog } = await mount({ hasChanges: true })
    await k.click(roleRow('Sales Lead'))
    absent(alertDialog())
    assert.equal(spies.setActiveRoleId.mock.callCount(), 0)
  })

  it('ask before a new role is started, and open the form only after a discard', async () => {
    const { k, spies, named, alertDialog, dialog, buttonIn } = await mount({ hasChanges: true })
    await k.click(named('Add')!)
    assert.ok(alertDialog())
    absent(dialog(), 'no form yet')

    await k.click(buttonIn(alertDialog(), 'Keep editing')!)
    absent(dialog())
    assert.equal(spies.discardChanges.mock.callCount(), 0)

    await k.click(named('Add')!)
    await k.click(buttonIn(alertDialog(), 'Discard')!)
    assert.equal(spies.discardChanges.mock.callCount(), 1)
    assert.match(dialog()?.textContent ?? '', /Add New Role/)
  })

  it('ask before a role is deleted, and ask the delete question after a discard', async () => {
    const { k, spies, named, alertDialog, buttonIn } = await mount({ hasChanges: true, ...asRole(3) })
    await k.click(named('Delete role')!)
    assert.match(alertDialog()?.textContent ?? '', /Discard your unsaved changes\?/)

    await k.click(buttonIn(alertDialog(), 'Discard')!)
    assert.equal(spies.discardChanges.mock.callCount(), 1)
    assert.match(alertDialog()?.textContent ?? '', /Delete role “Intern”\?/, 'now the delete question')
  })

  it('do not stop a role being renamed, which discards nothing', async () => {
    const { k, named, alertDialog, dialog } = await mount({ hasChanges: true })
    await k.click(named('Edit role')!)
    absent(alertDialog())
    assert.match(dialog()?.textContent ?? '', /Edit Role/)
  })

  it('enable Save, which saves; with none it reads "Saved" and is disabled; while saving it is disabled and says so', async () => {
    const dirty = await mount({ hasChanges: true })
    assert.equal(dirty.named('Save Changes')?.disabled, false)
    await dirty.k.click(dirty.named('Save Changes')!)
    assert.equal(dirty.spies.save.mock.callCount(), 1)
    await disposeAll()

    const clean = await mount({ hasChanges: false })
    assert.equal(clean.named('Saved')?.disabled, true)
    await disposeAll()

    const saving = await mount({ hasChanges: true, saving: true })
    assert.equal(saving.named('Saving...')?.disabled, true)
  })
})

describe('leaving the page', () => {
  const leave = () => {
    const event = new w.Event('beforeunload', { cancelable: true })
    w.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('is warned about while there are unsaved edits', async () => {
    await mount({ hasChanges: true })
    assert.equal(leave(), true)
  })

  it('is not warned about when there are none', async () => {
    await mount({ hasChanges: false })
    assert.equal(leave(), false)
  })

  it('stops being warned about as soon as the edits are saved or thrown away, and starts again with new ones', async () => {
    const { k, view } = await mount({ hasChanges: true })
    assert.equal(leave(), true)

    await k.render(view({ hasChanges: false }))
    assert.equal(leave(), false, 'the listener was removed, not just ignored')

    await k.render(view({ hasChanges: true }))
    assert.equal(leave(), true)
  })

  it('is not warned about once the screen has gone', async () => {
    const { k } = await mount({ hasChanges: true })
    assert.equal(leave(), true)
    await k.unmount()
    assert.equal(leave(), false)
  })
})

describe('a stale save', () => {
  const message = 'Someone else changed this role\'s permissions after you opened it. Reload to see their changes, then make yours again.'

  it('puts the server\'s sentence above the matrix with a button to reload the role', async () => {
    const { k, spies, named } = await mount({ hasChanges: true, staleMessage: message })
    assert.ok(k.bodyText().includes(message))

    const banner = k.all('[role="alert"]').find((element) => element.textContent?.includes(message))!
    assert.ok(banner, 'announced as an alert')
    const search = k.one('input[aria-label="Search screens"]')!
    assert.ok((banner.compareDocumentPosition(search) & w.Node.DOCUMENT_POSITION_FOLLOWING) !== 0, 'above the matrix')

    await k.click(named('Reload this role')!)
    assert.equal(spies.reloadRole.mock.callCount(), 1)
  })

  it('is not there when the save was not refused', async () => {
    const { k, named } = await mount({ hasChanges: true })
    absent(named('Reload this role'))
    assert.doesNotMatch(k.bodyText(), /Someone else changed/)
  })

  it('leaves the edits on screen', async () => {
    const edited = applyAction(treeFixture(), '6', 'view', true)
    const { k } = await mount({ hasChanges: true, staleMessage: message, permissions: edited })
    await k.click(k.all('button').find((button) => button.querySelector('h3')?.textContent === 'People')!)
    assert.equal((k.one('input[aria-label="View on Apply for leave"]') as HTMLInputElement).checked, true)
  })
})

describe('a refused save that is not stale (the Administrator role must keep the screen)', () => {
  it('shows the server\'s sentence in the error area and keeps the edits and the Save button', async () => {
    const message = 'The Administrator role must keep View on Role & Permissions and the menus above it.'
    const edited = applyAction(treeFixture(), '6', 'view', true)
    const { k, named } = await mount({ hasChanges: true, error: message, permissions: edited })

    assert.ok(k.all('[role="alert"]').some((element) => element.textContent?.includes(message)))
    absent(named('Reload this role'), 'this is not a stale save')
    assert.equal(named('Save Changes')?.disabled, false, 'the edits are still unsaved')
    assert.ok(k.one('input[aria-label="Search screens"]'), 'and the matrix is still there')
  })
})

describe('a role that nobody can reach through', () => {
  const warning = (people: string) => new RegExp(`No screens are granted to this role, and ${people} it: they will see an empty menu\\.`)
  const nothing = () => toPermissionTree(emptyModulesFixture())

  it('is warned about when the rights on screen grant nothing and people hold the role', async () => {
    const { k } = await mount({ ...asRole(4), permissions: nothing() })
    assert.match(k.bodyText(), warning('2 people hold'))
  })

  it('says "1 person holds" for one person', async () => {
    const one = rolesFixture().map((role) => (role.id === 4 ? { ...role, user_count: 1 } : role))
    const { k } = await mount({ roles: one, ...asRole(4), permissions: nothing() })
    assert.match(k.bodyText(), warning('1 person holds'))
  })

  it('is not warned about when nobody holds it', async () => {
    const { k } = await mount({ ...asRole(3), permissions: nothing() })
    assert.doesNotMatch(k.bodyText(), /No screens are granted/)
  })

  it('is warned about as soon as the edits on screen grant nothing, whatever the list said', async () => {
    const { k } = await mount({ ...asRole(2), permissions: nothing() })
    assert.match(k.bodyText(), warning('3 people hold'), 'Sales Lead has 5 granted screens in the list; the draft has none')
  })

  it('is not warned about when the edits on screen grant something, whatever the list said', async () => {
    const { k } = await mount({ ...asRole(4), permissions: treeFixture() })
    assert.doesNotMatch(k.bodyText(), /No screens are granted/, 'Observer has 0 in the list; the draft has some')
  })

  it('goes by the list while the rights are still loading', async () => {
    const { k } = await mount({ ...asRole(4), permissions: [], permissionsLoading: true })
    assert.match(k.bodyText(), warning('2 people hold'))

    await disposeAll()
    const { k: other } = await mount({ ...asRole(2), permissions: [], permissionsLoading: true })
    assert.doesNotMatch(other.bodyText(), /No screens are granted/)
  })

  it('is shown to a reader too, but only when the same data says so', async () => {
    const zero = await mount({ canManage: false, ...asRole(4), permissions: nothing() })
    assert.match(zero.k.bodyText(), warning('2 people hold'))
    assert.match(zero.k.bodyText(), /Only an administrator can change them/)
    await disposeAll()

    const some = await mount({ canManage: false, ...asRole(2) })
    assert.doesNotMatch(some.k.bodyText(), /No screens are granted/)
  })
})

describe('the role header', () => {
  it('names the role, says how many people hold it and how much of the menu it opens', async () => {
    const { k } = await mount()
    assert.match(k.bodyText(), /Sales Lead Permissions/)
    assert.ok(k.all('span').some((span) => span.textContent === '3 people'))
    assert.ok(k.all('span').some((span) => span.textContent === '4 of 19 screens granted'))
  })

  it('follows the edits on screen', async () => {
    const { k } = await mount({ permissions: applyAction(treeFixture(), '12', 'view', true) })
    assert.ok(k.all('span').some((span) => span.textContent === '7 of 19 screens granted'))
  })

  it('says "1 person" for one person', async () => {
    const one = rolesFixture().map((role) => (role.id === 2 ? { ...role, user_count: 1 } : role))
    const { k } = await mount({ roles: one })
    assert.ok(k.all('span').some((span) => span.textContent === '1 person'))
  })

  it('marks a built-in role, and only a built-in role', async () => {
    const admin = await mount(asRole(1))
    assert.match(admin.k.bodyText(), /Built-in role/)
    await disposeAll()

    const plain = await mount(asRole(2))
    assert.doesNotMatch(plain.k.bodyText(), /Built-in role/)
  })
})

describe('the list of roles', () => {
  it('shows each role with its people and how much of the menu it opens, and says "No screens" for one that opens none', async () => {
    const { k, roleRow } = await mount()
    assert.match(roleRow('Administrator').textContent ?? '', /2.*Full access.*40 screens/)
    assert.match(roleRow('Sales Lead').textContent ?? '', /3.*Runs the sales team.*5 screens/)
    assert.match(roleRow('Intern').textContent ?? '', /0.*No description.*No screens/)
    assert.match(roleRow('Observer').textContent ?? '', /No screens/)
    assert.equal((k.bodyText().match(/No screens(?! are)/g) ?? []).length, 2, 'only the two that open nothing')
  })

  it('says "1 screen" for one', async () => {
    const one = rolesFixture().map((role) => (role.id === 2 ? { ...role, granted_screens: 1 } : role))
    const { roleRow } = await mount({ roles: one })
    assert.match(roleRow('Sales Lead').textContent ?? '', /1 screen$/)
  })

  it('marks the open role, and filters by name', async () => {
    const { k, roleRow, rolesList } = await mount()
    assert.equal(roleRow('Sales Lead').getAttribute('aria-current'), 'true')
    assert.equal(roleRow('Intern').getAttribute('aria-current'), null)

    await typeInto(k, k.one('input[aria-label="Search roles"]')!, 'int')
    assert.deepEqual(rolesList().map((button) => button.firstElementChild?.firstElementChild?.textContent), ['Intern'])

    await typeInto(k, k.one('input[aria-label="Search roles"]')!, 'zzz')
    assert.match(k.bodyText(), /No roles found\./)
  })
})

describe('Edit role', () => {
  it('opens with the role\'s own name and description', async () => {
    const { named, k, dialog, fieldIn } = await mount()
    await k.click(named('Edit role')!)
    assert.equal(fieldIn(dialog(), 'Role Name')?.value, 'Sales Lead')
    assert.equal(fieldIn(dialog(), 'Description')?.value, 'Runs the sales team')
    assert.equal(fieldIn(dialog(), 'Role Name')?.disabled, false)
  })

  it('locks the name of a built-in role, with the reason, and still lets the description change', async () => {
    const { named, k, dialog, fieldIn, spies, buttonIn } = await mount(asRole(1))
    await k.click(named('Edit role')!)

    const name = fieldIn(dialog(), 'Role Name')!
    assert.equal(name.disabled, true)
    assert.match(dialog()?.textContent ?? '', /Built-in roles keep their name\. You can still change the description\./)
    assert.ok(name.getAttribute('aria-describedby'), 'the reason is attached to the field')

    await typeInto(k, fieldIn(dialog(), 'Description')!, 'Everything, for the owners')
    await k.click(buttonIn(dialog(), 'Save Role')!)
    assert.deepEqual(spies.updateRole.mock.calls.map((call) => call.arguments), [[1, { description: 'Everything, for the owners' }]], 'no name is sent')
    absent(dialog(), 'closed')
  })

  it('sends only what changed, the name tidied the way the server stores it', async () => {
    const { named, k, dialog, fieldIn, spies, buttonIn } = await mount()
    await k.click(named('Edit role')!)
    await typeInto(k, fieldIn(dialog(), 'Role Name')!, '  Sales   Director ')
    await k.click(buttonIn(dialog(), 'Save Role')!)
    assert.deepEqual(spies.updateRole.mock.calls.map((call) => call.arguments), [[2, { name: 'Sales Director' }]])
  })

  it('closes without a request when nothing was changed', async () => {
    const { named, k, dialog, spies, buttonIn } = await mount()
    await k.click(named('Edit role')!)
    await k.click(buttonIn(dialog(), 'Save Role')!)
    assert.equal(spies.updateRole.mock.callCount(), 0)
    absent(dialog())
  })

  it('keeps the dialog open and shows the server\'s sentence beside the name when it refuses', async () => {
    const refusal = 'A role with that name already exists.'
    const updateRole = mock.fn(async () => ({ ok: false as const, message: refusal }))
    const { named, k, dialog, fieldIn, buttonIn } = await mount({ updateRole })
    await k.click(named('Edit role')!)
    await typeInto(k, fieldIn(dialog(), 'Role Name')!, 'Intern')
    await k.click(buttonIn(dialog(), 'Save Role')!)

    assert.ok(dialog(), 'still open')
    assert.ok(dialog()!.textContent?.includes(refusal))
    assert.equal(fieldIn(dialog(), 'Role Name')?.getAttribute('aria-invalid'), 'true')
    assert.equal(fieldIn(dialog(), 'Role Name')?.value, 'Intern', 'what was typed is still there')
  })
})

describe('Delete role', () => {
  it('is disabled for a built-in role, and says why', async () => {
    const { named } = await mount(asRole(1))
    const button = named('Delete role')!
    assert.equal(button.disabled, true)
    assert.equal(button.title, 'This is a built-in role and cannot be deleted.')
    // A disabled button ignores the pointer by default, and a browser shows no tooltip for an element the pointer cannot reach: the reason would never be read.
    assert.ok(!/(^|\s)disabled:pointer-events-none(\s|$)/.test(button.className), button.className)
    assert.match(button.className, /disabled:pointer-events-auto/)
  })

  it('is disabled while people still hold the role, and says how many', async () => {
    const { named } = await mount(asRole(2))
    const button = named('Delete role')!
    assert.equal(button.disabled, true)
    assert.equal(button.title, '4 people still hold this role. Move them to another role first.')
  })

  it('counts inactive people too, because they still hold it', async () => {
    const onlyInactive = rolesFixture().map((role) => (role.id === 2 ? { ...role, user_count: 0, member_count: 1 } : role))
    const { named } = await mount({ roles: onlyInactive, ...asRole(2) })
    assert.equal(named('Delete role')!.disabled, true)
    assert.equal(named('Delete role')!.title, '1 person still holds this role. Move them to another role first.')
  })

  it('is enabled for a role nobody holds, with no excuse on it', async () => {
    const { named } = await mount(asRole(3))
    assert.equal(named('Delete role')!.disabled, false)
    assert.equal(named('Delete role')!.title, '')
  })

  it('asks first, then deletes, and closes the question when it is done', async () => {
    const { k, spies, named, alertDialog, buttonIn } = await mount(asRole(3))
    await k.click(named('Delete role')!)
    assert.match(alertDialog()?.textContent ?? '', /Delete role “Intern”\?/)
    assert.equal(spies.deleteRole.mock.callCount(), 0, 'nothing is deleted by opening the question')

    await k.click(buttonIn(alertDialog(), 'Delete role')!)
    assert.deepEqual(spies.deleteRole.mock.calls.map((call) => call.arguments), [[3]])
    absent(alertDialog())
  })

  it('can be cancelled', async () => {
    const { k, spies, named, alertDialog, buttonIn } = await mount(asRole(3))
    await k.click(named('Delete role')!)
    await k.click(buttonIn(alertDialog(), 'Cancel')!)
    absent(alertDialog())
    assert.equal(spies.deleteRole.mock.callCount(), 0)
  })

  it('stays open with the server\'s sentence when the server refuses after all', async () => {
    const refusal = '1 person still holds this role. Move them to another role first.'
    const deleteRole = mock.fn(async () => ({ ok: false as const, message: refusal }))
    const { k, named, alertDialog, buttonIn } = await mount({ deleteRole, ...asRole(3) })
    await k.click(named('Delete role')!)
    await k.click(buttonIn(alertDialog(), 'Delete role')!)

    assert.ok(alertDialog(), 'still open')
    assert.ok(alertDialog()!.textContent?.includes(refusal))
  })
})

describe('Add role', () => {
  it('opens a form whose Save is off until there is a name', async () => {
    const { k, named, dialog, fieldIn, buttonIn } = await mount()
    await k.click(named('Add')!)
    assert.match(dialog()?.textContent ?? '', /Add New Role/)
    assert.equal(buttonIn(dialog(), 'Save Role')?.disabled, true)

    await typeInto(k, fieldIn(dialog(), 'Role Name')!, '   ')
    assert.equal(buttonIn(dialog(), 'Save Role')?.disabled, true, 'spaces are not a name')

    await typeInto(k, fieldIn(dialog(), 'Role Name')!, 'Sales Director')
    assert.equal(buttonIn(dialog(), 'Save Role')?.disabled, false)
  })

  it('sends the name trimmed and collapsed and the description trimmed, then closes', async () => {
    const { k, spies, named, dialog, fieldIn, buttonIn } = await mount()
    await k.click(named('Add')!)
    await typeInto(k, fieldIn(dialog(), 'Role Name')!, '  Sales    Director  ')
    await typeInto(k, fieldIn(dialog(), 'Description')!, '  Leads   sales \n')
    await k.click(buttonIn(dialog(), 'Save Role')!)

    assert.deepEqual(spies.createRole.mock.calls.map((call) => call.arguments), [[{ name: 'Sales Director', description: 'Leads   sales' }]])
    absent(dialog())
  })

  it('shows the server\'s sentence inside the dialog, next to the name, and keeps the dialog open', async () => {
    const refusal = '"Admin" is a reserved role name: a role with that name would carry administrator or HR rights.'
    const createRole = mock.fn(async () => ({ ok: false as const, message: refusal }))
    const { k, named, dialog, fieldIn, buttonIn } = await mount({ createRole })
    await k.click(named('Add')!)
    await typeInto(k, fieldIn(dialog(), 'Role Name')!, 'Admin')
    await k.click(buttonIn(dialog(), 'Save Role')!)

    assert.ok(dialog(), 'the dialog did not close')
    const name = fieldIn(dialog(), 'Role Name')!
    assert.equal(name.value, 'Admin', 'and what was typed is still there')
    const message = dialog()!.ownerDocument.getElementById(name.getAttribute('aria-describedby')!)
    assert.equal(message?.textContent, refusal, 'the message is attached to the name field')
    assert.equal(name.getAttribute('aria-invalid'), 'true')
    assert.equal(message?.getAttribute('role'), 'alert')

    const outside = k.all('[role="alert"]').filter((element) => !dialog()!.contains(element))
    assert.ok(!outside.some((element) => element.textContent?.includes('reserved')), 'and not at the top of the page instead')
  })

  it('takes the message away when the name is changed, and offers a clean form next time', async () => {
    const refusal = 'A role with that name already exists.'
    const createRole = mock.fn(async () => ({ ok: false as const, message: refusal }))
    const { k, named, dialog, fieldIn, buttonIn } = await mount({ createRole })
    await k.click(named('Add')!)
    await typeInto(k, fieldIn(dialog(), 'Role Name')!, 'Intern')
    await k.click(buttonIn(dialog(), 'Save Role')!)
    assert.ok(dialog()!.textContent?.includes(refusal))

    await typeInto(k, fieldIn(dialog(), 'Role Name')!, 'Intern 2')
    assert.ok(!dialog()!.textContent?.includes(refusal), 'gone as soon as they start again')

    await k.click(buttonIn(dialog(), 'Cancel')!)
    absent(dialog())
    await k.click(named('Add')!)
    assert.equal(fieldIn(dialog(), 'Role Name')?.value, '')
    assert.ok(!dialog()!.textContent?.includes(refusal))
  })

  it('does nothing when cancelled', async () => {
    const { k, spies, named, dialog, buttonIn } = await mount()
    await k.click(named('Add')!)
    await k.click(buttonIn(dialog(), 'Cancel')!)
    absent(dialog())
    assert.equal(spies.createRole.mock.callCount(), 0)
  })
})

describe('after a save', () => {
  it('confirms it in a short message that does not block the screen, and can be dismissed', async () => {
    const { k, spies, notices } = await mount({ saveNotice: 'Saved' })
    assert.ok(notices().includes('Saved'))
    assert.equal(k.all('[role="dialog"], [role="alertdialog"]').length, 0, 'not a dialog')

    await k.click(k.one('button[aria-label="Dismiss"]')!)
    assert.equal(spies.dismissSaveNotice.mock.callCount(), 1)
  })

  it('says how many rows the server had to give View, when it did', async () => {
    const text = 'Saved. 2 rows were given View because an action needs it.'
    const { notices } = await mount({ saveNotice: text })
    assert.ok(notices().includes(text))
  })

  it('shows nothing when there is nothing to say', async () => {
    const { notices } = await mount()
    assert.ok(!notices().includes('Saved'))
  })
})

describe('loading and failing', () => {
  it('shows placeholders while the rights load, not an empty matrix', async () => {
    const { k } = await mount({ permissions: [], permissionsLoading: true })
    absent(k.one('input[aria-label="Search screens"]'))
    assert.doesNotMatch(k.bodyText(), /No menus are configured/)
  })

  it('shows the error and not an "empty organisation" when a role\'s rights could not be read', async () => {
    const { k, notices } = await mount({ permissions: [], error: 'Profile not found' })
    assert.ok(notices().includes('Profile not found'))
    assert.doesNotMatch(k.bodyText(), /No menus are configured/)
  })

  it('says so while the roles load', async () => {
    const { k } = await mount({ roles: [], rolesLoading: true, activeRoleId: '', activeRole: undefined, permissions: [] })
    assert.match(k.bodyText(), /Loading roles\.\.\./)
  })
})

describe('when the roles could not be loaded', () => {
  const noAccess = 'You do not have access to Role and Permissions. Ask an administrator to give your role View on this screen.'
  const nothingLoaded = { roles: [], activeRoleId: '', activeRole: undefined, permissions: [], canManage: false, rolesLoading: false }
  const placeholders = (k: Awaited<ReturnType<typeof mount>>['k']) => k.all('.animate-pulse').length

  it('says so, plainly, in place of "Loading roles...", with no placeholder rows and nothing to change anything with', async () => {
    const { k, named } = await mount({ ...nothingLoaded, rolesFailure: { message: noAccess, canRetry: false }, error: 'Your role does not have View on Role & Permissions.' })

    assert.ok(k.bodyText().includes(noAccess))
    assert.ok(k.all('[role="alert"]').some((element) => element.textContent === noAccess), 'announced as an alert')
    assert.doesNotMatch(k.bodyText(), /Loading roles/)
    assert.doesNotMatch(k.bodyText(), /Select a role/)
    assert.doesNotMatch(k.bodyText(), /No roles found/, 'the list is not claiming there are none: it failed')
    assert.equal(placeholders(k), 0, 'no placeholder rows, in the list or beside it')
    for (const label of ['Retry', 'Add', 'Save Changes', 'Saved', 'Edit role', 'Delete role']) absent(named(label), label)
    absent(k.one('input[aria-label="Search screens"]'), 'no matrix')
  })

  it('offers Retry when asking again could help, and asks again on it', async () => {
    const { k, spies, named } = await mount({ ...nothingLoaded, rolesFailure: { message: 'The roles service is down.', canRetry: true }, error: 'The roles service is down.' })

    assert.ok(k.bodyText().includes('The roles service is down.'))
    assert.equal(placeholders(k), 0)
    assert.doesNotMatch(k.bodyText(), /Loading roles/)

    await k.click(named('Retry')!)
    assert.equal(spies.retryRoles.mock.callCount(), 1)
  })

  it('still shows placeholders and "Loading roles..." while they are loading, before anything has failed', async () => {
    const { k, named } = await mount({ ...nothingLoaded, rolesLoading: true, rolesFailure: null })
    assert.match(k.bodyText(), /Loading roles\.\.\./)
    assert.ok(placeholders(k) > 0)
    absent(named('Retry'))
  })
})
