import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { NavModule, NavNode } from '@/lib/gtg-navigation'
import { legacyModuleIds, resolveLegacyModulePath } from './legacy-module-route'

/**
 * OLD BOOKMARKS OF MOVED MENU ROWS (S5, the database-driven LMS sidebar).
 *
 * The tree below is the LMS after `lms:restructure-sidebar`: Sessions & Calendar (82) and Certificates & Records (83) have moved from Training Operations (75)
 * to Learn (74). The bookmark `/module/4/75/82` was made when the parent was 75.
 */

const leaf = (id: string, label: string, accessLink: string | null, children: NavNode[] = []): NavNode => ({ id, label, accessLink, children })

const lms: NavModule = {
  id: '4',
  label: 'LMS',
  short: 'LMS',
  accessLink: '/module/lms',
  children: [
    leaf('74', 'Learn', '/module/lms/learning', [
      leaf('80', 'Overview', '/module/lms/learning/learning-dashboard'),
      leaf('82', 'Sessions & Calendar', '/module/lms/training-and-records/sessions-and-calendar'),
      leaf('83', 'Certificates & Records', '/module/lms/training-and-records/certifications-and-records'),
    ]),
    leaf('90', 'Team Learning', '/module/lms/team-learning', [leaf('91', 'Team Progress', '/module/lms/team-learning/team-progress')]),
    leaf('75', 'Training Operations', '/module/lms/training-and-records', [leaf('81', 'Assignments', '/module/lms/training-and-records/assignments')]),
    leaf('76', 'A group with no screen', null, [leaf('77', 'Hidden child', null)]),
  ],
}

const other: NavModule = { id: '3', label: 'Talent', short: 'Talent', accessLink: '/module/talent-management', children: [leaf('50', 'Compensation', '/module/talent-management/compensation')] }

const tree = [other, lms]

describe('which addresses are old numeric ones', () => {
  it('reads the ids of a numeric address, with or without a query, hash or trailing slash', () => {
    assert.deepEqual(legacyModuleIds('/module/4/75/82'), ['4', '75', '82'])
    assert.deepEqual(legacyModuleIds('/module/4/75'), ['4', '75'])
    assert.deepEqual(legacyModuleIds('/module/4'), ['4'])
    assert.deepEqual(legacyModuleIds('/module/4/75/82/?tab=2#x'), ['4', '75', '82'])
  })

  it('leaves every access-link address alone', () => {
    assert.equal(legacyModuleIds('/module/lms/training-and-records/sessions-and-calendar'), null)
    assert.equal(legacyModuleIds('/module/4/75/sessions'), null, 'a mixed address is not a numeric one')
    assert.equal(legacyModuleIds('/module/crm/marketing/leads'), null)
    assert.equal(legacyModuleIds('/dashboard'), null)
    assert.equal(legacyModuleIds('/module/4/75/82/99'), null)
  })
})

describe('resolving an old bookmark of a moved leaf', () => {
  it('finds Sessions & Calendar by its own id although the parent in the address is its old one', () => {
    const resolved = resolveLegacyModulePath('/module/4/75/82', tree)

    assert.deepEqual(resolved, {
      active: { moduleId: '4', menuId: '74', submenuId: '82' },
      accessLink: '/module/lms/training-and-records/sessions-and-calendar',
    })
  })

  it('accepts any parent id, and any module id: the row id is what names the screen', () => {
    const expected = resolveLegacyModulePath('/module/4/75/82', tree)

    assert.deepEqual(resolveLegacyModulePath('/module/4/74/82', tree), expected)
    assert.deepEqual(resolveLegacyModulePath('/module/4/1/82', tree), expected)
    assert.deepEqual(resolveLegacyModulePath('/module/9/9/82', tree), expected)
    assert.deepEqual(resolveLegacyModulePath('/module/4/82', tree), expected)
  })

  it('still resolves a leaf that did not move, and a row under a new group', () => {
    assert.equal(resolveLegacyModulePath('/module/4/75/81', tree)?.accessLink, '/module/lms/training-and-records/assignments')
    assert.deepEqual(resolveLegacyModulePath('/module/4/90/91', tree), {
      active: { moduleId: '4', menuId: '90', submenuId: '91' },
      accessLink: '/module/lms/team-learning/team-progress',
    })
  })

  it('finds a row in another module', () => {
    assert.equal(resolveLegacyModulePath('/module/3/50/50', tree)?.active.moduleId, '3')
  })
})

describe('what it refuses to resolve', () => {
  it('leaves a module-only address and a group row to the shell, as before: they never opened a screen of their own', () => {
    assert.equal(resolveLegacyModulePath('/module/4', tree), null)
    assert.equal(resolveLegacyModulePath('/module/4/74', tree), null, 'Learn is a group with children')
    assert.equal(resolveLegacyModulePath('/module/4/90', tree), null, 'Team Learning is a group with children')
  })

  it('gives nothing for a row the caller\'s tree does not hold (no right, or no such row), so no screen is revealed', () => {
    assert.equal(resolveLegacyModulePath('/module/4/75/999', tree), null)
    assert.equal(resolveLegacyModulePath('/module/4/75/82', [other]), null)
    assert.equal(resolveLegacyModulePath('/module/4/75/82', []), null)
  })

  it('gives nothing for a group row that has no screen', () => {
    assert.equal(resolveLegacyModulePath('/module/4/76', tree), null)
    assert.equal(resolveLegacyModulePath('/module/4/76/77', tree), null)
  })

  it('gives nothing for an address that is not numeric', () => {
    assert.equal(resolveLegacyModulePath('/module/lms/training-and-records/sessions-and-calendar', tree), null)
    assert.equal(resolveLegacyModulePath('/module/lms/team-learning/team-progress', tree), null)
  })
})
