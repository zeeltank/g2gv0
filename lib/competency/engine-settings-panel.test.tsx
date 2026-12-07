import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The three capability-engine switches on the Competency Framework screen (FO1d, 7 Dec 2026).
 *
 * A props-only panel, so the REAL component is rendered with the shapes the back end sends (`GET /competency/engine-settings`, `GET /competency/engine-settings/preview`). What is pinned:
 *  - every switch is OFF to start with and the panel says so; each switch carries a sentence of what it means and, beside it, how many requirement rows / people / competencies turning it on would change;
 *  - turning one ON asks first (a confirm step that repeats the numbers), Cancel changes nothing, and only the confirm sends - and only the key that moved;
 *  - turning one OFF is immediate;
 *  - the number of days: a bad entry cannot be saved, 0 turns it off straight away, a real number goes through the confirm step;
 *  - a person without edit rights sees the panel disabled, with the same numbers, and is told who can change them;
 *  - an older back end with no preview: the switches still show, without numbers and without guessing them.
 *
 * The numbers are live organisation 7's, as the preview command printed them on 5 Dec (393 empty passes; 837 rows on self-ratings only).
 */

afterEach(async () => {
  await disposeAll()
})

const OFF = { no_target_is_not_met: false, self_rating_is_unverified: false, stale_after_days: 0 }

const scenario = (key: string, rows: number, people: number, competencies: number) => ({
  label: key,
  switches: OFF,
  counts: { met: 0, gap: 0, unmeasured: 0, no_target: 0, unverified: 0, stale: 0 },
  changed: { rows, people, competencies },
})

const PREVIEW = {
  tenant: 7,
  today: '2026-12-07',
  stale_days: 180,
  current: OFF,
  facts: {
    people_active: 94, people_with_role: 94, requirement_rows: 1300, requirement_rows_without_target: 393, measured_pairs: 1300,
    self_only_pairs: 837, ratings_total: 12544, ratings_older_than_stale_days: 0, oldest_rating: '2026-09-30', newest_rating: '2026-10-05',
  },
  scenarios: {
    today: scenario('today', 0, 0, 0),
    no_target_is_not_met: scenario('no_target_is_not_met', 393, 90, 13),
    self_rating_is_unverified: scenario('self_rating_is_unverified', 657, 94, 17),
    stale_after_days: scenario('stale_after_days', 0, 0, 0),
    all: scenario('all', 1000, 94, 20),
  },
}

async function mountPanel(overrides: Record<string, unknown> = {}) {
  const k = await kit()
  const { EngineSettingsPanel } = await import('../../components/domain/competency/engine-settings-panel')
  const saved: Array<Record<string, unknown>> = []
  const previewed: number[] = []
  const props = {
    settings: OFF,
    canEdit: true,
    saving: false,
    preview: PREVIEW,
    message: null,
    error: null,
    onSave: (patch: Record<string, unknown>) => saved.push(patch),
    onPreviewDays: (days: number) => previewed.push(days),
    ...overrides,
  }
  await k.render(k.h(EngineSettingsPanel, props))
  await k.tick(10)
  return { k, saved, previewed }
}

const type = async (k: Awaited<ReturnType<typeof kit>>, input: HTMLElement, value: string) => {
  const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
  await k.act(async () => {
    set.call(input, value)
    input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

describe('the engine switches panel', () => {
  it('starts with every switch off, says what each does, and shows what turning it on would change', async () => {
    const { k } = await mountPanel()
    const text = k.bodyText()

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.equal(toggles.length, 2)
    assert.ok(toggles.every((t) => t.checked === false), 'both switches are off')
    assert.equal((k.one('[data-testid="engine-days-input"]') as HTMLInputElement).value, '0', 'and ratings never go stale')
    assert.match(k.one('[data-testid="engine-summary"]')?.textContent ?? '', /All three are off, so every capability screen says what it has always said/)

    assert.match(text, /A requirement with no target level is never met/)
    assert.match(text, /show "No target" instead of counting every person as meeting it/)
    assert.match(text, /A rating people give themselves is unverified/)
    assert.match(text, /A self-rating below the level still shows as a gap/, 'it says what the switch does NOT do (DEC23)')
    assert.match(text, /A rating older than this many days is stale/)

    assert.equal(k.one('[data-testid="engine-preview-no_target_is_not_met"]')?.textContent, 'Turning this on changes 393 requirement rows, 90 people and 13 competencies.')
    assert.equal(k.one('[data-testid="engine-preview-self_rating_is_unverified"]')?.textContent, 'Turning this on changes 657 requirement rows, 94 people and 17 competencies.')
    assert.match(k.one('[data-testid="engine-preview-stale_after_days"]')?.textContent ?? '', /Counted with 180 days\. Turning this on changes nothing today\./)
  })

  it('gives the focus back to the switch that opened the question when Escape closes it (TE4 d)', async () => {
    const { k } = await mountPanel()
    const [noTarget] = k.all('[role="switch"]') as HTMLInputElement[]
    noTarget.focus()
    await k.click(noTarget)
    await k.tick(30)
    assert.ok(k.one('[data-testid="engine-confirm"]'), 'the question is open')
    await k.press('Escape', k.one('[data-testid="engine-confirm"]')!)
    await k.tick(100)
    assert.ok(!k.one('[data-testid="engine-confirm"]'), 'Escape closed it')
    assert.equal(k.w.document.activeElement, noTarget, 'the focus is on the switch')
  })

  it('asks before turning a switch on, repeats the numbers, and sends only the switch that moved', async () => {
    const { k, saved } = await mountPanel()
    const [noTarget] = k.all('[role="switch"]') as HTMLInputElement[]

    await k.click(noTarget)
    await k.tick(10)
    assert.deepEqual(saved, [], 'asking is not saving')
    const dialog = k.bodyText()
    assert.match(dialog, /Turn on "A requirement with no target level is never met"\?/)
    assert.match(dialog, /Turning this on changes 393 requirement rows, 90 people and 13 competencies\./)
    assert.match(dialog, /you can turn it off again at any time/)

    await k.click(k.withText('Cancel')!)
    await k.tick(200)
    assert.deepEqual(saved, [], 'cancel saves nothing')

    await k.click(noTarget)
    await k.tick(10)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ no_target_is_not_met: true }], 'one key, and only after the confirm')
  })

  it('turns a switch off straight away, with no question', async () => {
    const { k, saved } = await mountPanel({ settings: { ...OFF, self_rating_is_unverified: true } })

    assert.match(k.one('[data-testid="engine-summary"]')?.textContent ?? '', /1 of 3 is on for this organisation/)
    assert.match(k.one('[data-testid="engine-preview-self_rating_is_unverified"]')?.textContent ?? '', /^This changes 657 requirement rows/, 'while it is on the sentence is in the present tense')

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    await k.click(toggles[1])
    assert.deepEqual(saved, [{ self_rating_is_unverified: false }])
    assert.equal(k.withText('Turn on'), null, 'no confirm for turning off')
  })

  it('takes a number of days: a bad entry cannot be saved, 0 turns it off at once, a real number is confirmed first', async () => {
    const { k, saved, previewed } = await mountPanel()
    const input = k.one('[data-testid="engine-days-input"]') as HTMLInputElement
    const save = k.one('[data-testid="engine-days-save"]') as HTMLButtonElement

    assert.equal(save.disabled, true, 'nothing changed yet')

    await type(k, input, 'abc')
    assert.ok(k.one('[data-testid="engine-days-invalid"]'), 'it says what is wrong')
    assert.equal(save.disabled, true)
    await type(k, input, '99999')
    assert.equal(save.disabled, true, 'beyond ten years')

    await type(k, input, '180')
    assert.equal(save.disabled, false)
    await k.click(save)
    await k.tick(10)
    assert.deepEqual(saved, [], 'a real number is confirmed first')
    assert.match(k.bodyText(), /Mark ratings older than 180 days as stale\?/)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ stale_after_days: 180 }])
    assert.deepEqual(previewed, [], 'the preview is only re-counted when the box loses focus')

    // 0 = never: off, immediately
    await disposeAll()
    const on = await mountPanel({ settings: { ...OFF, stale_after_days: 180 } })
    const box = on.k.one('[data-testid="engine-days-input"]') as HTMLInputElement
    assert.equal(box.value, '180')
    await type(on.k, box, '0')
    await on.k.click(on.k.one('[data-testid="engine-days-save"]') as HTMLElement)
    assert.deepEqual(on.saved, [{ stale_after_days: 0 }])
    assert.equal(on.k.withText('Turn on'), null)
  })

  it('shows a person who may only read the numbers, disabled, and says who can change them', async () => {
    const { k, saved } = await mountPanel({ canEdit: false })

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.ok(toggles.every((t) => t.disabled), 'disabled, not hidden')
    assert.equal((k.one('[data-testid="engine-days-input"]') as HTMLInputElement).disabled, true)
    assert.equal((k.one('[data-testid="engine-days-save"]') as HTMLButtonElement).disabled, true)
    assert.match(k.one('[data-testid="engine-read-only"]')?.textContent ?? '', /^Only an HR Manager or an administrator can change these\.$/)
    assert.match(k.bodyText(), /changes 393 requirement rows/, 'the numbers are still theirs to read')

    await k.click(toggles[0])
    assert.deepEqual(saved, [])
  })

  it('leaves the numbers out, and never guesses them, when the back end has no preview', async () => {
    const { k, saved } = await mountPanel({ preview: null })

    assert.equal(k.all('[data-testid^="engine-preview-"]').length, 0, 'no numbers at all')
    assert.equal((k.all('[role="switch"]') as HTMLInputElement[]).length, 2, 'the switches are still there')

    await k.click(k.all('[role="switch"]')[0])
    await k.tick(10)
    assert.match(k.bodyText(), /The numbers this would change could not be shown\./)
    await k.click(k.withText('Turn on')!)
    assert.deepEqual(saved, [{ no_target_is_not_met: true }])
  })

  it('shows the answer of the last save, good or bad, where the person is looking', async () => {
    const good = await mountPanel({ message: 'Saved.' })
    assert.match(good.k.bodyText(), /Saved\./)
    await disposeAll()

    const bad = await mountPanel({ error: 'You do not have permission to change this.' })
    assert.match(bad.k.bodyText(), /You do not have permission to change this\./)
  })
})
