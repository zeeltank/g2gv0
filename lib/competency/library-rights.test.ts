import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ALL_ROLES, type Role } from '../../types/role'
import { competencyLibraryRights } from './library-rights'

/**
 * WHICH WRITE CONTROLS THE COMPETENCY LIBRARY SHOWS (UI-2, 7 Dec 2026; owner decision 3: hide what the server would refuse).
 *
 * Every write on the library (create, edit, clone, archive, import, submit for approval, file under a category, the two taxonomy managers) sits behind the matrix lock
 * `capgate:/module/capability-intelligence/competency-library@add|edit|delete` (routes/api.php, read 7 Dec 2026). The matrix is not sent to the browser, so the front end can only tell the
 * administrator and HR roles, exactly as the proficiency-levels editor on this same screen already does (`isHrAdmin`). The server stays the authority: a person the matrix lets write who is not
 * an HR role would not see the buttons, but is never refused anything that was shown. An unknown role gets nothing.
 */
const WRITERS: Role[] = ['administrator', 'hr_manager', 'hr_executive']

describe('the competency library', () => {
  it('lets the administrator and HR roles write, and shows everybody else the read-only library', () => {
    for (const role of ALL_ROLES) assert.equal(competencyLibraryRights(role).write, WRITERS.includes(role), role)
  })

  it('gives a missing or unknown role nothing', () => {
    for (const role of [null, undefined, 'visitor' as Role]) assert.deepEqual(competencyLibraryRights(role), { write: false })
  })
})
