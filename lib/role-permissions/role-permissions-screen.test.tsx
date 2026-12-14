/**
 * The whole Role & Permissions screen with its real hook, against a small fake of the back end (see fake-server.ts): what is actually sent when a role is
 * saved, what happens to the screen when the server says no, and that a roles list, a matrix and a toast stay in step through a save, a rename, a delete.
 *
 * The screen and everything it loads come in through `require`, not `import()`: they must share one copy of the auth context and the query library with
 * this file, and a dynamic import would give this file a second copy of each (see lib/group/group-overview.test.ts).
 *
 * Elements are compared with assert.ok(a === b), never assert.equal(a, b): a failing equal on two jsdom nodes tries to print both object graphs and
 * runs the whole test process out of memory instead of reporting the failure.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import type { RolePermissionsResult } from '../../hooks/use-role-permissions'
import { flattenTree } from '../role-permissions'
import { ADMIN_MESSAGE, MENU_IDS, STALE_MESSAGE, fakeServer } from './fake-server'
import { absent, typeInto, waitFor } from './fixtures'

const cleanups: Array<() => void> = []
afterEach(async () => {
  await disposeAll()
  for (const fn of cleanups.splice(0)) fn()
})

/** The fake browser, a signed-in session, the fake back end behind `fetch`, and the providers a screen needs: everything but the thing being tested. */
async function harness(configure: (server: ReturnType<typeof fakeServer>) => void = () => {}) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { RolePermissions } = require('../../components/domain/organization/role-permissions') as typeof import('../../components/domain/organization/role-permissions')
  const { useRolePermissions } = require('../../hooks/use-role-permissions') as typeof import('../../hooks/use-role-permissions')
  /* eslint-enable @typescript-eslint/no-require-imports */
  // The matrix is loaded lazily by the screen; having it already means the screen does not wait on the loader.
  await import('../../components/domain/organization/role-permissions-matrix')

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 2, user_profile_id: 1 }))
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  const server = fakeServer()
  configure(server)
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    }
    server.log.push(call)
    const gate = server.takeHold(call)
    if (gate) await gate
    const answer = server.handle(call)
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  // gcTime 0 for mutations: clear() empties the caches but does not cancel a mutation's five-minute garbage-collection timer, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { gcTime: 0 } } })
  cleanups.push(() => {
    server.releaseAll()
    globalThis.fetch = original
    client.clear()
  })
  const mount = (element: ReturnType<typeof k.h>) =>
    k.render(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: { user: null } as never }, element)))
  return { k, server, client, mount, RolePermissions, useRolePermissions }
}

async function screen(configure: (server: ReturnType<typeof fakeServer>) => void = () => {}) {
  const { k, server, client, mount, RolePermissions } = await harness(configure)
  await mount(k.h(RolePermissions))

  const heading = () => k.one('h1')?.textContent ?? ''
  const named = (text: string) => k.all('button').find((button) => button.textContent?.trim() === text) as HTMLButtonElement | undefined
  const box = (label: string) => k.one(`input[aria-label="${label}"]`) as HTMLInputElement | null
  const search = () => k.one('input[aria-label="Search screens"]')
  const roleNames = () => k.all('button[aria-current], button[type="button"]').filter((button) => button.firstElementChild?.tagName === 'DIV' && button.firstElementChild.firstElementChild?.tagName === 'SPAN').map((button) => button.firstElementChild?.firstElementChild?.textContent)
  const roleRow = (name: string) => k.all('button[type="button"]').find((button) => button.firstElementChild?.firstElementChild?.textContent === name)!
  const toasts = () => k.all('[role="status"] p').map((p) => p.textContent ?? '')
  const alerts = () => k.all('[role="alert"]').map((element) => element.textContent ?? '')
  const dialog = () => k.one('[role="dialog"]')
  const alertDialog = () => k.one('[role="alertdialog"]')
  const buttonIn = (root: Element | null, text: string) =>
    Array.from(root?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === text) as HTMLButtonElement | undefined
  const fieldIn = (root: Element | null, label: string) => {
    const element = Array.from(root?.querySelectorAll('label') ?? []).find((candidate) => candidate.textContent?.trim() === label)
    return (element ? root!.ownerDocument.getElementById((element as HTMLLabelElement).htmlFor) : null) as HTMLInputElement | null
  }
  const openModule = async (label: string) => {
    const trigger = k.all('button').find((button) => button.querySelector('h3')?.textContent === label)!
    // A module's rows are only in the page while it is open.
    if (!trigger.parentElement?.querySelector('table')) await k.click(trigger)
  }
  const loaded = (name: string) => waitFor(k, () => heading() === `${name} Permissions` && search() !== null, `${name}'s rights`)
  const pick = async (name: string) => {
    await k.click(roleRow(name))
    await loaded(name)
  }
  const leave = () => {
    const event = new w.Event('beforeunload', { cancelable: true })
    w.dispatchEvent(event)
    return event.defaultPrevented
  }

  await waitFor(k, () => roleNames().length > 0 || alerts().length > 0, 'the roles')
  return { k, server, client, heading, named, box, search, roleNames, roleRow, toasts, alerts, dialog, alertDialog, buttonIn, fieldIn, openModule, loaded, pick, leave }
}

describe('opening the screen', () => {
  it('lists the roles and shows the first one\'s rights', async () => {
    const t = await screen()
    await t.loaded('Administrator')
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Intern', 'Observer'])
    assert.equal(t.server.calls('GET', 'ajax_groupwiserights_g2g')[0].query.get('profile_id'), '1')
    assert.equal(t.server.calls('GET', 'ajax_user_profiles_g2g').length, 1)
  })

  it('shows another role\'s rights when it is picked, asking the server for that role', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    assert.equal(t.server.calls('GET', 'ajax_groupwiserights_g2g').at(-1)?.query.get('profile_id'), '2')
    await t.openModule('People')
    assert.equal(t.box('View on Attendance')?.checked, true)
    assert.equal(t.box('View on Leave')?.checked, false)
  })

  it('is a reader\'s view when the server says can_manage is false: nothing to change with, and the matrix read-only', async () => {
    const t = await screen((server) => { server.state.canManage = false })
    await t.loaded('Administrator')
    assert.match(t.k.bodyText(), /You can view roles and their permissions\. Only an administrator can change them\./)
    for (const label of ['Add', 'Edit role', 'Delete role', 'Saved', 'Save Changes']) absent(t.named(label), label)
    await t.openModule('People')
    assert.ok((t.k.all('input[type="checkbox"]') as HTMLInputElement[]).every((input) => input.disabled))
  })

  it('says plainly that the person has no access, in place of "Loading roles...", when the server refuses the read', async () => {
    const t = await screen((server) => { server.state.canRead = false })
    const sentence = 'You do not have access to Role and Permissions. Ask an administrator to give your role View on this screen.'
    await waitFor(t.k, () => t.k.bodyText().includes(sentence), 'the refusal')

    assert.ok(t.alerts().includes(sentence), 'announced as an alert')
    assert.doesNotMatch(t.k.bodyText(), /Loading roles/)
    assert.equal(t.k.all('.animate-pulse').length, 0, 'no placeholder rows')
    assert.deepEqual(t.roleNames(), [])
    for (const label of ['Retry', 'Add', 'Save Changes', 'Saved', 'Edit role', 'Delete role']) absent(t.named(label), label)
    absent(t.search())
    assert.equal(t.server.calls('GET', 'ajax_groupwiserights_g2g').length, 0, 'nothing else is asked')
    assert.equal(t.server.calls('GET', 'ajax_user_profiles_g2g').length, 1, 'and the refusal is final: it is not asked again')
  })

  it('shows the server\'s sentence and a Retry for a failure that could pass, and Retry asks again', async () => {
    const t = await screen((server) => { server.state.failRoles = { status: 500, message: 'The roles service is down.' } })
    await waitFor(t.k, () => t.named('Retry') !== undefined, 'the failure')

    assert.ok(t.alerts().includes('The roles service is down.'))
    assert.doesNotMatch(t.k.bodyText(), /Loading roles/)
    assert.equal(t.k.all('.animate-pulse').length, 0)
    absent(t.named('Add'))

    t.server.state.failRoles = null
    await t.k.click(t.named('Retry')!)
    await waitFor(t.k, () => t.roleNames().length === 4, 'the roles')
    await t.loaded('Administrator')
    assert.equal(t.server.calls('GET', 'ajax_user_profiles_g2g').length, 2)
    absent(t.named('Retry'))
  })
})

describe('saving', () => {
  it('sends the revision the role was read at, confirms with "Saved", and keeps what was ticked on screen', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)
    assert.equal(t.box('View on Leave')?.checked, true)
    assert.equal(t.named('Save Changes')?.disabled, false)

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the confirmation')

    const [post] = t.server.calls('POST', 'save_groupwiserights_g2g')
    assert.equal(post.body?.profile_id, '2')
    assert.equal(post.body?.revision, 'rev-1', 'the revision of the read')
    assert.ok((post.body?.rights as Array<Record<string, number>>).some((row) => row.menu_id === 5 && row.can_view === 1))
    assert.equal(t.box('View on Leave')?.checked, true)
    assert.equal(t.named('Saved')?.disabled, true, 'nothing is waiting to be saved')
  })

  it('sends the revision the first save produced with the second, so a person\'s own saves never collide', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')

    await t.k.click(t.box('View on Leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.named('Saved') !== undefined && t.server.calls('POST', 'save_groupwiserights_g2g').length === 1, 'the first save')

    await t.k.click(t.box('View on Approve leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.server.calls('POST', 'save_groupwiserights_g2g').length === 2, 'the second save')
    await waitFor(t.k, () => t.named('Saved') !== undefined, 'the second save to finish')

    const revisions = t.server.calls('POST', 'save_groupwiserights_g2g').map((call) => call.body?.revision)
    assert.deepEqual(revisions, ['rev-1', 'rev-2'])
    assert.deepEqual(t.alerts().filter((text) => text.includes('Someone else')), [], 'and no stale-save banner')
    assert.equal(t.box('View on Approve leave')?.checked, true)
  })

  it('knows the new revision straight away, without waiting for the re-read: a second save made at once is not refused', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)

    const release = t.server.hold((call) => call.method === 'GET' && call.path.includes('ajax_groupwiserights_g2g'))
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the first save')

    await t.k.click(t.box('View on Approve leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.server.calls('POST', 'save_groupwiserights_g2g').length === 2, 'the second save')
    release()
    await t.k.tick(30)

    assert.deepEqual(t.server.calls('POST', 'save_groupwiserights_g2g').map((call) => call.body?.revision), ['rev-1', 'rev-2'])
    assert.deepEqual(t.alerts().filter((text) => text.includes('Someone else')), [])
  })

  it('refreshes the sidebar and the lists that depend on the rights, as a save always has', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    t.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:6:1', '{"data":[]}')
    t.k.w.sessionStorage.setItem('unrelated', 'kept')

    const invalidated: string[] = []
    const invalidate = t.client.invalidateQueries.bind(t.client)
    t.client.invalidateQueries = ((filters?: { queryKey?: readonly unknown[] }) => {
      invalidated.push(JSON.stringify(filters?.queryKey))
      return invalidate(filters as never)
    }) as typeof t.client.invalidateQueries

    await t.k.click(t.box('View on Leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save')

    assert.equal(t.k.w.sessionStorage.getItem('gtg-sidebar-cache-v3:6:1'), null, 'the cached sidebar is dropped')
    assert.equal(t.k.w.sessionStorage.getItem('unrelated'), 'kept')
    for (const key of [['sidebar-navigation-v3'], ['sidebar-navigation'], ['platform-services-access'], ['role-permissions', 'rights'], ['role-permissions', 'roles']]) {
      assert.ok(invalidated.includes(JSON.stringify(key)), `${JSON.stringify(key)} was invalidated`)
    }
  })

  it('says how many rows the server had to give View, when it did', async () => {
    const t = await screen((server) => { server.state.reportNormalized = 2 })
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().some((text) => text.startsWith('Saved.')), 'the confirmation')
    assert.ok(t.toasts().includes('Saved. 2 rows were given View because an action needs it.'))
  })

  it('keeps showing what was saved while the answer that confirms it is on its way, rather than flashing back', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)

    const release = t.server.hold((call) => call.method === 'GET' && call.path.includes('ajax_groupwiserights_g2g'))
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save to be confirmed')

    assert.equal(t.box('View on Leave')?.checked, true, 'the re-read has not come back, and the matrix has not gone back to the old rights')
    assert.equal(t.named('Saved')?.disabled, true)
    release()
    await t.k.tick(30)
    assert.equal(t.box('View on Leave')?.checked, true)
  })

  it('does not warn about leaving once the edits are saved', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    assert.equal(t.leave(), false, 'nothing edited')

    await t.k.click(t.box('View on Leave')!)
    assert.equal(t.leave(), true, 'edited')

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the confirmation')
    assert.equal(t.leave(), false, 'saved')
  })
})

describe('a stale save', () => {
  it('shows the banner with the server\'s sentence, keeps the edits, and does not say "Saved"', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Apply for leave')!)
    t.server.someoneElseSaves(2)

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.named('Reload this role') !== undefined, 'the banner')

    assert.ok(t.alerts().some((text) => text.includes(STALE_MESSAGE)))
    assert.ok(!t.toasts().includes('Saved'))
    assert.equal(t.box('View on Apply for leave')?.checked, true, 'the edit is still on screen')
    assert.equal(t.named('Save Changes')?.disabled, false)
    assert.equal(t.leave(), true, 'and still unsaved')
  })

  it('reloads the role on the button, drops the edits, shows what the other person saved, and then saves with the new revision', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Apply for leave')!)
    t.server.someoneElseSaves(2)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.named('Reload this role') !== undefined, 'the banner')

    const reads = t.server.calls('GET', 'ajax_groupwiserights_g2g').length
    await t.k.click(t.named('Reload this role')!)
    await waitFor(t.k, () => t.named('Reload this role') === undefined, 'the banner to go')

    assert.equal(t.server.calls('GET', 'ajax_groupwiserights_g2g').length, reads + 1, 'the role was read again')
    await t.openModule('People')
    assert.equal(t.box('View on Apply for leave')?.checked, false, 'the edit is gone')
    assert.equal(t.box('View on Approve leave')?.checked, true, 'and the other person\'s change is there')
    assert.equal(t.named('Saved')?.disabled, true, 'nothing is waiting to be saved')
    assert.equal(t.leave(), false)

    await t.k.click(t.box('View on Apply for leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the new save')
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g').at(-1)?.body?.revision, 'rev-2', 'built on what was just read')
  })

  it('is not hidden by a re-read in the background: edits stay on screen, and the save is still refused', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Apply for leave')!)

    t.server.someoneElseSaves(2)
    await t.k.act(async () => { await t.client.invalidateQueries({ queryKey: ['role-permissions', 'rights'] }) })
    await t.k.tick(30)

    assert.equal(t.box('View on Apply for leave')?.checked, true, 'the re-read did not overwrite the edit')
    assert.equal(t.box('View on Approve leave')?.checked, false, 'and the other person\'s change is not mixed into it')

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.named('Reload this role') !== undefined, 'the banner')
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g')[0].body?.revision, 'rev-1', 'the revision the edits were started from')
  })
})

describe('a save the server refuses for another reason', () => {
  it('shows the server\'s sentence in the error area and keeps the edits and the Save button', async () => {
    const t = await screen((server) => { server.state.refuseAdminSave = ADMIN_MESSAGE })
    await t.loaded('Administrator')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)
    assert.equal(t.box('View on Leave')?.checked, false)

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.alerts().some((text) => text.includes(ADMIN_MESSAGE)), 'the refusal')

    absent(t.named('Reload this role'), 'this is not a stale save')
    assert.equal(t.box('View on Leave')?.checked, false, 'the edit is still on screen')
    assert.equal(t.named('Save Changes')?.disabled, false, 'and can be saved again, once it is put right')
    assert.ok(!t.toasts().includes('Saved'))
  })
})

describe('changing role with edits on screen', () => {
  it('asks first; "Keep editing" stays, "Discard" opens the other role and forgets the edits', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)

    await t.k.click(t.roleRow('Intern'))
    assert.match(t.alertDialog()?.textContent ?? '', /Discard your unsaved changes\?/)
    await t.k.click(t.buttonIn(t.alertDialog(), 'Keep editing')!)
    assert.equal(t.heading(), 'Sales Lead Permissions')
    assert.equal(t.box('View on Leave')?.checked, true, 'the edit is still there')

    await t.k.click(t.roleRow('Intern'))
    await t.k.click(t.buttonIn(t.alertDialog(), 'Discard')!)
    await t.loaded('Intern')
    assert.equal(t.named('Saved')?.disabled, true)
    assert.equal(t.leave(), false)

    await t.pick('Sales Lead')
    await t.openModule('People')
    assert.equal(t.box('View on Leave')?.checked, false, 'what was discarded does not come back')
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g').length, 0, 'and nothing was ever sent')
  })

  it('is not left in a muddle when the save that was sent comes back after the person has moved on', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)

    const release = t.server.hold((call) => call.method === 'POST' && call.path.includes('save_groupwiserights_g2g'))
    await t.k.click(t.named('Save Changes')!)
    await t.k.click(t.roleRow('Observer'))
    await t.k.click(t.buttonIn(t.alertDialog(), 'Discard')!)
    await t.loaded('Observer')

    release()
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save to come back')
    assert.equal(t.heading(), 'Observer Permissions', 'still on the role the person moved to')
    assert.equal(t.named('Saved')?.disabled, true)
    assert.deepEqual(t.alerts().filter((text) => text.includes('Someone else')), [])
    assert.equal(t.server.calls('GET', 'ajax_groupwiserights_g2g').at(-1)?.query.get('profile_id'), '4', 'the re-read after the save is of the role now open')

    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.server.calls('POST', 'save_groupwiserights_g2g').length === 2, 'a save of Observer')
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g')[1].body?.profile_id, '4')
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g')[1].body?.revision, 'rev-1', 'Observer\'s own revision, not the one the other save produced')
  })
})

describe('adding a role', () => {
  const add = async (t: Awaited<ReturnType<typeof screen>>, name: string, description = '') => {
    await t.k.click(t.named('Add')!)
    await typeInto(t.k, t.fieldIn(t.dialog(), 'Role Name')!, name)
    if (description) await typeInto(t.k, t.fieldIn(t.dialog(), 'Description')!, description)
    await t.k.click(t.buttonIn(t.dialog(), 'Save Role')!)
  }

  it('creates it with the name tidied, lists it and opens it', async () => {
    const t = await screen()
    await t.loaded('Administrator')
    await add(t, '  Sales    Director ', ' Leads  sales ')
    await waitFor(t.k, () => t.heading() === 'Sales Director Permissions', 'the new role to open')

    assert.deepEqual(t.server.calls('POST', 'save_user_profile_g2g').map((call) => [call.body?.name, call.body?.description]), [['Sales Director', 'Leads  sales']])
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Intern', 'Observer', 'Sales Director'])
    absent(t.dialog())
  })

  it('shows the server\'s refusal inside the dialog, next to the name, and keeps it open', async () => {
    const t = await screen()
    await t.loaded('Administrator')
    await add(t, 'intern')
    await waitFor(t.k, () => (t.dialog()?.textContent ?? '').includes('A role with that name already exists.'), 'the refusal')

    assert.ok(t.dialog(), 'still open')
    assert.equal(t.fieldIn(t.dialog(), 'Role Name')?.value, 'intern')
    assert.equal(t.fieldIn(t.dialog(), 'Role Name')?.getAttribute('aria-invalid'), 'true')
    assert.ok(!t.alerts().some((text) => text.includes('already exists') && !t.dialog()!.textContent!.includes(text)), 'and not up at the top of the page')
    assert.equal(t.heading(), 'Administrator Permissions', 'nothing else moved')

    await t.k.click(t.buttonIn(t.dialog(), 'Cancel')!)
    await add(t, 'Admin')
    await waitFor(t.k, () => (t.dialog()?.textContent ?? '').includes('is a reserved role name'), 'the second refusal')
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Intern', 'Observer'], 'no role was made')
  })
})

describe('renaming and describing a role', () => {
  it('sends only the description for a built-in role, which keeps its name', async () => {
    const t = await screen()
    await t.loaded('Administrator')
    await t.k.click(t.named('Edit role')!)
    assert.equal(t.fieldIn(t.dialog(), 'Role Name')?.disabled, true)
    await typeInto(t.k, t.fieldIn(t.dialog(), 'Description')!, 'Everything')
    await t.k.click(t.buttonIn(t.dialog(), 'Save Role')!)
    await waitFor(t.k, () => t.dialog() === null, 'the dialog to close')

    assert.deepEqual(t.server.calls('PUT', 'update_user_profile_g2g/1').map((call) => ({ name: call.body?.name, description: call.body?.description })), [{ name: undefined, description: 'Everything' }])
    await waitFor(t.k, () => t.k.bodyText().includes('Everything'), 'the new description in the list')
  })

  it('renames a role, and the list and the heading follow', async () => {
    const t = await screen()
    await t.pick('Intern')
    await t.k.click(t.named('Edit role')!)
    await typeInto(t.k, t.fieldIn(t.dialog(), 'Role Name')!, '  Trainee ')
    await t.k.click(t.buttonIn(t.dialog(), 'Save Role')!)
    await waitFor(t.k, () => t.heading() === 'Trainee Permissions', 'the heading')
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Trainee', 'Observer'])
    assert.equal(t.server.calls('PUT', 'update_user_profile_g2g/3')[0].body?.name, 'Trainee')
  })

  it('keeps the dialog open with the server\'s sentence when the name is taken', async () => {
    const t = await screen()
    await t.pick('Intern')
    await t.k.click(t.named('Edit role')!)
    await typeInto(t.k, t.fieldIn(t.dialog(), 'Role Name')!, 'Observer')
    await t.k.click(t.buttonIn(t.dialog(), 'Save Role')!)
    await waitFor(t.k, () => (t.dialog()?.textContent ?? '').includes('A role with that name already exists.'), 'the refusal')
    assert.equal(t.heading(), 'Intern Permissions')
  })
})

describe('deleting a role', () => {
  it('deletes a role nobody holds, then opens the first role that is left', async () => {
    const t = await screen()
    await t.pick('Intern')
    assert.equal(t.named('Delete role')?.disabled, false)
    await t.k.click(t.named('Delete role')!)
    await t.k.click(t.buttonIn(t.alertDialog(), 'Delete role')!)
    await waitFor(t.k, () => !t.roleNames().includes('Intern'), 'the role to leave the list')
    await t.loaded('Administrator')

    assert.equal(t.server.calls('DELETE', 'delete_user_profile_g2g/3').length, 1)
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Observer'])
    absent(t.alertDialog())
  })

  it('cannot start on a built-in role or one with people, and says why', async () => {
    const t = await screen()
    await t.loaded('Administrator')
    assert.equal(t.named('Delete role')?.disabled, true)
    assert.equal(t.named('Delete role')?.title, 'This is a built-in role and cannot be deleted.')

    await t.pick('Sales Lead')
    assert.equal(t.named('Delete role')?.disabled, true)
    assert.equal(t.named('Delete role')?.title, '4 people still hold this role. Move them to another role first.')
  })

  it('shows the server\'s sentence, and the truth about the role afterwards, when somebody was given it a moment ago', async () => {
    const t = await screen()
    await t.pick('Intern')
    await t.k.click(t.named('Delete role')!)
    t.server.giveTheRoleToSomeone(3)
    await t.k.click(t.buttonIn(t.alertDialog(), 'Delete role')!)
    await waitFor(t.k, () => (t.alertDialog()?.textContent ?? '').includes('1 person still holds this role.'), 'the refusal')

    assert.ok(t.alertDialog(), 'still open')
    await t.k.click(t.buttonIn(t.alertDialog(), 'Cancel')!)
    await waitFor(t.k, () => t.named('Delete role')?.disabled === true, 'the list to catch up')
    assert.equal(t.named('Delete role')?.title, '1 person still holds this role. Move them to another role first.')
    assert.deepEqual(t.roleNames(), ['Administrator', 'Sales Lead', 'Intern', 'Observer'])
  })
})

describe('a menu that is four levels deep', () => {
  const numerically = (a: number, b: number) => a - b

  it('sends every row of the menu with a save, so the rights a role holds on the deepest ones are kept', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('Signals')
    assert.equal(t.box('View on Signal inbox')?.checked, true, 'the role holds View on a screen four levels down')
    assert.equal(t.box('View on Sales kit')?.checked, false)

    await t.openModule('People')
    await t.k.click(t.box('View on Leave')!)
    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save')

    const [post] = t.server.calls('POST', 'save_groupwiserights_g2g')
    const rows = post.body?.rights as Array<Record<string, number>>
    assert.deepEqual(rows.map((row) => row.menu_id).sort(numerically), [...MENU_IDS].sort(numerically), 'every row of the menu, once, at every depth')
    assert.deepEqual([33, 34].map((id) => rows.find((row) => row.menu_id === id)?.can_view), [1, 1])

    const held = t.server.roles.find((role) => role.id === 2)!.rights
    assert.deepEqual([30, 31, 32, 33, 34].map((id) => held[id]?.can_view), [1, 1, 1, 1, 1], 'and the server still holds them afterwards')
  })

  it('lets a role be given a screen four levels down, with the rows above it, and no others', async () => {
    const t = await screen()
    await t.pick('Intern')
    await t.openModule('Signals')
    await t.k.click(t.box('View on Sales kit')!)
    for (const label of ['Sales kit', 'Signal engine', 'Market intelligence', 'Signals']) assert.equal(t.box(`View on ${label}`)?.checked, true, label)

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save')
    const held = t.server.roles.find((role) => role.id === 3)!.rights
    assert.deepEqual([30, 31, 32, 36].map((id) => held[id]?.can_view), [1, 1, 1, 1])
    assert.equal(held[33], undefined, 'not its neighbours')
  })

  it('takes a whole branch away, the fourth level with it, when the menu above it loses View', async () => {
    const t = await screen()
    await t.pick('Sales Lead')
    await t.openModule('Signals')
    await t.k.click(t.box('View on Market intelligence')!)
    for (const label of ['Market intelligence', 'Signal engine', 'Signal inbox', 'Ingestion engine']) assert.equal(t.box(`View on ${label}`)?.checked, false, label)
    assert.equal(t.box('View on Signals')?.checked, true, 'the module above stays')

    await t.k.click(t.named('Save Changes')!)
    await waitFor(t.k, () => t.toasts().includes('Saved'), 'the save')
    const held = t.server.roles.find((role) => role.id === 2)!.rights
    assert.deepEqual([31, 32, 33, 34].map((id) => held[id]), [undefined, undefined, undefined, undefined])
    assert.equal(held[30]?.can_view, 1)
  })
})

describe('the hook on its own (what a screen built on it can rely on)', () => {
  /** Runs useRolePermissions in a component that hands its result out after every render, so the test can call it the way a screen would. */
  async function probe(configure?: (server: ReturnType<typeof fakeServer>) => void) {
    const h = await harness(configure)
    let latest: RolePermissionsResult | undefined
    const Probe = ({ report }: { report: (state: RolePermissionsResult) => void }) => {
      const state = h.useRolePermissions()
      h.k.React.useEffect(() => report(state))
      return null
    }
    await h.mount(h.k.h(Probe, { report: (state: RolePermissionsResult) => { latest = state } }))
    const now = () => latest!
    const act = (change: () => void) => h.k.act(async () => { change() })
    const row = (id: string) => flattenTree(now().permissions).find((node) => node.id === id)!
    const select = async (roleId: string) => {
      await waitFor(h.k, () => latest !== undefined && latest.roles.length > 0, 'the roles')
      await act(() => now().setActiveRoleId(roleId))
      await waitFor(h.k, () => now().activeRoleId === roleId && now().permissions.length > 0 && !now().permissionsLoading, `the rights of role ${roleId}`)
    }
    return { ...h, now, act, row, select }
  }

  it('forgets the edits to a role when another role is selected, and does not bring them back', async () => {
    const t = await probe()
    await t.select('2')
    await t.act(() => t.now().toggleAction('6', 'view', true))
    assert.equal(t.now().hasChanges, true)
    assert.equal(t.row('6').actions.view, true)

    await t.select('3')
    assert.equal(t.now().hasChanges, false)

    await t.select('2')
    assert.equal(t.now().hasChanges, false, 'the edits made to Sales Lead before leaving it are not still waiting')
    assert.equal(t.row('6').actions.view, false)
  })

  it('shows the first role until another is picked, and the first one that is left when the picked one is gone', async () => {
    const t = await probe()
    await waitFor(t.k, () => t.now()?.activeRoleId === '1', 'the first role')

    await t.select('3')
    t.server.roles.splice(t.server.roles.findIndex((role) => role.id === 3), 1)
    await t.k.act(async () => { await t.client.invalidateQueries({ queryKey: ['role-permissions', 'roles'] }) })
    await waitFor(t.k, () => t.now().activeRoleId === '1', 'the first role that is left')
  })

  it('ignores an edit from somebody who may not change anything', async () => {
    const t = await probe((server) => { server.state.canManage = false })
    await t.select('2')
    assert.equal(t.now().canManage, false)

    await t.act(() => t.now().toggleAction('6', 'view', true))
    await t.act(() => t.now().toggleNodeAll('6', true))
    await t.act(() => t.now().toggleModuleColumn('1', 'view', true))
    assert.equal(t.now().hasChanges, false)
    assert.equal(t.row('6').actions.view, false)

    t.now().save()
    assert.equal(t.server.calls('POST', 'save_groupwiserights_g2g').length, 0, 'and nothing can be sent')
  })
})
