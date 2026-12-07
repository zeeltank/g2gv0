import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { pickedCompetencyName, unknownCompetencyLabel } from './picked-name'
import { ARCHIVE_EFFECT, ARCHIVE_UNDO, RESTORE_EFFECT } from './archive-wording'

/**
 * Archived competencies leave the pickers, and what was already picked keeps its name (QF2b).
 *
 * The one screen that needs front-end logic for this is the Task Competencies panel: it printed the name of a competency by looking it up in the PICKER list, so the moment
 * the picker stopped offering an archived competency, a task that still carried it would have shown "#3". The server's own mapping row names it, archived or not; the panel
 * now reads the name from there. The REAL panel is rendered; only the four service calls are mocked, with the exact shapes the back end sends.
 *
 * Dev tenant 6 holds no archived competency today (SELECT, 5 Dec 2026), so the archived one here is a made-up "Retired Practice" - the shape of the answer is the real one
 * (`competency_name` on every mapping row, `null` when the competency was deleted: JobroleTaskCompetencyMapController::tasks).
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const OFFERED = [
  { id: 1, code: 'STK', name: 'Stakeholder Management', type: null, criticality: null, status: 'active', items: [], unresolved_items: 0, archived: false },
  { id: 2, code: 'SSE', name: 'Secure Software Engineering', type: null, criticality: null, status: 'active', items: [], unresolved_items: 0, archived: false },
]

const TASKS = [
  {
    jobrole_task_id: 501, task: 'Plan the release', critical_work_function: null,
    competencies: [
      { map_id: 11, competency_id: 3, competency_name: 'Retired Practice' }, // archived: the picker list no longer holds it
      { map_id: 12, competency_id: 1, competency_name: 'Stakeholder Management' },
    ],
  },
  { jobrole_task_id: 502, task: 'Review a pull request', critical_work_function: null, competencies: [{ map_id: 13, competency_id: 99, competency_name: null }] }, // deleted: nobody can name it
]

async function mount() {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { taskCompetenciesService } = await import('../../services/competency/task-competencies')
  const { competencyDefinitionsService } = await import('../../services/competency/definitions')
  const { roleNeedsService } = await import('../../services/competency/role-needs')
  const { TaskCompetenciesPanel } = await import('../../components/domain/competency/task-competencies-panel')

  mock.method(taskCompetenciesService, 'roles', (async () => ({ status: 1, data: [{ jobrole: 'Full Stack Developer', task_count: 2, mine: true }] })) as never)
  mock.method(taskCompetenciesService, 'tasks', (async () => ({ status: 1, data: TASKS, counts: { tasks: 2, mapped: 2, unmapped: 0 }, empty_is_expected: false })) as never)
  const offered = mock.method(competencyDefinitionsService, 'list', (async () => ({ status: 1, message: 'ok', data: OFFERED })) as never)
  mock.method(roleNeedsService, 'forTask', (async () => ({ status: 1, data: null })) as never) // the read-only breakdown is not what is under test

  await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Admin', role: 'administrator' } } as never }, k.h(TaskCompetenciesPanel, null)))
  await k.tick(30)

  const choose = async (trigger: HTMLElement, optionStart: string) => {
    await k.click(trigger)
    await k.tick(10)
    const option = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim().startsWith(optionStart))
    assert.ok(option, `option "${optionStart}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(200) // the closed list stays in the page for 150 ms (its exit animation); wait it out so the next list is the only one
  }
  const openTask = async (title: string) => {
    const row = k.all('button[aria-expanded]').find((b) => (b.textContent ?? '').includes(title))
    assert.ok(row, `task "${title}" is listed`)
    await k.click(row)
    await k.tick(30)
  }
  const optionsOf = async (placeholder: string) => {
    const trigger = k.all('button[role="combobox"]').find((b) => (b.textContent ?? '').includes(placeholder))
    assert.ok(trigger, `the "${placeholder}" picker is shown`)
    await k.click(trigger)
    await k.tick(10)
    return k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())
  }

  await choose(k.all('button[role="combobox"]')[0], 'Full Stack Developer')

  return { k, offered, openTask, optionsOf }
}

describe('the Task Competencies panel and a competency that was archived after it was picked', () => {
  it('still prints the archived competency\'s name on the task that carries it, and does not offer it for a new choice', async () => {
    const { k, offered, openTask, optionsOf } = await mount()

    await openTask('Plan the release')
    const text = k.bodyText()
    assert.match(text, /Retired Practice/, 'the archived competency keeps its name where it was picked')
    assert.match(text, /Stakeholder Management/)
    assert.ok(!/#3\b/.test(text), 'never "#3"')
    assert.ok(!/undefined/.test(text), 'never "undefined"')

    const choices = await optionsOf('Add a competency')
    assert.deepEqual(choices, ['Secure Software Engineering'], 'only what is not already on the task and not archived is offered')

    assert.equal(offered.mock.callCount(), 1)
    assert.equal(offered.mock.calls[0].arguments[1], undefined, 'the picker asks for the default list, which the server keeps free of archived competencies')
  })

  it('says "Unknown competency (id 99)" for a link the server cannot name at all - never a blank, never "#99"', async () => {
    const { k, openTask } = await mount()

    await openTask('Review a pull request')

    const text = k.bodyText()
    assert.match(text, /Unknown competency \(id 99\)/)
    assert.ok(!/#99/.test(text))
  })
})

describe('the name of an already-picked competency', () => {
  it('comes from the picker list first, then from the mapping the server sent, then from the unknown label', () => {
    const offered = [{ id: 1, name: 'From the picker' }]
    const mapped = [{ competency_id: 1, competency_name: 'From the mapping' }, { competency_id: 3, competency_name: 'Retired Practice' }, { competency_id: 4, competency_name: null }, { competency_id: 5, competency_name: '   ' }]

    assert.equal(pickedCompetencyName(1, offered, mapped), 'From the picker')
    assert.equal(pickedCompetencyName(3, offered, mapped), 'Retired Practice', 'an archived one is not in the picker list')
    assert.equal(pickedCompetencyName(4, offered, mapped), unknownCompetencyLabel(4), 'a null name is not a name')
    assert.equal(pickedCompetencyName(5, offered, mapped), unknownCompetencyLabel(5), 'neither is a blank one')
    assert.equal(pickedCompetencyName(6, offered, mapped), 'Unknown competency (id 6)')
  })
})

describe('the archive and restore dialogs promise only what is true', () => {
  it('says what archive does today: not offered for a new choice, kept where used, still counted in gaps for now, restorable', () => {
    assert.match(ARCHIVE_EFFECT, /no longer be offered when someone picks a competency/)
    assert.match(ARCHIVE_EFFECT, /already uses it keeps it/)
    assert.match(ARCHIVE_EFFECT, /still counts in gap results for now/, 'the gap is not changed yet (FO11): the dialog must not say it is')
    assert.match(ARCHIVE_UNDO, /restore it at any time/)
    assert.match(ARCHIVE_UNDO, /review state is recorded/)
  })

  it('says what restore does: offered again, the earlier review state back, or Not submitted when none was recorded', () => {
    assert.match(RESTORE_EFFECT, /offered again when someone picks a competency/)
    assert.match(RESTORE_EFFECT, /before it was archived/)
    assert.match(RESTORE_EFFECT, /Not submitted if that was not recorded/)
  })

  it('no longer makes the two old promises that were false', () => {
    const all = [ARCHIVE_EFFECT, ARCHIVE_UNDO, RESTORE_EFFECT].join(' ')
    assert.ok(!/hidden from active use/i.test(all), 'archive never hid it from "active use"')
    assert.ok(!/reports/i.test(all), 'a restored competency never "appeared in reports again": it never left them')
    assert.ok(!/active library/i.test(all))
  })

  it('and the real screen asks through the archive question, which is built from exactly those sentences, and asks the list for archived rows (read from the source, like the other wiring tests)', () => {
    // UI-2 (7 Dec 2026): the question is the project's ConfirmDialog (lib/competency/library-ask-first-copy.ts builds its words from archive-wording.ts); the screen no longer renders the constants itself.
    const src = readFileSync(join(__dirname, '..', '..', 'components/domain/competency/cm-competency-library.tsx'), 'utf8').replace(/\r\n/g, '\n')
    const copy = readFileSync(join(__dirname, 'library-ask-first-copy.ts'), 'utf8').replace(/\r\n/g, '\n')
    for (const used of ['ARCHIVE_EFFECT', 'ARCHIVE_UNDO', 'RESTORE_EFFECT']) assert.ok(copy.includes(used), `the question is built from ${used}`)
    assert.ok(src.includes('archiveCompetencyQuestion('), 'the screen asks the archive question')
    assert.ok(!/hidden from active use|appear in pickers and reports again/.test(src + copy), 'the two old sentences are gone from the screen')
    assert.match(src, /include_archived: '1'/, 'the Library asks for archived competencies (the list hides them for every picker)')
  })
})
