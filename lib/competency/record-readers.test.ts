import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ROLES, type Role } from '@/types/role'
import { RECORD_READER_ROLES, readsEveryone, recordReadersGate } from './record-readers'

/**
 * QF22 / QF23 / QF24 - who reads everybody's development, certification and assessment-campaign records. The list mirrors App\Support\SubjectAuthority::RECORD_READERS on the server
 * (HR_ELEVATED + the two line-management roles); the screens use it to send an employee to My Capability instead of letting them meet a refusal.
 */
const SERVER_LIST = ['administrator', 'hr_manager', 'hr_executive', 'executive', 'auditor', 'reporting_manager', 'department_head']

describe('readsEveryone', () => {
  it('is the server\'s own list, role for role', () => {
    assert.deepEqual([...RECORD_READER_ROLES].sort(), [...SERVER_LIST].sort())
  })

  it('every role the platform defines has an answer', () => {
    for (const r of ROLES) {
      assert.equal(typeof readsEveryone(r.id), 'boolean', r.id)
    }
    const readers = ROLES.map((r) => r.id).filter((id) => readsEveryone(id))
    assert.deepEqual(readers.sort(), [...SERVER_LIST].sort())
  })

  it('an employee and a recruiter do not read everybody\'s records', () => {
    for (const role of ['employee', 'recruiter'] as Role[]) assert.equal(readsEveryone(role), false, role)
  })

  it('nobody signed in reads nothing', () => {
    assert.equal(readsEveryone(null), false)
    assert.equal(readsEveryone(undefined), false)
  })
})

/**
 * What a guarded screen does with the person looking at it: true = show it, false = tell them where their own page is, null = wait (show nothing, start nothing).
 * A reader never waits for the menu - the menu only matters for somebody who is about to be pointed at their own page, because until it has loaded every link resolves to the home page.
 */
describe('recordReadersGate', () => {
  it('waits while the session is not known, whatever the menu is doing', () => {
    assert.equal(recordReadersGate(null, false), null)
    assert.equal(recordReadersGate(undefined, false), null)
    assert.equal(recordReadersGate(null, true), null)
  })

  it('lets a reader straight in, even while the menu is still loading', () => {
    for (const role of SERVER_LIST as Role[]) {
      assert.equal(recordReadersGate(role, true), true, `${role} (menu loading)`)
      assert.equal(recordReadersGate(role, false), true, `${role} (menu loaded)`)
    }
  })

  it('makes everybody else wait for the menu, then refuses them', () => {
    for (const role of ['employee', 'recruiter'] as Role[]) {
      assert.equal(recordReadersGate(role, true), null, `${role} (menu loading)`)
      assert.equal(recordReadersGate(role, false), false, `${role} (menu loaded)`)
    }
  })

  it('agrees with readsEveryone for every role the platform defines once the menu has loaded', () => {
    for (const r of ROLES) {
      assert.equal(recordReadersGate(r.id, false), readsEveryone(r.id), r.id)
    }
  })
})
