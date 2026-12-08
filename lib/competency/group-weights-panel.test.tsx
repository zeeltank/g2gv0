import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The weight of each competency group and the role-fit switch on the Competency Framework screen (FO8, 7 Dec 2026).
 *
 * A props-only panel, so the REAL component is rendered with the shapes the back end sends (`GET /competency/group-weights`, `GET /competency/group-weights/preview`). What is pinned:
 *  - the switch is OFF to start with; every group is listed with its size and what it counts for; Not filed is listed without a box (it cannot be given a number);
 *  - typing a number shows at once what every group will count for and how the total is read - it never blocks on a total - and Save sends only the boxes that changed (a cleared box as null);
 *  - a box that is not a number from 0 to 100 says so and cannot be saved;
 *  - turning the switch ON asks first (a confirm step that repeats the numbers), Cancel changes nothing, only the confirm sends - and only the switch; turning it OFF is immediate;
 *  - a person without edit rights sees the panel disabled with the same numbers, and is told who can change them;
 *  - an older back end with no preview: no numbers beside the switch and nothing guessed; no groups yet: said plainly, nothing to save.
 */

afterEach(async () => {
  await disposeAll()
})

const group = (id: number, name: string, over: Record<string, unknown> = {}) => ({ id, name, categories: 1, competencies: 3, weight: null, share: 33.33, ...over })

const DATA = {
  available: true,
  settings: { role_fit_uses_weights: false },
  groups: [group(11, 'Behavioural', { competencies: 0 }), group(12, 'Technical')],
  not_filed: { competencies: 1, share: 33.33 },
  typed_total: 0,
}

const PREVIEW = {
  available: true, switch_on: false, groups: 2, people_in_scope: 3, people_checked: 3, roles_checked: 1, people_with_fit: 2, people_changed: 2,
  average_points: 6.2, largest_points: 10.7, limited: false, limit: 300,
}

async function mountPanel(overrides: Record<string, unknown> = {}) {
  const k = await kit()
  const { GroupWeightsPanel } = await import('../../components/domain/competency/group-weights-panel')
  const saved: Array<Record<string, unknown>> = []
  const props = {
    data: DATA,
    canEdit: true,
    saving: false,
    preview: PREVIEW,
    message: null,
    error: null,
    onSave: (patch: Record<string, unknown>) => saved.push(patch),
    ...overrides,
  }
  await k.render(k.h(GroupWeightsPanel, props))
  await k.tick(10)
  return { k, saved, GroupWeightsPanel, props }
}

const type = async (k: Awaited<ReturnType<typeof kit>>, input: HTMLElement, value: string) => {
  const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
  await k.act(async () => {
    set.call(input, value)
    input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

const text = (k: Awaited<ReturnType<typeof kit>>, testId: string) => k.one(`[data-testid="${testId}"]`)?.textContent ?? ''

describe('the group weights panel', () => {
  it('starts with the switch off, lists every group with what it counts for, and says what turning it on would change', async () => {
    const { k } = await mountPanel()
    const body = k.bodyText()

    const toggle = k.one('[data-testid="group-weights-switch"]') as HTMLInputElement
    assert.equal(toggle.checked, false)
    assert.equal(toggle.getAttribute('role'), 'switch')
    assert.match(body, /Weight by competency group/)
    assert.match(body, /The numbers are relative: there is no total to add up, we scale them to 100% for you\./)
    assert.match(body, /Role fit uses these weights/)
    assert.match(body, /When off, every requirement counts the same, as it always has\./)

    assert.match(text(k, 'group-weight-row-12'), /Technical/)
    assert.match(text(k, 'group-weight-row-12'), /3 competencies in 1 category/)
    assert.match(text(k, 'group-weight-row-11'), /No competencies yet/)
    assert.equal(text(k, 'group-weight-share-12'), 'Counts for 33.3%')
    assert.equal(text(k, 'group-weight-share-not-filed'), 'Counts for 33.3%')
    assert.match(text(k, 'group-weight-row-not-filed'), /1 competency with no group/)
    assert.equal(k.one('[data-testid="group-weight-row-not-filed"] input'), null, 'Not filed has no box: it cannot be given a number')
    assert.equal(text(k, 'group-weights-total'), 'No numbers yet, so every group counts the same.')
    assert.equal(text(k, 'group-weights-preview'), 'Turning this on changes the role fit of 2 of 2 people, by 6.2 points on average and by up to 10.7.')
    assert.equal(k.one('[data-testid="group-weights-on"]'), null)
  })

  it('shows what every group will count for as a number is typed, and Save sends only what changed', async () => {
    const { k, saved } = await mountPanel()
    const save = k.one('[data-testid="group-weights-save"]') as HTMLButtonElement
    assert.equal(save.disabled, true, 'nothing changed yet')

    await type(k, k.one('[data-testid="group-weight-input-12"]')!, '40')

    assert.equal(text(k, 'group-weight-share-12'), 'Counts for 33.3%', 'what is left (30 each) is below an equal share, so the equal share wins')
    assert.equal(text(k, 'group-weight-share-11'), 'Counts for 33.3%', 'a group with no number never counts for less than an equal share')
    assert.equal(text(k, 'group-weight-share-not-filed'), 'Counts for 33.3%')
    assert.equal(text(k, 'group-weights-total'), 'You typed 40 in total. The groups with no number count for 33.3% each (never less than an equal share) and your numbers are scaled into the rest.')
    assert.equal(save.disabled, false)
    assert.deepEqual(saved, [], 'typing is not saving')

    await k.click(save)
    assert.deepEqual(saved, [{ weights: [{ group_id: 12, weight: 40 }] }], 'only the box that changed')
  })

  it('never blocks on a total: numbers over 100 are scaled and the line says so', async () => {
    const { k } = await mountPanel()

    await type(k, k.one('[data-testid="group-weight-input-12"]')!, '60')
    await type(k, k.one('[data-testid="group-weight-input-11"]')!, '60')

    assert.equal(text(k, 'group-weight-share-12'), 'Counts for 33.3%')
    assert.equal(text(k, 'group-weight-share-11'), 'Counts for 33.3%')
    assert.equal(text(k, 'group-weight-share-not-filed'), 'Counts for 33.3%', 'Not filed never drops out of the score')
    assert.match(text(k, 'group-weights-total'), /You typed 120 in total\. The group with no number counts for 33\.3% \(never less than an equal share\) and your numbers are scaled into the rest\./)
    assert.equal((k.one('[data-testid="group-weights-save"]') as HTMLButtonElement).disabled, false, 'a total of 120 is not an error')
  })

  it('refuses a box that is not a number from 0 to 100, clears a box with null, and undoes changes', async () => {
    const withSaved = { ...DATA, groups: [group(11, 'Behavioural', { competencies: 0 }), group(12, 'Technical', { weight: 40, share: 40 })], typed_total: 40 }
    const { k, saved } = await mountPanel({ data: withSaved })
    const input = k.one('[data-testid="group-weight-input-12"]') as HTMLInputElement
    const save = k.one('[data-testid="group-weights-save"]') as HTMLButtonElement
    assert.equal(input.value, '40', 'the box starts from what is saved')

    await type(k, input, 'lots')
    assert.ok(k.one('[data-testid="group-weights-invalid"]'), 'it says what is wrong')
    assert.equal(save.disabled, true)
    await type(k, input, '150')
    assert.equal(save.disabled, true, 'beyond 100')

    await type(k, input, '')
    assert.equal(k.one('[data-testid="group-weights-invalid"]'), null, 'empty is a real choice: no number')
    await k.click(save)
    assert.deepEqual(saved, [{ weights: [{ group_id: 12, weight: null }] }], 'a cleared box is sent as null')

    await type(k, input, '55')
    await k.click(k.one('[data-testid="group-weights-reset"]')!)
    assert.equal(input.value, '40', 'undo goes back to what is saved')
  })

  it('follows the saved numbers after a save', async () => {
    const { k, props, GroupWeightsPanel } = await mountPanel()
    await type(k, k.one('[data-testid="group-weight-input-12"]')!, '25')

    // the back end answers with what it saved (the other group now holds 10, typed in another window)
    const answer = { ...DATA, groups: [group(11, 'Behavioural', { competencies: 0, weight: 10, share: 10 }), group(12, 'Technical', { weight: 25, share: 25 })], typed_total: 35 }
    await k.render(k.h(GroupWeightsPanel, { ...props, data: answer }))
    await k.tick(10)

    assert.equal((k.one('[data-testid="group-weight-input-12"]') as HTMLInputElement).value, '25')
    assert.equal((k.one('[data-testid="group-weight-input-11"]') as HTMLInputElement).value, '10', 'the boxes follow the saved numbers')
    assert.equal((k.one('[data-testid="group-weights-save"]') as HTMLButtonElement).disabled, true, 'nothing left to save')
  })

  it('asks before turning the switch on, repeats the numbers, and sends only the switch', async () => {
    const { k, saved } = await mountPanel()
    const toggle = k.one('[data-testid="group-weights-switch"]') as HTMLInputElement

    await k.click(toggle)
    await k.tick(10)
    assert.deepEqual(saved, [], 'asking is not saving')
    const dialog = k.bodyText()
    assert.match(dialog, /Turn on "Role fit uses these weights"\?/)
    assert.match(dialog, /Turning this on changes the role fit of 2 of 2 people/)
    assert.match(dialog, /No numbers are saved yet, so every group would count the same\./)
    assert.match(dialog, /you can turn it off again at any time/)

    await k.click(k.withText('Cancel')!)
    await k.tick(200)
    assert.deepEqual(saved, [], 'cancel saves nothing')

    await k.click(toggle)
    await k.tick(10)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ role_fit_uses_weights: true }], 'one key, and only after the confirm')
  })

  it('gives the focus back to the switch that opened the question when Escape closes it (TE4 d)', async () => {
    const { k } = await mountPanel()
    const toggle = k.one('[data-testid="group-weights-switch"]') as HTMLInputElement
    toggle.focus()
    await k.click(toggle)
    await k.tick(30)
    assert.ok(k.one('[data-testid="group-weights-confirm"]'), 'the question is open')
    await k.press('Escape', k.one('[data-testid="group-weights-confirm"]')!)
    await k.tick(100)
    assert.ok(!k.one('[data-testid="group-weights-confirm"]'), 'Escape closed it')
    assert.equal(k.w.document.activeElement, toggle, 'the focus is on the switch')
  })

  it('warns in the confirm step when there are numbers typed but not saved', async () => {
    const { k, saved } = await mountPanel()
    await type(k, k.one('[data-testid="group-weight-input-12"]')!, '40')

    await k.click(k.one('[data-testid="group-weights-switch"]')!)
    await k.tick(10)

    assert.match(k.bodyText(), /Numbers you typed but did not save are not part of this\./)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ role_fit_uses_weights: true }], 'the confirm sends the switch, not the unsaved boxes')
  })

  it('turns the switch off straight away, in the present tense, with no question', async () => {
    const { k, saved } = await mountPanel({ data: { ...DATA, settings: { role_fit_uses_weights: true } } })

    assert.match(text(k, 'group-weights-preview'), /^This changes the role fit of 2 of 2 people/)
    assert.match(text(k, 'group-weights-on'), /This is on: the overall role fit is a weighted average of the groups\./)

    await k.click(k.one('[data-testid="group-weights-switch"]')!)
    assert.deepEqual(saved, [{ role_fit_uses_weights: false }])
    assert.equal(k.withText('Turn on'), null, 'no confirm for turning off')
  })

  it('shows a person who may only read the numbers, disabled, and says who can change them', async () => {
    const { k, saved } = await mountPanel({ canEdit: false })

    assert.equal((k.one('[data-testid="group-weights-switch"]') as HTMLInputElement).disabled, true, 'disabled, not hidden')
    assert.equal((k.one('[data-testid="group-weight-input-12"]') as HTMLInputElement).disabled, true)
    assert.equal((k.one('[data-testid="group-weights-save"]') as HTMLButtonElement).disabled, true)
    assert.match(text(k, 'group-weights-read-only'), /^Only an HR Manager or an administrator can change these\.$/)
    assert.match(k.bodyText(), /changes the role fit of 2 of 2 people/, 'the numbers are still theirs to read')

    await k.click(k.one('[data-testid="group-weights-switch"]')!)
    assert.deepEqual(saved, [])
  })

  it('leaves the numbers out, and never guesses them, when the back end has no preview', async () => {
    const { k, saved } = await mountPanel({ preview: null })

    assert.equal(k.one('[data-testid="group-weights-preview"]'), null, 'no numbers at all')
    assert.ok(k.one('[data-testid="group-weights-switch"]'), 'the switch is still there')

    await k.click(k.one('[data-testid="group-weights-switch"]')!)
    await k.tick(10)
    assert.match(k.bodyText(), /The numbers this would change could not be shown\./)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ role_fit_uses_weights: true }])
  })

  it('says plainly when there are no groups yet, and offers nothing to save', async () => {
    const { k } = await mountPanel({ data: { ...DATA, groups: [], not_filed: { competencies: 4, share: 100 } } })

    assert.match(text(k, 'group-weights-empty'), /There are no competency groups yet\. Groups are created in the Competency Library\./)
    assert.equal(k.one('[data-testid="group-weights-save"]'), null)
    assert.equal(k.one('[data-testid="group-weights-total"]'), null)
  })

  it('shows the answer of the last save, good or bad, where the person is looking', async () => {
    const good = await mountPanel({ message: 'Saved.' })
    assert.match(good.k.bodyText(), /Saved\./)
    await disposeAll()

    const bad = await mountPanel({ error: 'Your role does not have edit rights on Competency Framework. An administrator can grant them in Role & Permissions.' })
    assert.match(bad.k.bodyText(), /does not have edit rights on Competency Framework/)
  })
})
