import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * THE DEFAULT LEVEL OF EACH MEMBER OF A FRAMEWORK, SET ON THE FRAMEWORK STRUCTURE TAB (P1, 7 Dec 2026; owner decision 4).
 *
 * Each member competency of the selected framework gets a small level control: 1 to 5 with the level words, or "No default". Changes are drafts until "Save default levels" (one
 * `POST /competency/frameworks/{id}/items` per changed member, the route that has always carried `required_proficiency`); "Undo changes" puts every control back; nothing is sent by choosing
 * a level. A person who may not change it (a reporting manager, an employee) sees the same levels, disabled, with the read-only sentence. Pinned: POST THEN READ (what is sent is exactly the
 * changed members, "No default" is sent as an explicit null, and what the server answered is what the controls show afterwards); a refusal keeps the draft and shows the server's sentence; a save
 * that fails half way says how many went through and keeps the rest as drafts; the screen is told to reload only after a clean save.
 *
 * The REAL component is rendered with only the one service call replaced by a fake in the shape the back end answers.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const MEMBERS = [
  { competency_id: 11, name: 'Data literacy', code: 'DL', framework_target: 3 },
  { competency_id: 12, name: 'Storytelling', code: 'ST', framework_target: null },
  { competency_id: 13, name: 'Modelling', code: null, framework_target: 5 },
]

describe('the pure rules', () => {
  it('lists No default and the five levels with their words, and turns a choice back into a level', async () => {
    const { levelOptions, valueToLevel, levelToValue, NO_DEFAULT } = await import('./framework-default-levels')

    assert.deepEqual(levelOptions({ 1: 'Awareness', 2: 'Working Knowledge', 3: 'Applied Expertise', 4: 'Advanced Practice', 5: 'Strategic Leadership' }).map((o) => o.label), [
      'No default', '1 - Awareness', '2 - Working Knowledge', '3 - Applied Expertise', '4 - Advanced Practice', '5 - Strategic Leadership',
    ])
    assert.equal(levelOptions({})[3].label, '3 - Applied Expertise', 'an organisation with no words of its own gets the standard ones')
    assert.equal(levelOptions({ 3: 'Journeyman' })[3].label, '3 - Journeyman', 'and its own words win')
    assert.equal(valueToLevel(NO_DEFAULT), null)
    assert.equal(valueToLevel('4'), 4)
    assert.equal(valueToLevel('9'), null, 'anything that is not 1 to 5 is no level')
    assert.equal(levelToValue(null), NO_DEFAULT)
    assert.equal(levelToValue(2), '2')
  })

  it('lists exactly the members whose draft differs from what is saved', async () => {
    const { draftFrom, changedLevels } = await import('./framework-default-levels')
    const draft = draftFrom(MEMBERS)

    assert.deepEqual(draft, { 11: 3, 12: null, 13: 5 })
    assert.deepEqual(changedLevels(draft, draft), [], 'untouched: nothing to save')
    assert.deepEqual(changedLevels({ ...draft, 12: 2, 13: null }, draft), [{ competency_id: 12, level: 2 }, { competency_id: 13, level: null }])
    assert.deepEqual(changedLevels({ ...draft, 11: 3 }, draft), [], 'choosing the same level again is not a change')
  })
})

describe('the service call', () => {
  it('posts to the items route of the framework with the level ALWAYS present: a number, or an explicit null for "No default"', async () => {
    const { apiClient } = await import('../../services/core')
    const { frameworkDefaultLevelsService } = await import('../../services/competency/framework-default-levels')
    const calls: Array<{ url: string; body: Record<string, unknown> }> = []
    mock.method(apiClient, 'post', (async (url: string, body: Record<string, unknown>) => { calls.push({ url, body }); return { status: 1, message: 'ok', data: { id: 1 } } }) as never)
    const context = { token: 't', subInstituteId: '6', syear: '2026', userId: '28', organizationId: '6', orgType: 'x', profileId: '1' } as never

    await frameworkDefaultLevelsService.save(context, 77, 12, 4)
    await frameworkDefaultLevelsService.save(context, 77, 13, null)

    assert.equal(calls[0].url, '/competency/frameworks/77/items')
    assert.equal(calls[0].body.competency_id, 12)
    assert.equal(calls[0].body.required_proficiency, 4)
    assert.ok('required_proficiency' in calls[1].body, 'the key is sent even for "No default": leaving it out would keep the saved level')
    assert.equal(calls[1].body.required_proficiency, null)
    assert.equal(calls[1].body.competency_id, 13)
  })
})

type Sent = { frameworkId: number; competencyId: number; level: number | null }

async function mountLevels(role: string, opts: { fail?: (sent: Sent) => string | null; members?: typeof MEMBERS } = {}) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { frameworkDefaultLevelsService } = await import('../../services/competency/framework-default-levels')
  const { FrameworkDefaultLevels } = await import('../../components/domain/competency/framework-default-levels')

  const sent: Sent[] = []
  const reloads: string[] = []
  mock.method(frameworkDefaultLevelsService, 'save', (async (_context: unknown, frameworkId: number, competencyId: number, level: number | null) => {
    const call = { frameworkId, competencyId, level }
    const refusal = opts.fail?.(call) ?? null
    if (refusal) throw Object.assign(new Error(refusal), { status: 403 })
    sent.push(call)
    return { status: 1, message: 'Framework item saved successfully', data: { id: 1, competency_id: competencyId, required_proficiency: level } }
  }) as never)

  await k.render(
    k.h(
      AuthContext.Provider,
      { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never },
      k.h(FrameworkDefaultLevels, { frameworkId: 77, members: opts.members ?? MEMBERS, onSaved: () => reloads.push('reload') }),
    ),
  )
  await k.tick(30)
  return { k, sent, reloads }
}

const trigger = (k: Awaited<ReturnType<typeof kit>>, name: string) => k.one(`button[role="combobox"][aria-label="Default level for ${name}"]`) as HTMLButtonElement | null

async function choose(k: Awaited<ReturnType<typeof kit>>, name: string, label: string) {
  const t = trigger(k, name)
  assert.ok(t, `the control for ${name} exists`)
  await k.click(t)
  await k.tick(10)
  // the list of the control that was opened: a list that was just closed stays in the page for a moment, so options are looked up inside THIS control's own listbox
  const option = k.all(`[role="listbox"][aria-label="Default level for ${name}"] [role="option"]`).find((o) => (o.textContent ?? '').trim() === label)
  assert.ok(option, `"${label}" is offered`)
  await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await k.tick(10)
}

const saveButton = (k: Awaited<ReturnType<typeof kit>>) => k.one('[data-testid="default-levels-save"]') as HTMLButtonElement
const undoButton = (k: Awaited<ReturnType<typeof kit>>) => k.one('[data-testid="default-levels-undo"]') as HTMLButtonElement

describe('the default levels panel for somebody who may change them', () => {
  it('shows every member with its saved level and says "No default" for the one with none', async () => {
    const { k } = await mountLevels('hr_manager')

    assert.match(k.bodyText(), /Data literacy/)
    assert.match(trigger(k, 'Data literacy')?.textContent ?? '', /3 - Applied Expertise/)
    assert.match(trigger(k, 'Storytelling')?.textContent ?? '', /No default/)
    assert.match(trigger(k, 'Modelling')?.textContent ?? '', /5 - Strategic Leadership/)
    assert.equal(saveButton(k).disabled, true, 'nothing changed, nothing to save')
    assert.equal(undoButton(k).disabled, true)
  })

  it('sends nothing when a level is chosen, then saves exactly the members that changed, one explicit level each', async () => {
    const { k, sent, reloads } = await mountLevels('hr_manager')

    await choose(k, 'Storytelling', '2 - Working Knowledge')
    await choose(k, 'Modelling', 'No default')
    assert.deepEqual(sent, [], 'choosing is not saving')
    assert.equal(saveButton(k).disabled, false)
    assert.match(k.one('[data-testid="default-levels-summary"]')?.textContent ?? '', /2 changes? not saved yet/)

    await k.click(saveButton(k))
    await k.tick(30)

    assert.deepEqual(sent, [{ frameworkId: 77, competencyId: 12, level: 2 }, { frameworkId: 77, competencyId: 13, level: null }], 'only the two changed members; "No default" goes as null')
    assert.deepEqual(reloads, ['reload'], 'the screen is told to reload once, after the save')
    assert.match(trigger(k, 'Storytelling')?.textContent ?? '', /2 - Working Knowledge/, 'what was saved is what is shown')
    assert.match(trigger(k, 'Modelling')?.textContent ?? '', /No default/)
    assert.match(k.bodyText(), /Saved 2 default levels\./)
    assert.equal(saveButton(k).disabled, true, 'and there is nothing left to save')
  })

  it('undoes every change in one click and sends nothing', async () => {
    const { k, sent } = await mountLevels('hr_manager')

    await choose(k, 'Data literacy', '1 - Awareness')
    await choose(k, 'Storytelling', '4 - Advanced Practice')
    assert.match(trigger(k, 'Data literacy')?.textContent ?? '', /1 - Awareness/)

    await k.click(undoButton(k))
    await k.tick(10)

    assert.match(trigger(k, 'Data literacy')?.textContent ?? '', /3 - Applied Expertise/)
    assert.match(trigger(k, 'Storytelling')?.textContent ?? '', /No default/)
    assert.deepEqual(sent, [])
    assert.equal(saveButton(k).disabled, true)
  })

  it('keeps the draft and shows the server\'s own sentence when a save is refused', async () => {
    const { k, sent, reloads } = await mountLevels('hr_manager', { fail: () => 'Your role does not have add rights on Competency Framework. An administrator can grant them in Role & Permissions.' })

    await choose(k, 'Storytelling', '3 - Applied Expertise')
    await k.click(saveButton(k))
    await k.tick(30)

    assert.deepEqual(sent, [])
    assert.match(k.one('[data-testid="default-levels-error"]')?.textContent ?? '', /Your role does not have add rights on Competency Framework/)
    assert.match(trigger(k, 'Storytelling')?.textContent ?? '', /3 - Applied Expertise/, 'the draft is still there to try again')
    assert.equal(saveButton(k).disabled, false)
    assert.deepEqual(reloads, [], 'and the screen is not told anything was saved')
  })

  it('says how many went through when a save stops half way, and keeps the rest as drafts', async () => {
    const { k, sent, reloads } = await mountLevels('hr_manager', { fail: (s) => (s.competencyId === 13 ? 'That competency is not filed under this framework, so it cannot have a default level here.' : null) })

    await choose(k, 'Storytelling', '2 - Working Knowledge')
    await choose(k, 'Modelling', '4 - Advanced Practice')
    await k.click(saveButton(k))
    await k.tick(30)

    assert.deepEqual(sent, [{ frameworkId: 77, competencyId: 12, level: 2 }])
    assert.match(k.one('[data-testid="default-levels-error"]')?.textContent ?? '', /Saved 1 of 2 default levels\. .*not filed under this framework/)
    assert.match(k.one('[data-testid="default-levels-summary"]')?.textContent ?? '', /1 change not saved yet/, 'the one that failed is still a draft')
    assert.match(trigger(k, 'Modelling')?.textContent ?? '', /4 - Advanced Practice/)
    assert.deepEqual(reloads, ['reload'], 'something was saved, so the screen reloads to show it')
  })
})

describe('the default levels panel for somebody who may not', () => {
  for (const role of ['employee', 'reporting_manager', 'executive', 'auditor', 'department_head']) {
    it(`shows ${role} the levels disabled, with the read-only sentence and no Save`, async () => {
      const { k, sent } = await mountLevels(role)

      assert.match(trigger(k, 'Data literacy')?.textContent ?? '', /3 - Applied Expertise/, 'the levels are still shown')
      assert.equal(trigger(k, 'Data literacy')?.disabled, true)
      assert.equal(trigger(k, 'Storytelling')?.disabled, true)
      assert.match(k.one('[data-testid="default-levels-read-only"]')?.textContent ?? '', /Only an administrator or HR can change the default levels\./)
      assert.ok(!k.one('[data-testid="default-levels-save"]'), 'no Save button')
      assert.deepEqual(sent, [])
    })
  }

  it('draws nothing for a framework with no members', async () => {
    const { k } = await mountLevels('hr_manager', { members: [] })

    assert.ok(!k.one('[data-testid="default-levels"]'))
  })
})
