import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { FINDING_TASK_ACCESS_LINK, NO_TASK_RIGHT_SENTENCE, mayCreateFromFinding } from './task-right'

/**
 * WHO IS OFFERED "CREATE TASK" ON THE "NEEDS YOUR ATTENTION" CARD (lib/intelligence-center/task-right.ts, 30 Dec 2026): Role and Permissions decides.
 * The server's word (`can_create`) wins whenever there is one; the menu the person already holds is the guess for when there is not.
 */

describe('the server has spoken', () => {
  it('a yes is a yes, whatever role the person signed in with and whatever their menu says', () => {
    for (const role of ['administrator', 'hr_manager', 'department_head', 'reporting_manager', 'executive', 'auditor', null, undefined]) {
      for (const sidebarAdd of [true, false]) assert.equal(mayCreateFromFinding({ serverSays: true, role, sidebarAdd }), true, `${String(role)} / menu ${sidebarAdd}`)
    }
  })

  it('a no is a no: not even an administrator or a menu with Add on the dashboard row changes it (the server switched its administrator bypass off, or the tick is gone)', () => {
    for (const role of ['administrator', 'hr_manager', null]) {
      for (const sidebarAdd of [true, false]) assert.equal(mayCreateFromFinding({ serverSays: false, role, sidebarAdd }), false, `${String(role)} / menu ${sidebarAdd}`)
    }
  })
})

describe('the server has not spoken (not answered yet, the question failed, or an older server)', () => {
  it('offers it to an administrator and to a role whose menu gives Add on the dashboard row, and to nobody else', () => {
    assert.equal(mayCreateFromFinding({ serverSays: null, role: 'administrator', sidebarAdd: false }), true)
    assert.equal(mayCreateFromFinding({ serverSays: null, role: 'hr_manager', sidebarAdd: true }), true)
    assert.equal(mayCreateFromFinding({ serverSays: null, role: 'hr_manager', sidebarAdd: false }), false)
    assert.equal(mayCreateFromFinding({ serverSays: null, role: 'department_head', sidebarAdd: false }), false)
    assert.equal(mayCreateFromFinding({ serverSays: null, role: null, sidebarAdd: false }), false)
    assert.equal(mayCreateFromFinding({ serverSays: null, role: undefined, sidebarAdd: false }), false)
  })

  it('does not take a role that merely sounds like an administrator for one', () => {
    for (const role of ['admin', 'Administrator', 'org_administrator', 'administrator ', '']) assert.equal(mayCreateFromFinding({ serverSays: null, role, sidebarAdd: false }), false, JSON.stringify(role))
  })
})

describe('what a person without the right is told', () => {
  it('names what they cannot do, the right to ask for, the screen it is on and where an administrator gives it', () => {
    assert.match(NO_TASK_RIGHT_SENTENCE, /cannot create tasks/)
    assert.match(NO_TASK_RIGHT_SENTENCE, /Add on Task Management Dashboard/)
    assert.match(NO_TASK_RIGHT_SENTENCE, /Role and Permissions/)
    assert.doesNotMatch(NO_TASK_RIGHT_SENTENCE, /can_add|menu_id|access_link|\/module\//, 'no field name, no path')
  })
})

describe('the address is the screen the dashboard really is', () => {
  const ROOT = join(__dirname, '..', '..')

  it('is the Task Management Dashboard row (210) of the content map, the screen whose Assign Task form the card opens', () => {
    const map = readFileSync(join(ROOT, 'hooks', 'content-map-m6.ts'), 'utf8')

    assert.ok(map.includes(`accessLink: '${FINDING_TASK_ACCESS_LINK}', menuId: '210'`), 'the content map routes this address to menu row 210')
  })

  it('is the very address the server asks Role and Permissions about, when the back end is checked out beside this tree', () => {
    const server = join(ROOT, '..', 'hp_erp', 'app', 'Services', 'TaskManagement', 'FindingTaskRight.php')
    if (!existsSync(server)) return

    assert.ok(readFileSync(server, 'utf8').includes(`ACCESS_LINK = '${FINDING_TASK_ACCESS_LINK}'`), 'FindingTaskRight::ACCESS_LINK')
  })
})
