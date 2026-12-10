import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * THE SKILL CATEGORIES DRAWER SHOWS ALL THREE LEVELS AND LETS A PERSON OPEN THEM (10 Dec 2026; owner: "level 1 has expand/collapse, level 2 has no option to expand and show level 3").
 *
 * Level 3 used to be drawn automatically under every level 2 row the moment level 1 was open, with nothing to open or close, so a person could not tell it was a level at all. Now a level 2 row that
 * HAS third level items carries its own arrow (a named button, aria-expanded, a 24px target with a focus ring) and the items are closed until it is used. A level 2 row without any carries no arrow.
 *
 * The fixture is shaped like tenant 6 (SELECT, 10 Dec: 113 of 129 skills carry a third level of their own that is not a copy of the sub-category): one sub-category with three third level
 * items, one with a single item, one with none, and a second category that reuses the sub-category name "Data analytics" - so a level 2 state keyed by the sub-category name alone would open both.
 * Tenant 7 is the other shape: 76 of 76 skills repeat the sub-category in the third column, the server hides every one of them, and the drawer has two levels (see the two level sentence below).
 */

afterEach(disposeAll)

const THREE_LEVELS = {
  type: 'skill', has_sub_level: true, has_micro_level: true,
  categories: [
    {
      category: 'Digital & Data Skills', total: 12,
      sub_categories: [
        {
          name: 'Data analytics', total: 6,
          micro_categories: [
            { name: 'Business and Project Management', total: 3 },
            { name: 'Development and Implementation', total: 2 },
            { name: 'Governance and Compliance', total: 1 },
          ],
        },
        { name: 'Security', total: 4, micro_categories: [{ name: 'Risk Controls', total: 4 }] },
        { name: 'Cloud', total: 2, micro_categories: [] },
      ],
    },
    {
      category: 'Leadership & Management Skills', total: 5,
      sub_categories: [{ name: 'Data analytics', total: 5, micro_categories: [{ name: 'Coaching', total: 5 }] }],
    },
  ],
}

/** Tenant 7: the flag is on, but every third level repeated its sub-category, so the server sent none. */
const TWO_LEVELS_FLAG_ON = {
  type: 'skill', has_sub_level: true, has_micro_level: true,
  categories: [
    { category: 'Engineering', total: 7, sub_categories: [{ name: 'Backend', total: 4, micro_categories: [] }, { name: 'Frontend', total: 3, micro_categories: [] }] },
  ],
}

/** An older server: no flag, no third level field at all. */
const TWO_LEVELS_OLD_SERVER = {
  type: 'skill', has_sub_level: true,
  categories: [{ category: 'Engineering', total: 7, sub_categories: [{ name: 'Backend', total: 4 }, { name: 'Frontend', total: 3 }] }],
}

async function mount(tree: unknown = THREE_LEVELS, configId: 'skill' | 'knowledge' = 'skill') {
  const k = await kit()
  const { TaxonomyManager } = await import('../../components/domain/competency/libraries/taxonomy-manager')
  const { SKILL_LIBRARY_CONFIG, tabConfig } = await import('../../components/domain/competency/libraries/library-config')
  const { Sheet, SheetContent } = await import('../../components/ui/sheet')
  const calls: unknown[][] = []
  const done = async () => ({ ok: true, message: 'ok' })
  const taxonomy = {
    tree, loading: false, error: null, saving: false, actionMessage: null, actionError: null, categories: [], subCategoriesOf: () => [],
    retry: () => {}, addNode: done, clearMessages: () => {},
    renameNode: async (...args: unknown[]) => { calls.push(['renameNode', ...args]); return { ok: true, message: 'ok' } },
    deleteNode: async (...args: unknown[]) => { calls.push(['deleteNode', ...args]); return { ok: true, message: 'ok' } },
  }
  const config = configId === 'skill' ? SKILL_LIBRARY_CONFIG : tabConfig('knowledge')
  await k.render(k.h(Sheet, { open: true }, k.h(SheetContent, { side: 'right' }, k.h(TaxonomyManager, { config, taxonomy: taxonomy as never, onClose: () => {} }))))
  await k.tick(10)

  const byLabel = (label: string) => k.all('button').find((b) => b.getAttribute('aria-label') === label)
  const must = (label: string) => {
    const button = byLabel(label)
    assert.ok(button, `a button named "${label}"`)
    return button
  }
  const thirdLevelLists = () => k.all('ul[aria-label^="Third level under"]')
  /** Every button that opens or closes a third level, by its name. */
  const levelThreeButtons = () => k.all('button').map((b) => b.getAttribute('aria-label') ?? '').filter((label) => /^(Show|Hide) \d+ micro categor(y|ies) under /.test(label))
  const type = async (selector: string, text: string) => {
    const input = k.one(selector) as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(input, text); input.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
  }
  const text = () => k.bodyText().replace(/\s+/g, ' ')
  return { k, calls, byLabel, must, thirdLevelLists, levelThreeButtons, type, text }
}

const TWO_LEVEL_SENTENCE = 'These skills have two levels. A third level shows here when skills carry their own third category.'

describe('the skill categories drawer: all three levels can be opened', () => {
  it('opens level 2 from level 1, and keeps level 3 closed until its own arrow is used', async () => {
    const { k, must, thirdLevelLists, levelThreeButtons, text } = await mount()
    assert.deepEqual(levelThreeButtons(), [], 'nothing of level 2 or 3 is on the page while level 1 is closed')

    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)
    assert.match(text(), /Data analytics/)
    assert.match(text(), /Security/)
    assert.match(text(), /Cloud/)
    assert.equal(must('Collapse Digital & Data Skills').getAttribute('aria-expanded'), 'true')
    assert.equal(thirdLevelLists().length, 0, 'level 3 is closed by default')
    assert.ok(!text().includes('Business and Project Management'), 'no third level name is shown yet')
    assert.equal(levelThreeButtons().length, 2, 'one arrow for each level 2 row that has a third level (Data analytics, Security), none for Cloud')
  })

  it('opens and closes level 3 from the level 2 row that has third level items: a named button, aria-expanded flips, the items and their counts appear and go', async () => {
    const { k, must, byLabel, thirdLevelLists, text } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)

    const open = must('Show 3 micro categories under Data analytics')
    assert.equal(open.tagName, 'BUTTON')
    assert.equal(open.getAttribute('type'), 'button')
    assert.equal(open.getAttribute('aria-expanded'), 'false')

    await k.click(open)
    await k.tick(10)
    const close = must('Hide 3 micro categories under Data analytics')
    assert.equal(close.getAttribute('aria-expanded'), 'true')
    assert.ok(!byLabel('Show 3 micro categories under Data analytics'), 'the same button now says Hide')
    const list = thirdLevelLists()
    assert.equal(list.length, 1, 'only the row that was opened shows its third level')
    assert.deepEqual(
      Array.from(list[0].querySelectorAll('li')).map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim()),
      ['Business and Project Management3', 'Development and Implementation2', 'Governance and Compliance1'],
      'every third level item, with its count, in the order the server sent them',
    )
    assert.ok(!text().includes('Risk Controls'), 'a sibling level 2 row stays closed')

    await k.click(close)
    await k.tick(10)
    assert.equal(thirdLevelLists().length, 0, 'closing it hides the items again')
    assert.equal(must('Show 3 micro categories under Data analytics').getAttribute('aria-expanded'), 'false')
  })

  it('says "1 micro category" in the singular', async () => {
    const { k, must } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)
    await k.click(must('Show 1 micro category under Security'))
    await k.tick(10)
    assert.ok(must('Hide 1 micro category under Security'))
    assert.match(k.one('ul[aria-label="Third level under Security"]')?.textContent ?? '', /Risk Controls/)
  })

  it('gives a level 2 row WITHOUT third level items no arrow at all, but keeps its place so the names line up', async () => {
    const { k, must, levelThreeButtons } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)

    assert.ok(!levelThreeButtons().some((label) => label.endsWith('under Cloud')), 'no Show/Hide for Cloud')
    // The row's own buttons are only Rename and Remove, and the arrow's width is held by a hidden spacer.
    const cloudRow = must('Rename Cloud').parentElement!
    assert.deepEqual(Array.from(cloudRow.querySelectorAll('button')).map((b) => b.getAttribute('aria-label')), ['Rename Cloud', 'Remove Cloud'])
    const first = cloudRow.firstElementChild as HTMLElement
    assert.equal(first.tagName, 'SPAN')
    assert.equal(first.getAttribute('aria-hidden'), 'true')
    assert.match(first.className, /\bsize-6\b/, 'the spacer is as wide as the arrow')
  })

  it('makes the level 2 arrow a 24px target with a visible focus ring, like the level 1 arrow', async () => {
    const { k, must } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)
    for (const arrow of [must('Collapse Digital & Data Skills'), must('Show 3 micro categories under Data analytics')]) {
      assert.match(arrow.className, /\bsize-6\b/, 'size-6 is 24px')
      assert.match(arrow.className, /focus-visible:ring-/, 'a focus ring shows for the keyboard')
      assert.equal(arrow.querySelectorAll('svg').length, 1, 'the arrow icon')
    }
  })

  it('keeps the open state of a level 2 row apart for two categories that reuse the same sub-category name', async () => {
    const { k, must, thirdLevelLists } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.click(must('Expand Leadership & Management Skills'))
    await k.tick(10)

    // "Data analytics" is a sub-category of both categories. Opening the first must not open the second.
    await k.click(must('Show 3 micro categories under Data analytics'))
    await k.tick(10)
    assert.equal(thirdLevelLists().length, 1)
    assert.ok(!(k.bodyText().includes('Coaching')), 'the other category\'s Data analytics is still closed')
    const second = must('Show 1 micro category under Data analytics')
    assert.equal(second.getAttribute('aria-expanded'), 'false')

    await k.click(second)
    await k.tick(10)
    assert.equal(thirdLevelLists().length, 2)
    assert.match(k.bodyText(), /Coaching/)
  })

  it('keeps level 3 open when level 1 is closed and opened again', async () => {
    const { k, must, thirdLevelLists } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.click(must('Show 3 micro categories under Data analytics'))
    await k.tick(10)
    await k.click(must('Collapse Digital & Data Skills'))
    await k.tick(10)
    assert.equal(thirdLevelLists().length, 0, 'nothing is drawn under a closed category')
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)
    assert.equal(thirdLevelLists().length, 1, 'the row that was open is still open')
  })

  it('keeps level 3 read-only: no Rename or Remove for a third level item', async () => {
    const { k, must } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.click(must('Show 3 micro categories under Data analytics'))
    await k.tick(10)
    const labels = k.all('button').map((b) => b.getAttribute('aria-label') ?? '')
    for (const name of ['Business and Project Management', 'Development and Implementation', 'Governance and Compliance']) {
      assert.ok(!labels.some((label) => label.includes(name)), `no button for the third level item "${name}"`)
    }
    assert.match(k.bodyText().replace(/\s+/g, ' '), /The third level is set on each skill, so it is shown here but changed by editing the skill\./)
  })

  it('still reaches the existing handlers: Rename and Remove on level 1 and on level 2', async () => {
    const { k, calls, must, type } = await mount()

    // Level 1 rename.
    await k.click(must('Rename Leadership & Management Skills'))
    await k.tick(10)
    await type('input', 'Leadership skills')
    await k.click(must('Save'))
    await k.tick(10)
    assert.deepEqual(calls.splice(0), [['renameNode', { category: 'Leadership skills', old_category: 'Leadership & Management Skills' }]])

    // Level 2 rename.
    await k.click(must('Expand Digital & Data Skills'))
    await k.tick(10)
    await k.click(must('Rename Security'))
    await k.tick(10)
    await type('input', 'Cyber security')
    await k.click(must('Save'))
    await k.tick(10)
    assert.deepEqual(calls.splice(0), [[
      'renameNode',
      { category: 'Digital & Data Skills', old_category: 'Digital & Data Skills', sub_category: 'Cyber security', old_sub_category: 'Security' },
    ]])

    // Level 2 remove (a sub-category that holds skills is a request the server answers in its own words, so there is no question first), and level 1 remove.
    await k.click(must('Remove Security'))
    await k.tick(10)
    assert.deepEqual(calls.splice(0), [['deleteNode', 'Digital & Data Skills', 'Security']])
    await k.click(must('Remove Digital & Data Skills'))
    await k.tick(10)
    assert.deepEqual(calls.splice(0), [['deleteNode', 'Digital & Data Skills']])
  })

  it('names every icon button, with level 3 open', async () => {
    const { k, must } = await mount()
    await k.click(must('Expand Digital & Data Skills'))
    await k.click(must('Expand Leadership & Management Skills'))
    for (const label of ['Show 3 micro categories under Data analytics', 'Show 1 micro category under Security', 'Show 1 micro category under Data analytics']) await k.click(must(label))
    await k.tick(10)
    const unnamed = k.all('button').filter((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === '')
    assert.deepEqual(unnamed.map((b) => b.outerHTML.slice(0, 100)), [])
  })
})

describe('the skill categories drawer: a library with two levels says so, once', () => {
  it('says it for tenant 7 (the flag is on, every third level repeated its sub-category and was left out), and draws no level 3 arrow', async () => {
    const { k, must, levelThreeButtons, thirdLevelLists, text } = await mount(TWO_LEVELS_FLAG_ON)
    assert.ok(text().includes(TWO_LEVEL_SENTENCE))
    assert.equal(text().split(TWO_LEVEL_SENTENCE).length - 1, 1, 'once, not once per category')
    await k.click(must('Expand Engineering'))
    await k.tick(10)
    assert.match(text(), /Backend/)
    assert.deepEqual(levelThreeButtons(), [])
    assert.equal(thirdLevelLists().length, 0)
    assert.ok(!text().includes('The third level is set on each skill'), 'no note about a third level that is not there')
    assert.ok(!text().includes('Open the arrow beside a sub-category'), 'the subtitle does not promise an arrow either')
  })

  it('says it for an older server that sends no third level at all', async () => {
    const { text, levelThreeButtons } = await mount(TWO_LEVELS_OLD_SERVER)
    assert.ok(text().includes(TWO_LEVEL_SENTENCE))
    assert.deepEqual(levelThreeButtons(), [])
  })

  it('is not said when a third level exists, and the subtitle then points at the arrow', async () => {
    const { text } = await mount()
    assert.ok(!text().includes('have two levels'))
    assert.ok(!text().includes('A third level shows here'))
    assert.match(text(), /Open the arrow beside a sub-category to see the third level under it\./)
  })

  it('is not said on another library (only skills have a third level), nor over an empty tree', async () => {
    const knowledge = await mount(TWO_LEVELS_OLD_SERVER, 'knowledge')
    assert.ok(!knowledge.text().includes('have two levels'))
    await disposeAll()
    const empty = await mount({ type: 'skill', has_sub_level: true, has_micro_level: true, categories: [] })
    assert.ok(!empty.text().includes('have two levels'))
    assert.match(empty.text(), /No categories yet/)
  })
})
