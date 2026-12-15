/**
 * The rules behind the shell's "no access" screen, as plain functions (lib/screen-access.ts): how a link is compared, how the server's answer becomes a list of
 * refused screens - and what counts as no answer at all -, and the two decisions the shell makes from it: whether an empty sidebar may be called "no screens yet",
 * and where "back to my screens" goes.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDeniedSet, firstScreenPath, isScreenDenied, normalizeScreenLink, shouldShowNoScreens } from '../screen-access'

const ROLES = '/module/organizational-management/user-management/role-and-permissions'
const LEADS = '/module/crm/marketing/leads'

describe('normalizeScreenLink', () => {
  it('leaves an address that is already plain as it is', () => {
    assert.equal(normalizeScreenLink(ROLES), ROLES)
    assert.equal(normalizeScreenLink('/dashboard'), '/dashboard')
  })

  it('drops the query string, the hash, and a trailing slash, in any combination', () => {
    assert.equal(normalizeScreenLink(`${ROLES}/`), ROLES)
    assert.equal(normalizeScreenLink(`${ROLES}?tab=2`), ROLES)
    assert.equal(normalizeScreenLink(`${ROLES}#top`), ROLES)
    assert.equal(normalizeScreenLink(`${ROLES}/?tab=2&x=/y#top`), ROLES)
    assert.equal(normalizeScreenLink(`${ROLES}#a?b`), ROLES, 'a ? after the # is part of the hash')
    assert.equal(normalizeScreenLink(`${ROLES}///`), ROLES, 'however many slashes trail')
  })

  it('keeps the case it was written in: an address is compared as written, never guessed at', () => {
    assert.equal(normalizeScreenLink('/Module/CRM/Leads'), '/Module/CRM/Leads')
    assert.notEqual(normalizeScreenLink('/Module/CRM/Leads'), normalizeScreenLink('/module/crm/leads'))
  })

  it('keeps the root as the root and trims blanks around the address', () => {
    assert.equal(normalizeScreenLink('/'), '/')
    assert.equal(normalizeScreenLink('//'), '/')
    assert.equal(normalizeScreenLink(`  ${LEADS}  `), LEADS)
  })

  it('treats anything that is not text, and text with no path, as no address', () => {
    for (const value of [null, undefined, '', '   ', '?tab=1', '#top']) {
      assert.equal(normalizeScreenLink(value), '', String(value))
    }
    assert.equal(normalizeScreenLink(42 as unknown as string), '')
    assert.equal(normalizeScreenLink({} as unknown as string), '')
  })
})

describe('buildDeniedSet', () => {
  it('lists the links the server refused, compared the way the menu writes them', () => {
    const denied = buildDeniedSet({ administrator: false, denied_links: [ROLES, `${LEADS}/`, `${LEADS}?x=1`] })
    assert.ok(denied)
    assert.deepEqual([...denied].sort(), [LEADS, ROLES].sort(), 'one entry per screen, however the link was written')
  })

  it('is an empty set - not null - when the role is refused nothing: "may open everything" is an answer', () => {
    const denied = buildDeniedSet({ administrator: false, denied_links: [] })
    assert.ok(denied !== null)
    assert.equal(denied.size, 0)
  })

  it('refuses an administrator nothing, even when the server lists links anyway', () => {
    const denied = buildDeniedSet({ administrator: true, denied_links: [ROLES, LEADS] })
    assert.ok(denied !== null, 'it is an answer')
    assert.equal(denied.size, 0, 'the flag wins over a contradicting list')
    assert.equal(isScreenDenied(ROLES, denied), false)
  })

  it('takes an administrator on the flag alone, without a list', () => {
    const denied = buildDeniedSet({ administrator: true })
    assert.ok(denied !== null)
    assert.equal(denied.size, 0)
  })

  it('reads only a real `true` as the administrator flag', () => {
    for (const flag of ['true', 1, 'yes', null]) {
      const denied = buildDeniedSet({ administrator: flag, denied_links: [LEADS] })
      assert.ok(denied !== null)
      assert.deepEqual([...denied], [LEADS], `administrator: ${String(flag)} does not exempt anybody`)
    }
  })

  it('is null - not an empty set - for anything that is not an answer to this question', () => {
    const unusable: unknown[] = [
      undefined,
      null,
      'oops',
      42,
      true,
      [],
      [LEADS],
      {},
      { administrator: false },
      { denied_links: 'not a list' },
      { denied_links: { 0: LEADS } },
      { administrator: false, denied_links: null },
    ]
    for (const body of unusable) assert.equal(buildDeniedSet(body), null, JSON.stringify(body))
  })

  it('drops an entry that is not an address and keeps the good ones, rather than throwing the whole answer away', () => {
    const denied = buildDeniedSet({ denied_links: [LEADS, null, 7, '', '   ', '?x=1', { link: ROLES }, ROLES] })
    assert.ok(denied)
    assert.deepEqual([...denied].sort(), [LEADS, ROLES].sort())
  })
})

describe('isScreenDenied', () => {
  const denied = buildDeniedSet({ denied_links: [ROLES, LEADS] })

  it('is true for a listed screen, however the address is written', () => {
    assert.equal(isScreenDenied(ROLES, denied), true)
    assert.equal(isScreenDenied(`${ROLES}/`, denied), true)
    assert.equal(isScreenDenied(`${ROLES}?tab=2#top`, denied), true)
  })

  it('is false for a screen that is not listed, including a page beneath a listed one', () => {
    assert.equal(isScreenDenied('/module/crm/marketing/organizations', denied), false)
    assert.equal(isScreenDenied(`${LEADS}/123`, denied), false, 'a detail page is not a menu row; its own API decides')
    assert.equal(isScreenDenied('/dashboard', denied), false)
  })

  it('compares case as written', () => {
    assert.equal(isScreenDenied(LEADS.toUpperCase(), denied), false)
  })

  it('refuses nothing when there is no answer, and nothing for an empty address', () => {
    assert.equal(isScreenDenied(ROLES, null), false)
    assert.equal(isScreenDenied(ROLES, new Set()), false)
    for (const empty of [null, undefined, '', '?x=1']) assert.equal(isScreenDenied(empty, denied), false)
  })
})

describe('shouldShowNoScreens', () => {
  const settled = { hasChildren: false, hasActive: false, sidebarSucceeded: true, moduleCount: 0 }

  it('says so when the menu was read, was empty, and nothing else is on the page', () => {
    assert.equal(shouldShowNoScreens(settled), true)
  })

  it('does not say it while the menu is still loading', () => {
    assert.equal(shouldShowNoScreens({ ...settled, sidebarSucceeded: false }), false)
  })

  it('does not say it when the menu FAILED to load: nothing is known about the role, and "no screens yet" would be a false statement about the account', () => {
    // A failed read looks exactly like an empty menu from the outside: no modules, nothing active, not loading.
    const failed = { hasChildren: false, hasActive: false, sidebarSucceeded: false, moduleCount: 0 }
    assert.equal(shouldShowNoScreens(failed), false)
  })

  it('does not say it when the role has any module, whatever else is true', () => {
    assert.equal(shouldShowNoScreens({ ...settled, moduleCount: 1 }), false)
    assert.equal(shouldShowNoScreens({ ...settled, moduleCount: 12 }), false)
  })

  it('leaves a page that brings its own content alone', () => {
    assert.equal(shouldShowNoScreens({ ...settled, hasChildren: true }), false)
  })

  it('leaves a screen that has been resolved alone', () => {
    assert.equal(shouldShowNoScreens({ ...settled, hasActive: true }), false)
  })

  it('is true for exactly one combination of the four facts', () => {
    const bools = [false, true]
    const hits: string[] = []
    for (const hasChildren of bools) for (const hasActive of bools) for (const sidebarSucceeded of bools) for (const moduleCount of [0, 3]) {
      if (shouldShowNoScreens({ hasChildren, hasActive, sidebarSucceeded, moduleCount })) hits.push(JSON.stringify({ hasChildren, hasActive, sidebarSucceeded, moduleCount }))
    }
    assert.deepEqual(hits, [JSON.stringify(settled)])
  })
})

describe('firstScreenPath', () => {
  interface Node {
    accessLink: string | null
    children: Node[]
  }
  const screen = (accessLink: string | null, children: Node[] = []): Node => ({ accessLink, children })

  it('is the first screen in the order the sidebar lists them', () => {
    const modules = [
      screen('/module/a', [screen('/module/a/one'), screen('/module/a/two')]),
      screen('/module/b', [screen('/module/b/one')]),
    ]
    assert.equal(firstScreenPath(modules), '/module/a/one')
  })

  it('goes through a heading to the screen beneath it, however deep, instead of stopping at the heading\'s own address', () => {
    const modules = [screen('/module/crm', [screen('/module/crm/marketing', [screen('/module/crm/marketing/leads')])])]
    assert.equal(firstScreenPath(modules), '/module/crm/marketing/leads')
  })

  it('takes a module with nothing beneath it as the screen itself (a standalone dashboard)', () => {
    assert.equal(firstScreenPath([screen('/dashboard'), screen('/module/a', [screen('/module/a/one')])]), '/dashboard')
  })

  it('skips rows with no link, links that leave the site, and headings with nothing to open', () => {
    const modules = [
      screen(null),
      screen('https://example.com/x'),
      screen('//example.com/x'),
      screen('/module/empty', [screen(null), screen(null)]),
      screen('/module/a', [screen(null), screen('/module/a/two')]),
    ]
    assert.equal(firstScreenPath(modules), '/module/a/two')
  })

  it('is null for an empty menu or one with nowhere to go, so the caller can fall back', () => {
    assert.equal(firstScreenPath([]), null)
    assert.equal(firstScreenPath([screen(null), screen('https://example.com')]), null)
  })

  it('reads the nodes the sidebar builds (children always present) and tolerates nodes without a children list', () => {
    assert.equal(firstScreenPath([{ accessLink: '/x' }]), '/x')
  })
})
