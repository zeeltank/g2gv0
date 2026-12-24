/**
 * THE NINE-BOX NAMES (24 Dec 2026, closure track FE-2, T-B22; contract C1 with the back end).
 *
 * The nine-box answer now gives every person a `name` (the first and last name from the organisation's own user table, or null when there is none). The grid's list of the people it
 * cannot place used to print "Employee 12" for anyone the Performance filters (the first 500 people) did not know. Pinned here, with the real grid mounted in the fake browser (only
 * `fetch` is replaced):
 *   - a person who has a name is printed by it;
 *   - a person whose name is null, empty or blank is printed "Employee {id}", as before;
 *   - the names the screen already knows from its filters still fill in for an older back end that sends no name;
 *   - two different people never print the same text, even when they share a name.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

const ROOT = join(__dirname, '..', '..')

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const BANDS = { performance: { low: 2.5, medium: 4 }, capability: { low: 2, medium: 3.5 } }

/** A person the grid cannot place (no capability measurement), which is who the list under the grid names. */
const person = (user_id: number, name: string | null | undefined, performance = 4) => ({
  user_id, ...(name === undefined ? {} : { name }), performance, capability: null, box: null, competencies_required: 3,
})

async function openGrid(employees: Array<Record<string, unknown>>, names: Record<string, string> = {}) {
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.endsWith('/competency/nine-box')) {
        return { status: 1, data: { employees, grid: {}, unplaced: employees.length, placed: 0, bands: BANDS } }
      }
      return undefined
    },
  })
  active = screen
  const { NineBoxGrid } = await import('../../components/domain/talent/performance/nine-box-grid')
  await screen.mount(screen.k.h(NineBoxGrid, { names }), 60)
  await settle(screen.k, 4)
  // The people the list names, one text each, without the sentence about their rating that follows the name.
  const listed = screen.k.all('li').map((item) => textOf(item).replace(/\s*—\s*performance.*$/, ''))
  return { screen, listed }
}

describe('the nine-box list names people', () => {
  it('prints the name the server sent', async () => {
    const { listed } = await openGrid([person(11, 'Asha Rao'), person(13, 'Dev Patel')])
    assert.deepEqual(listed, ['Asha Rao', 'Dev Patel'])
  })

  it('prints "Employee {id}" for a person with no name, as it always did', async () => {
    const { listed } = await openGrid([person(11, 'Asha Rao'), person(12, null), person(14, ''), person(15, '   '), person(16, undefined)])
    assert.deepEqual(listed, ['Asha Rao', 'Employee 12', 'Employee 14', 'Employee 15', 'Employee 16'])
  })

  it('never prints the word null or undefined for a person with no name', async () => {
    const { screen } = await openGrid([person(12, null), person(16, undefined)])
    assert.doesNotMatch(screen.k.bodyText(), /\bnull\b|\bundefined\b/)
  })

  it('still uses the name the screen knows from its filters when the server sent none (an older back end)', async () => {
    const { listed } = await openGrid([person(21, undefined), person(22, null), person(23, null)], { '21': 'Meera Shah', '22': 'Ravi Iyer' })
    assert.deepEqual(listed, ['Meera Shah', 'Ravi Iyer', 'Employee 23'])
  })

  it('prefers the server\'s name to the filters\' when both exist', async () => {
    const { listed } = await openGrid([person(31, 'Asha Rao')], { '31': 'Someone Else' })
    assert.deepEqual(listed, ['Asha Rao'])
  })

  it('never prints two different people alike: the same name is told apart, different names and fallbacks already differ', async () => {
    const { listed } = await openGrid([person(41, 'Asha Rao'), person(42, 'Asha Rao'), person(43, 'Dev Patel'), person(44, null), person(45, null)])
    assert.equal(new Set(listed).size, listed.length, `every line is its own: ${listed.join(' | ')}`)
    assert.ok(listed[0].startsWith('Asha Rao') && listed[1].startsWith('Asha Rao'), 'both are still called Asha Rao')
    assert.equal(listed[2], 'Dev Patel', 'a name that is alone is printed as it is')
  })
})

describe('the nine-box service types the name', () => {
  it('gives the employee element a name that may be null', () => {
    const source = readFileSync(join(ROOT, 'services/competency/nine-box.ts'), 'utf8')
    const element = /export interface NineBoxEmployee \{([\s\S]*?)\n\}/.exec(source)
    assert.ok(element, 'the employee element is typed')
    assert.match(element[1], /\bname\??:\s*string\s*\|\s*null\b/)
  })
})
