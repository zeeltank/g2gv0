import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import {
  addToDraft,
  emptySentence,
  isDirty,
  levelWord,
  pendingSuggestions,
  pickerChoices,
  removeFromDraft,
  ruleSentence,
  setDraftLevel,
  toDraft,
  toPayload,
} from './competency-links'
import type { TaskCompetencyView } from '../../services/task/competency-links'

/**
 * "WHAT FINISHING THIS TASK SHOWS" - the task form's competency links (Track EV-C, 7 Dec 2026).
 *
 * Which KIND of check this is: pure-rule tests of the draft (the sync rule: a save always sends the COMPLETE list; a level is 1 to 4 or empty) plus rendered tests of the real
 * drawing component in a fake DOM. The hook and the network are NOT exercised here (they need a session): the lead's browser check covers the page; this covers the rule where the
 * button is drawn.
 */

afterEach(disposeAll)

const view = (over: Partial<TaskCompetencyView> = {}): TaskCompetencyView => ({
  task_id: 101,
  ready: true,
  can_edit: true,
  max_level: 4,
  links: [
    { competency_id: 5, name: 'Report writing', code: 'C5', level: 3, origin: 'manual', usable: true },
    { competency_id: 6, name: 'Planning', code: null, level: null, origin: 'duty', usable: true },
  ],
  suggestions: [{ competency_id: 8, name: 'Negotiation', code: null }],
  available: [{ id: 5, name: 'Report writing', code: 'C5' }, { id: 9, name: 'Budgeting', code: 'C9' }],
  rule: { task_moves_level: false, min_verified: 3, window_days: 180 },
  ...over,
})

describe('the draft', () => {
  it('starts as what the server holds and sends the COMPLETE list, because a save removes whatever is left out', () => {
    const draft = toDraft(view())
    assert.deepEqual(toPayload(draft), [{ competency_id: 5, level: 3 }, { competency_id: 6, level: null }])
    assert.equal(isDirty(view(), draft), false)
  })

  it('is dirty when a competency or a level changed, and not when only the order did', () => {
    const v = view()
    assert.equal(isDirty(v, setDraftLevel(toDraft(v), 5, 4)), true)
    assert.equal(isDirty(v, removeFromDraft(toDraft(v), 6)), true)
    assert.equal(isDirty(v, addToDraft(toDraft(v), { id: 9, name: 'Budgeting', code: 'C9' })), true)
    assert.equal(isDirty(v, [...toDraft(v)].reverse()), false)
    assert.equal(isDirty(null, []), false)
  })

  it('never holds a competency twice and adds one with no level', () => {
    const draft = addToDraft(toDraft(view()), { id: 9, name: 'Budgeting', code: 'C9' })
    assert.equal(draft.length, 3)
    assert.equal(draft[2].level, null)
    assert.equal(draft[2].origin, 'manual')
    assert.equal(addToDraft(draft, { id: 9, name: 'Budgeting', code: 'C9' }).length, 3)
    assert.equal(addToDraft(draft, { competency_id: 5, name: 'Report writing', code: 'C5' }).length, 3, 'a suggestion already held is not added')
  })

  it('accepts a level of 1 to 4 and treats anything else as no level - level 5 does not exist on this form', () => {
    const draft = toDraft(view())
    for (const ok of [1, 2, 3, 4]) assert.equal(setDraftLevel(draft, 6, ok).find((l) => l.competency_id === 6)?.level, ok)
    for (const bad of [5, 0, -1, 2.5, null]) assert.equal(setDraftLevel(draft, 6, bad as number | null).find((l) => l.competency_id === 6)?.level, null, String(bad))
  })

  it('offers the picker only what is not already in the draft, and the duty only what the draft does not hold', () => {
    const v = view()
    assert.deepEqual(pickerChoices(v, toDraft(v)).map((c) => c.id), [9])
    assert.deepEqual(pendingSuggestions(v, toDraft(v)).map((s) => s.competency_id), [8])
    assert.deepEqual(pendingSuggestions(v, addToDraft(toDraft(v), { competency_id: 8, name: 'Negotiation', code: null })).map((s) => s.competency_id), [])
  })
})

describe('the words', () => {
  it('names the levels and never says Expert for a task', () => {
    assert.equal(levelWord(null), 'No level')
    assert.equal(levelWord(3), '3 - Applied Expertise')
    assert.equal(levelWord(4), '4 - Advanced Practice')
  })

  it('names a level with the organisation\'s own word, and the default set when it has none', () => {
    const own = { 1: 'Novice', 2: 'Apprentice', 3: 'Practitioner', 4: 'Senior', 5: 'Principal' }
    assert.equal(levelWord(3, own), '3 - Practitioner')
    assert.equal(levelWord(4, own), '4 - Senior')
    assert.equal(levelWord(null, own), 'No level')
    assert.equal(levelWord(4, {}), '4 - Advanced Practice', 'a level the organisation has not named has the default word')
    assert.equal(levelWord(4, { 4: '' }), '4 - Advanced Practice', 'and so has one whose word is empty')
  })

  it('says the highest level a task can reach in the organisation\'s own word', () => {
    const rule = { task_moves_level: true, min_verified: 3, window_days: 180 }
    assert.match(ruleSentence(rule, { 4: 'Senior' }), /their level can rise to the highest level set here, never above Senior\. It never lowers a level/)
    assert.match(ruleSentence(rule, {}), /never above Advanced Practice\./, 'no word of its own: the default word')
    assert.match(ruleSentence(rule, { 4: '' }), /never above Advanced Practice\./)
    assert.match(ruleSentence(rule), /never above Advanced Practice\./, 'no words given at all: the default set')
    assert.doesNotMatch(ruleSentence({ ...rule, task_moves_level: false }, { 4: 'Senior' }), /Senior/, 'a rule that is off names no level')
    assert.doesNotMatch(ruleSentence(rule, { 4: 'Senior', 5: 'Principal' }), /Principal/, 'level 5 is not named: a task never reaches it')
  })

  it('says a task changes no level while the rule is off, and says exactly when it can once it is on', () => {
    const off = ruleSentence({ task_moves_level: false, min_verified: 3, window_days: 180 })
    assert.match(off, /does not change anyone's level/)
    assert.doesNotMatch(off, /rise/)
    const on = ruleSentence({ task_moves_level: true, min_verified: 3, window_days: 180 })
    assert.match(on, /3 verified tasks for a competency within 180 days/)
    assert.match(on, /never above Advanced Practice\./)
    assert.match(on, /never lowers a level or replaces a rating a person set/)
    assert.match(ruleSentence({ task_moves_level: true, min_verified: 1, window_days: 30 }), /1 verified task for a competency within 30 days/)
    assert.match(emptySentence(true), /Add one below/)
    assert.doesNotMatch(emptySentence(false), /Add one/)
  })
})

describe('the drawing', () => {
  async function draw(v: TaskCompetencyView | null, extra: Record<string, unknown> = {}) {
    const k = await kit()
    const { TaskEvidenceLinksView } = await import('../../components/domain/task/task-evidence-links-view')
    const calls: Array<[string, ...unknown[]]> = []
    const draft = v ? toDraft(v) : []
    await k.render(k.h(TaskEvidenceLinksView, {
      loading: false, view: v, draft, dirty: false, saving: false, error: null, choices: v ? pickerChoices(v, draft) : [], suggestions: v ? pendingSuggestions(v, draft) : [],
      onAdd: (c: unknown) => calls.push(['add', c]), onRemove: (id: number) => calls.push(['remove', id]), onLevel: (id: number, level: number | null) => calls.push(['level', id, level]),
      onSave: () => calls.push(['save']), onUndo: () => calls.push(['undo']), onReload: () => calls.push(['reload']), ...extra,
    }))
    return { k, calls }
  }

  it('shows each link with its level control, the rule sentence and Save / Undo for somebody who can edit', async () => {
    const { k, calls } = await draw(view())
    const text = k.bodyText()
    assert.match(text, /Report writing/)
    assert.match(text, /From the duty/)
    assert.match(text, /does not change anyone's level/)
    const group = k.one('[role="radiogroup"][aria-label="Level for Report writing"]')
    assert.ok(group, 'a level control for the linked competency')
    const on = Array.from(group!.querySelectorAll('[role="radio"]')).filter((b) => b.getAttribute('aria-checked') === 'true')
    assert.equal(on.length, 1)
    assert.equal(on[0].textContent?.trim(), '3')
    assert.equal(group!.querySelectorAll('[role="radio"]').length, 5, 'None and 1 to 4: no level 5')
    assert.ok(k.withText('Save')?.hasAttribute('disabled'), 'nothing to save yet')

    await k.click(Array.from(group!.querySelectorAll('[role="radio"]')).find((b) => b.textContent?.trim() === '4') as Element)
    assert.deepEqual(calls, [['level', 5, 4]])
  })

  it('removes a link and adds a duty suggestion only through the buttons, naming which', async () => {
    const { k, calls } = await draw(view())
    await k.click(k.one('button[aria-label="Remove Planning"]')!)
    await k.click(k.one('button[aria-label="Add Negotiation"]')!)
    assert.deepEqual(calls, [['remove', 6], ['add', { competency_id: 8, name: 'Negotiation', code: null }]])
  })

  it('enables Save and Undo only when something changed, and says so', async () => {
    const { k, calls } = await draw(view(), { dirty: true })
    assert.ok(!k.withText('Save')!.hasAttribute('disabled'))
    assert.match(k.bodyText(), /changes that are not saved yet/)
    await k.click(k.withText('Save')!)
    await k.click(k.withText('Undo')!)
    assert.deepEqual(calls, [['save'], ['undo']])
  })

  it('draws the levels in the organisation\'s own words: the rule, the tooltips of the level buttons and the read-only level', async () => {
    const own = { 1: 'Novice', 2: 'Apprentice', 3: 'Practitioner', 4: 'Senior', 5: 'Principal' }
    const edit = await draw(view({ rule: { task_moves_level: true, min_verified: 3, window_days: 180 } }), { levelNames: own })
    assert.match(edit.k.bodyText(), /never above Senior\./)
    const group = edit.k.one('[role="radiogroup"][aria-label="Level for Report writing"]')
    assert.deepEqual(
      Array.from(group!.querySelectorAll('[role="radio"]')).map((b) => b.getAttribute('title')),
      ['No level', '1 - Novice', '2 - Apprentice', '3 - Practitioner', '4 - Senior'],
      'five buttons and no level 5',
    )
    await disposeAll()

    const readOnly = await draw(view({ can_edit: false, suggestions: [] }), { levelNames: own })
    assert.match(readOnly.k.bodyText(), /3 - Practitioner/)
    assert.doesNotMatch(readOnly.k.bodyText(), /Applied Expertise/)
    await disposeAll()

    const plain = await draw(view({ rule: { task_moves_level: true, min_verified: 3, window_days: 180 } }))
    assert.match(plain.k.bodyText(), /never above Advanced Practice\./, 'no words given: the default set')
  })

  it('is read-only for a person who cannot edit: the levels are words, and there is no control, picker or Save', async () => {
    const { k } = await draw(view({ can_edit: false, suggestions: [] }))
    assert.ok(!k.one('[role="radiogroup"]'), 'no level control')
    assert.ok(!k.withText('Save'))
    assert.ok(!k.withText('Remove', 'button'))
    assert.match(k.bodyText(), /3 - Applied Expertise/)
    assert.match(k.bodyText(), /Only the person who assigned this task, or a manager, can change this/)
  })

  it('says an archived competency is archived, and a task with no link says finishing it records no evidence', async () => {
    const archived = await draw(view({ links: [{ competency_id: 5, name: 'Old skill', code: null, level: 2, origin: 'manual', usable: false }] }))
    assert.match(archived.k.bodyText(), /Archived or not approved/)
    await disposeAll()
    const empty = await draw(view({ links: [], suggestions: [] }))
    assert.match(empty.k.bodyText(), /finishing this task records no evidence/)
  })

  it('tells an older server\'s answer from a real one: not ready says so, a failed load can be retried, a load shows a skeleton', async () => {
    const notReady = await draw(view({ ready: false }))
    assert.match(notReady.k.bodyText(), /not available on this server yet/)
    await disposeAll()

    const failed = await draw(null, { error: 'Task not found.' })
    assert.match(failed.k.bodyText(), /Task not found/)
    await failed.k.click(failed.k.withText('Try again')!)
    assert.deepEqual(failed.calls, [['reload']])
    await disposeAll()

    const loading = await draw(null, { loading: true })
    assert.ok(!loading.k.withText('Try again'), 'no retry while it is loading')
  })
})
