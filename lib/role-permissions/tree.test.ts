/**
 * The pure parts of the Role & Permissions screen: the tree model's cascade rules (unchanged, pinned here so a change to them is noticed), and the
 * helpers the screen was given for searching the matrix, summarising a role, naming one and telling a person what a save did.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applyAction,
  applyModuleColumn,
  applyNodeAll,
  countGrantedScreens,
  countScreenRows,
  countScreens,
  deleteBlockedReason,
  describeRolesFailure,
  filterTree,
  flattenTree,
  foldSearch,
  grantsNothing,
  isColumnChecked,
  normalizeRoleDescription,
  normalizeRoleName,
  peopleLabel,
  saveNoticeText,
  summarizeGrants,
  toPermissionTree,
  toRightsPayload,
  withFlagsFrom,
  type PermissionNode,
} from '../role-permissions'
import type { MenuRightsMenuNode, MenuRightsModuleNode, MenuRightsSubmenuNode } from '../../services/navigation/menu-rights'
import { emptyModulesFixture, modulesFixture, treeFixture } from './fixtures'

const ids = (nodes: PermissionNode[]) => flattenTree(nodes).map((node) => node.id)
const byId = (nodes: PermissionNode[], id: string) => flattenTree(nodes).find((node) => node.id === id)!

describe('the tree model (cascade rules, unchanged)', () => {
  it('reads the server tree into modules, menus and submenus with their rights', () => {
    const tree = treeFixture()
    assert.deepEqual(tree.map((module) => module.label), ['People', 'Sales', 'Attendance Analytics', 'Signals'])
    assert.deepEqual(ids(tree), ['1', '2', '3', '4', '5', '6', '7', '10', '11', '12', '20', '21', '30', '31', '32', '33', '34', '35', '36'])
    assert.deepEqual(tree[0].children.map((menu) => menu.level), [2, 2])
    assert.equal(byId(tree, '3').level, 3)
    assert.equal(byId(tree, '3').actions.view, true)
    assert.equal(byId(tree, '6').actions.view, false)
  })

  it('counts screens under a module, not the module itself', () => {
    const [people] = treeFixture()
    assert.equal(countScreens(people), 6)
    assert.equal(countGrantedScreens(people), 3)
  })

  it('granting any action grants View on the row and on everything above it', () => {
    const next = applyAction(treeFixture(), '6', 'add', true)
    assert.equal(byId(next, '6').actions.add, true)
    assert.equal(byId(next, '6').actions.view, true)
    assert.equal(byId(next, '5').actions.view, true, 'the Leave menu above it')
    assert.equal(byId(next, '1').actions.view, true, 'the People module above that')
  })

  it('taking View away takes the other actions and everything beneath it', () => {
    const granted = applyAction(treeFixture(), '3', 'edit', true)
    const next = applyAction(granted, '2', 'view', false)
    assert.deepEqual([2, 3, 4].map((id) => byId(next, String(id)).actions.view), [false, false, false])
    assert.equal(byId(next, '3').actions.edit, false)
    assert.equal(byId(next, '1').actions.view, true, 'the module above is left alone')
  })

  it('does not change the tree it is given', () => {
    const before = treeFixture()
    const snapshot = JSON.stringify(before)
    applyAction(before, '6', 'add', true)
    applyNodeAll(before, '2', false)
    applyModuleColumn(before, '1', 'view', false)
    assert.equal(JSON.stringify(before), snapshot)
  })

  it('"select all" on a row ticks its actions and gives View to its ancestors; "deselect all" clears the branch below', () => {
    const selected = applyNodeAll(treeFixture(), '6', true)
    assert.deepEqual(Object.values(byId(selected, '6').actions), [true, true, true, true, true, true])
    assert.equal(byId(selected, '5').actions.view, true)

    const cleared = applyNodeAll(treeFixture(), '2', false)
    assert.deepEqual([2, 3, 4].map((id) => byId(cleared, String(id)).actions.view), [false, false, false])
  })

  it('a module column ticks one action across the whole module, with View beneath it', () => {
    const next = applyModuleColumn(treeFixture(), '1', 'edit', true)
    assert.equal(isColumnChecked(next[0], 'edit'), true)
    assert.equal(isColumnChecked(next[0], 'view'), true)
    assert.equal(isColumnChecked(next[1], 'edit'), false, 'Sales is another module')
  })

  it('writes every row back as a payload row, in the order and with the keys the API reads', () => {
    const payload = toRightsPayload(treeFixture())
    assert.equal(payload.length, 19)
    assert.deepEqual(payload[0], { menu_id: 1, can_view: 1, can_add: 0, can_edit: 0, can_delete: 0, dashboard_right: 0, is_mobile: 0 })
    assert.deepEqual(Object.keys(payload[0]), ['menu_id', 'can_view', 'can_add', 'can_edit', 'can_delete', 'dashboard_right', 'is_mobile'])
    assert.deepEqual(payload.map((row) => row.menu_id), [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 20, 21, 30, 31, 32, 33, 34, 35, 36])
  })
})

describe('foldSearch', () => {
  it('lower-cases, collapses whitespace and trims, so two spellings of the same words compare equal', () => {
    assert.equal(foldSearch('  Daily   REGISTER\t'), 'daily register')
    assert.equal(foldSearch(''), '')
    assert.equal(foldSearch('   '), '')
  })
})

describe('filterTree', () => {
  it('returns the very same list for an empty or blank query', () => {
    const tree = treeFixture()
    assert.ok(filterTree(tree, '') === tree)
    assert.ok(filterTree(tree, '   ') === tree)
  })

  it('keeps a matching row with the menu and module it sits in, and drops what neither matches nor leads to a match', () => {
    const result = filterTree(treeFixture(), 'daily')
    assert.deepEqual(ids(result), ['1', '2', '3'], 'People > Attendance > Daily register, and not Monthly report, Leave or the other modules')
    assert.deepEqual(result[0].children.map((menu) => menu.label), ['Attendance'])
  })

  it('is case-insensitive and ignores extra whitespace in the query or the label', () => {
    assert.deepEqual(ids(filterTree(treeFixture(), 'DAILY   Register')), ['1', '2', '3'])
    assert.deepEqual(ids(filterTree(treeFixture(), 'daily register')), ['1', '2', '3'])
  })

  it('shows a module when its own label matches, with everything under it', () => {
    const result = filterTree(treeFixture(), 'attendance analytics')
    assert.deepEqual(ids(result), ['20', '21'], 'the Heatmap row does not contain the words, and is kept because it is under a match')
  })

  it('keeps whatever is under a matching menu too', () => {
    const result = filterTree(treeFixture(), 'attendance')
    assert.deepEqual(ids(result), ['1', '2', '3', '4', '20', '21'])
  })

  it('returns an empty list when nothing matches', () => {
    assert.deepEqual(filterTree(treeFixture(), 'payroll'), [])
  })

  it('leaves the input alone and hands back the original objects for whatever it keeps whole', () => {
    const tree = treeFixture()
    const snapshot = JSON.stringify(tree)
    const result = filterTree(tree, 'attendance')
    assert.equal(JSON.stringify(tree), snapshot)
    assert.ok(result[1] === tree[2], 'Attendance Analytics is kept whole: the same object')
    assert.ok(result[0] !== tree[0], 'People is pruned: a copy')
    assert.ok(result[0].children[0] === tree[0].children[0], 'and the Attendance branch inside it is kept whole')
  })

  it('counts the screens that are left, not the modules', () => {
    assert.equal(countScreenRows(filterTree(treeFixture(), 'daily')), 2, 'Attendance and Daily register')
    assert.equal(countScreenRows(filterTree(treeFixture(), 'attendance')), 4, 'Attendance, its two screens, and Heatmap')
    assert.equal(countScreenRows(filterTree(treeFixture(), 'payroll')), 0)
    assert.equal(countScreenRows(treeFixture()), 15, 'every row beneath a module, at any depth')
  })
})

describe('summarizeGrants and grantsNothing', () => {
  it('counts every menu row of the role, modules included, the way the server counts granted_screens', () => {
    assert.deepEqual(summarizeGrants(treeFixture()), { granted: 4, total: 19 })
    assert.deepEqual(summarizeGrants([]), { granted: 0, total: 0 })
  })

  it('follows an edit', () => {
    const next = applyAction(treeFixture(), '12', 'view', true)
    assert.deepEqual(summarizeGrants(next), { granted: 7, total: 19 }, 'Lead inbox, and View given to Leads and Sales above it')
  })

  it('says nothing is granted only when no row at all has View', () => {
    assert.equal(grantsNothing(treeFixture()), false)
    assert.equal(grantsNothing(toPermissionTree(emptyModulesFixture())), true)
    const onlyAModule = applyAction(toPermissionTree(emptyModulesFixture()), '10', 'view', true)
    assert.equal(grantsNothing(onlyAModule), false, 'a lone module row is still a View')
  })
})

describe('withFlagsFrom', () => {
  it('puts the rights of a tree onto the server answer, matched on id, and keeps everything else of it', () => {
    const original = modulesFixture()
    const edited = applyAction(treeFixture(), '6', 'add', true)
    const result = withFlagsFrom(original, edited)

    const apply = result[0].menus[1].submenus[0]
    assert.equal(apply.id, 6)
    assert.equal(apply.label, 'Apply for leave')
    assert.equal(apply.can_add, 1)
    assert.equal(apply.can_view, 1)
    assert.equal(apply.sort_order, 6)
    assert.equal(result[0].menus[1].can_view, 1, 'Leave was given View with it')
    assert.deepEqual(result.map((module) => module.label), ['People', 'Sales', 'Attendance Analytics', 'Signals'])
  })

  it('reads back into the tree it was made from', () => {
    const edited = applyModuleColumn(treeFixture(), '10', 'delete', true)
    assert.deepEqual(toPermissionTree(withFlagsFrom(modulesFixture(), edited)), edited)
  })

  it('leaves rows the tree does not know as they were, and does not change its input', () => {
    const original = modulesFixture()
    const snapshot = JSON.stringify(original)
    const partial = treeFixture().slice(0, 1)
    const result = withFlagsFrom(original, applyAction(partial, '6', 'view', true))
    assert.equal(JSON.stringify(original), snapshot)
    assert.equal(result[1].can_view, 0, 'Sales is not in the tree it was given')
    assert.equal(result[1].menus[0].submenus[0].can_view, 0)
  })
})

describe('role names', () => {
  it('trims a name and collapses every run of whitespace to one space, as the server stores it', () => {
    assert.equal(normalizeRoleName('  Sales   Director '), 'Sales Director')
    assert.equal(normalizeRoleName('Sales\t\nDirector'), 'Sales Director')
    assert.equal(normalizeRoleName('Sales  Director'), 'Sales Director', 'a non-breaking space is whitespace too')
    assert.equal(normalizeRoleName('   '), '')
    assert.equal(normalizeRoleName('Sales'), 'Sales')
  })

  it('keeps other scripts as they are', () => {
    assert.equal(normalizeRoleName('  વેચાણ   વડા '), 'વેચાણ વડા')
  })

  it('trims a description and leaves its inner spacing alone', () => {
    assert.equal(normalizeRoleDescription('  Runs   the team \n'), 'Runs   the team')
    assert.equal(normalizeRoleDescription(''), '')
  })
})

describe('what the screen says', () => {
  it('says how many people, in the singular too', () => {
    assert.equal(peopleLabel(0), '0 people')
    assert.equal(peopleLabel(1), '1 person')
    assert.equal(peopleLabel(12), '12 people')
  })

  it('gives the reason a role cannot be deleted, in the server\'s words, or null', () => {
    assert.equal(deleteBlockedReason({ protected: true, member_count: 0 }), 'This is a built-in role and cannot be deleted.')
    assert.equal(deleteBlockedReason({ protected: true, member_count: 5 }), 'This is a built-in role and cannot be deleted.', 'built-in wins')
    assert.equal(deleteBlockedReason({ protected: false, member_count: 1 }), '1 person still holds this role. Move them to another role first.')
    assert.equal(deleteBlockedReason({ protected: false, member_count: 4 }), '4 people still hold this role. Move them to another role first.')
    assert.equal(deleteBlockedReason({ protected: false, member_count: 0 }), null)
  })

  it('confirms a save, and says how many rows the server had to give View', () => {
    assert.equal(saveNoticeText(undefined), 'Saved')
    assert.equal(saveNoticeText(0), 'Saved')
    assert.equal(saveNoticeText(1), 'Saved. 1 row was given View because an action needs it.')
    assert.equal(saveNoticeText(3), 'Saved. 3 rows were given View because an action needs it.')
  })
})

/* ══════════════════════════════════════════════════════════════════════════
   A menu tree of any depth. The CRM branch of one organisation is four levels (module > menu > menu > four screens); the model once stopped at three, so
   those rows were neither shown nor sent, and a Save deleted the rights the role held on them.
   ══════════════════════════════════════════════════════════════════════════ */

/** The ids of every row of a server payload, at any depth. */
const payloadIds = (rows: Array<MenuRightsModuleNode | MenuRightsSubmenuNode>): number[] =>
  rows.flatMap((row) => [row.id, ...payloadIds([...((row as MenuRightsModuleNode).menus ?? []), ...(row.submenus ?? [])])])

const numerically = (a: number, b: number) => a - b

const FLAG_KEYS = ['can_view', 'can_add', 'can_edit', 'can_delete', 'dashboard_right', 'is_mobile'] as const

/** A payload with rows down to nine levels and a random right on every flag, from a seed (so a failure can be reproduced). */
function randomPayload(seed: number): MenuRightsModuleNode[] {
  let state = seed
  const below = (limit: number) => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state % limit
  }
  let lastId = 0
  const flags = () => Object.fromEntries(FLAG_KEYS.map((key) => [key, below(2)])) as Pick<MenuRightsSubmenuNode, (typeof FLAG_KEYS)[number]>
  const row = (id: number) => ({ id, label: `Row ${id}`, icon: null, access_link: null, page_type: null, sort_order: id, ...flags() })

  const screen = (depth: number): MenuRightsSubmenuNode => {
    const id = (lastId += 1)
    // Every row above the seventh level has something beneath it, so every tree is at least seven levels deep.
    const kids = depth >= 9 ? 0 : depth < 7 ? 1 + below(2) : below(2)
    return { ...row(id), submenus: Array.from({ length: kids }, () => screen(depth + 1)) }
  }

  return Array.from({ length: 1 + below(3) }, () => {
    const id = (lastId += 1)
    return { ...row(id), menus: Array.from({ length: 1 + below(2) }, () => screen(2) as MenuRightsMenuNode) }
  })
}

/** A row with the `submenus` the server sends on a leaf (an empty list) taken off, all the way down. */
function withoutEmptySubmenus<Row extends MenuRightsSubmenuNode>(row: Row): Row {
  const { submenus, ...rest } = row
  return (submenus && submenus.length > 0 ? { ...rest, submenus: submenus.map(withoutEmptySubmenus) } : rest) as Row
}

/** True when every action of every one of these rows is off. */
const allOff = (tree: PermissionNode[], ids: number[]) =>
  ids.every((id) => Object.values(byId(tree, String(id)).actions).every((on) => on === false))

describe('a menu tree of any depth', () => {
  it('numbers every row by its depth, down to the fourth level', () => {
    const levels = Object.fromEntries(flattenTree(treeFixture()).map((node) => [node.id, node.level]))
    assert.deepEqual([30, 31, 32, 33, 34, 35, 36].map((id) => levels[id]), [1, 2, 3, 4, 4, 4, 4])
    assert.deepEqual([1, 2, 3].map((id) => levels[id]), [1, 2, 3], 'the shallower branches are as they were')
  })

  it('puts every row of the payload into what a Save sends, and nothing else', () => {
    const modules = modulesFixture()
    const sent = toRightsPayload(toPermissionTree(modules)).map((row) => row.menu_id)
    assert.deepEqual([...sent].sort(numerically), payloadIds(modules).sort(numerically))
    for (const id of [33, 34, 35, 36]) assert.ok(sent.includes(id), `the fourth-level row ${id} is sent`)
  })

  it('does so for a tree of any shape and depth, keeping every right on every row', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const modules = randomPayload(seed)
      const tree = toPermissionTree(modules)
      const sent = toRightsPayload(tree)

      assert.deepEqual(sent.map((row) => row.menu_id).sort(numerically), payloadIds(modules).sort(numerically), `seed ${seed}: every row, once`)
      assert.ok(Math.max(...flattenTree(tree).map((node) => node.level)) >= 8, `seed ${seed}: the tree really is deep`)

      const sentById = new Map(sent.map((row) => [row.menu_id, row]))
      const walk = (rows: Array<MenuRightsModuleNode | MenuRightsSubmenuNode>) => {
        for (const row of rows) {
          for (const key of FLAG_KEYS) assert.equal(sentById.get(row.id)?.[key], row[key], `seed ${seed}: row ${row.id} ${key}`)
          walk([...((row as MenuRightsModuleNode).menus ?? []), ...(row.submenus ?? [])])
        }
      }
      walk(modules)
      assert.deepEqual(toPermissionTree(withFlagsFrom(modules, tree)), tree, `seed ${seed}: restamping the payload with its own tree changes nothing`)
    }
  })

  it('reads a leaf the same whether it has an empty `submenus` or none at all', () => {
    const withEmpty = modulesFixture()
    const without = withEmpty.map((module) => ({ ...withoutEmptySubmenus(module), menus: module.menus.map(withoutEmptySubmenus) }))
    assert.ok(!JSON.stringify(without).includes('"submenus":[]'), 'the stripped copy really has none')
    assert.deepEqual(toPermissionTree(without), toPermissionTree(withEmpty))
  })

  it('gives View to every row above a fourth-level row that is ticked, and to nothing beside it', () => {
    const next = applyAction(treeFixture(), '35', 'add', true)
    assert.deepEqual([35, 32, 31, 30].map((id) => byId(next, String(id)).actions.view), [true, true, true, true])
    assert.equal(byId(next, '35').actions.add, true)
    assert.deepEqual([33, 34, 36].map((id) => byId(next, String(id)).actions.view), [false, false, false], 'its siblings are left alone')
  })

  it('clears the whole branch, the fourth level included, when a row above it loses View', () => {
    const all = applyModuleColumn(treeFixture(), '30', 'edit', true)
    for (const id of [30, 31, 32, 33, 34, 35, 36]) assert.deepEqual([byId(all, String(id)).actions.view, byId(all, String(id)).actions.edit], [true, true], `row ${id} starts granted`)

    const underTheScreen = applyAction(all, '32', 'view', false)
    assert.ok(allOff(underTheScreen, [32, 33, 34, 35, 36]), 'Signal engine and the four screens under it')
    assert.deepEqual([byId(underTheScreen, '31').actions.view, byId(underTheScreen, '31').actions.edit], [true, true], 'the menu above is left alone')

    const underTheMenu = applyAction(all, '31', 'view', false)
    assert.ok(allOff(underTheMenu, [31, 32, 33, 34, 35, 36]))
    assert.equal(byId(underTheMenu, '30').actions.view, true)

    const underTheModule = applyAction(all, '30', 'view', false)
    assert.ok(allOff(underTheModule, [30, 31, 32, 33, 34, 35, 36]))

    assert.ok(allOff(applyNodeAll(all, '31', false), [31, 32, 33, 34, 35, 36]), '"Deselect all" on the menu reaches the fourth level too')
  })

  it('counts rows at every depth', () => {
    const signals = treeFixture()[3]
    assert.equal(countScreens(signals), 6, 'the menu, the screen under it, and the four under that')
    assert.equal(countGrantedScreens(signals), 0)

    const granted = applyAction(treeFixture(), '33', 'view', true)
    assert.equal(countGrantedScreens(granted[3]), 3, 'the menu, the screen, and the one ticked')
    assert.deepEqual(summarizeGrants(granted), { granted: 8, total: 19 }, 'those and the module row above them, with the 4 rows the role already held')
  })

  it('finds a fourth-level label, and shows the way down to it', () => {
    const tree = treeFixture()
    assert.deepEqual(ids(filterTree(tree, 'ingestion')), ['30', '31', '32', '34'])
    assert.equal(countScreenRows(filterTree(tree, 'ingestion')), 3, 'the menu, the screen, and the match')
    assert.deepEqual(ids(filterTree(tree, 'SALES   kit')), ['30', '31', '32', '36'])
    assert.equal(ids(filterTree(tree, 'signal')).length, 7, 'a module whose own name matches shows everything under it')
  })

  it('restamps fourth-level rows when a save is told to the cache', () => {
    const original = modulesFixture()
    const snapshot = JSON.stringify(original)
    const edited = applyAction(treeFixture(), '36', 'edit', true)
    const result = withFlagsFrom(original, edited)

    const salesKit = result[3].menus[0].submenus![0].submenus![3]
    assert.equal(salesKit.id, 36)
    assert.deepEqual([salesKit.can_edit, salesKit.can_view], [1, 1])
    assert.equal(salesKit.label, 'Sales kit')
    assert.equal(result[3].menus[0].submenus![0].can_view, 1, 'the screen above it was given View with it')
    assert.equal(JSON.stringify(original), snapshot, 'the payload it was given is left alone')
    assert.deepEqual(toPermissionTree(result), edited)
  })
})

describe('describeRolesFailure', () => {
  it('tells somebody who is refused (403) one plain sentence, whatever the server said, and offers no Retry', () => {
    const expected = 'You do not have access to Role and Permissions. Ask an administrator to give your role View on this screen.'
    assert.deepEqual(describeRolesFailure(403, 'Your role does not have View on Role & Permissions.'), { message: expected, canRetry: false })
    assert.deepEqual(describeRolesFailure(403), { message: expected, canRetry: false })
  })

  it('shows the server\'s own sentence, with no Retry, for the other answers that will not change', () => {
    assert.deepEqual(describeRolesFailure(401, 'Unauthenticated.'), { message: 'Unauthenticated.', canRetry: false })
    assert.deepEqual(describeRolesFailure(404, 'Profile not found'), { message: 'Profile not found', canRetry: false })
    assert.deepEqual(describeRolesFailure(422, 'The given data was invalid.'), { message: 'The given data was invalid.', canRetry: false })
    assert.equal(describeRolesFailure(404, '').message, 'Could not load roles')
  })

  it('offers Retry for a failure that could pass, with the server\'s sentence when there is one', () => {
    assert.deepEqual(describeRolesFailure(500, 'The roles service is down.'), { message: 'The roles service is down.', canRetry: true })
    assert.deepEqual(describeRolesFailure(503, '   '), { message: 'Could not load roles', canRetry: true })
    assert.deepEqual(describeRolesFailure(500, undefined), { message: 'Could not load roles', canRetry: true })
  })

  it('does not pass a browser\'s "Failed to fetch" off as the server\'s sentence', () => {
    assert.deepEqual(describeRolesFailure(null, 'Failed to fetch'), { message: 'Could not load roles', canRetry: true })
    assert.deepEqual(describeRolesFailure(null), { message: 'Could not load roles', canRetry: true })
  })
})
