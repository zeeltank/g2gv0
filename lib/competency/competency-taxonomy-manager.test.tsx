import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { TaxonomyGroup } from '../../services/competency/competency-taxonomy'

/**
 * The Competency Taxonomy manager, rendered for real (FO2, 5 Dec 2026; decisions DEC5 = A and DEC16 = A): a two-level tree - group, then category - opened from the Competency Library.
 *
 * Pinned, with the real tenant-6 shape (live: Technical 22 and Functional 6, two competencies with no category) and tenant 1's (199 "migrated" competencies with no category):
 *  - the tree shows each group with its categories and how many competencies are filed under them, and one sentence says how many still need a category, with a button that goes to that queue;
 *  - adding a group or a category sends the cleaned name, and an empty name is refused on the spot without asking the server;
 *  - only an EMPTY group or category can be removed (the button says why it cannot be), and removing sends that node's id;
 *  - a name can be changed in place; whatever the server refuses is shown in its own words and can be dismissed;
 *  - while the taxonomy is not set up the manager says so plainly instead of showing an empty tree that looks like an organisation with nothing in it.
 */

afterEach(disposeAll)

const TENANT6: TaxonomyGroup[] = [
  { id: 1, name: 'Functional', competencies: 6, categories: [{ id: 11, name: 'General', competencies: 6 }] },
  { id: 2, name: 'Leadership', competencies: 0, categories: [] },
  { id: 3, name: 'Technical', competencies: 22, categories: [{ id: 31, name: 'General', competencies: 22 }, { id: 32, name: 'Unused', competencies: 0 }] },
]

type Call = [string, ...unknown[]]

async function mount(over: Record<string, unknown> = {}) {
  const k = await kit()
  const { CompetencyTaxonomyManager } = await import('../../components/domain/competency/competency-taxonomy-manager')
  const { Sheet, SheetContent } = await import('../../components/ui/sheet')
  const calls: Call[] = []
  const ok = (name: string) => async (...args: unknown[]) => { calls.push([name, ...args]); return { ok: true, message: 'Saved.' } }
  const taxonomy = {
    loading: false,
    available: true,
    groups: TENANT6,
    needsCategory: 2,
    competenciesTotal: 30,
    error: null,
    saving: false,
    actionMessage: null,
    actionError: null,
    retry: () => { calls.push(['retry']) },
    addGroup: ok('addGroup'),
    addCategory: ok('addCategory'),
    update: ok('update'),
    remove: ok('remove'),
    clearMessages: () => { calls.push(['clearMessages']) },
    ...over,
  }
  const view = k.h(CompetencyTaxonomyManager, {
    taxonomy,
    onShowQueue: () => { calls.push(['showQueue']) },
    onClose: () => { calls.push(['close']) },
  })
  await k.render(k.h(Sheet, { open: true }, k.h(SheetContent, { side: 'right' }, view)))
  await k.tick(10)

  const button = (label: string) => k.one(`button[aria-label="${label}"]`) as HTMLButtonElement | null
  const type = async (selector: string, text: string) => {
    const el = k.one(selector) as HTMLInputElement | null
    assert.ok(el, `${selector} exists`)
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(5)
  }
  const press = async (text: string) => {
    const el = k.withText(text)
    assert.ok(el, `the "${text}" button exists`)
    await k.click(el)
    await k.tick(10)
  }
  return { k, calls, button, type, press }
}

describe('the tree', () => {
  it('shows each group with its categories and counts, and one sentence about the competencies that still need a category', async () => {
    const { k } = await mount()
    const text = k.bodyText()

    for (const name of ['Functional', 'Leadership', 'Technical']) assert.match(text, new RegExp(name))
    assert.equal(k.all('[data-testid="taxonomy-group"]').length, 3)
    assert.match(text, /22 competencies/, 'Technical holds 22')
    assert.match(text, /2 of 30 competencies need a category\./)
    assert.match(text, /Competency categories/)
  })

  it('opens a group to show its categories, and says plainly that a group with none cannot hold competencies yet', async () => {
    const { k } = await mount()
    const groups = k.all('[data-testid="taxonomy-group"]')
    const technical = groups.find((g) => /Technical/.test(g.textContent ?? ''))!
    await k.click(technical.querySelector('button[aria-label="Expand Technical"]') as HTMLElement)
    await k.tick(5)
    assert.equal(technical.querySelectorAll('[data-testid="taxonomy-category"]').length, 2)
    assert.match(technical.textContent ?? '', /Unused/)

    const leadership = groups.find((g) => /Leadership/.test(g.textContent ?? ''))!
    await k.click(leadership.querySelector('button[aria-label="Expand Leadership"]') as HTMLElement)
    await k.tick(5)
    assert.match(leadership.textContent ?? '', /No categories yet\. Add one so competencies can be filed here\./)
  })

  it('goes to the queue from the button that names how many are waiting', async () => {
    const { calls, press } = await mount({ needsCategory: 199, competenciesTotal: 266 })
    await press('Show the 199 that need a category')
    assert.deepEqual(calls.filter((c) => c[0] === 'showQueue'), [['showQueue']])
  })

  it('has no such button when every competency has a category', async () => {
    const { k } = await mount({ needsCategory: 0 })
    assert.equal(k.withText('Show the 0 that need a category'), null)
    assert.match(k.bodyText(), /Every competency has a category\./)
  })

  it('invites the first group when the tree is empty', async () => {
    const { k } = await mount({ groups: [], needsCategory: 199, competenciesTotal: 199 })
    assert.match(k.bodyText(), /No groups yet/)
    assert.match(k.bodyText(), /Core, Functional, Technical, Leadership or Behavioural/)
  })
})

describe('adding', () => {
  it('sends a new group with its name cleaned, and refuses an empty name without asking the server', async () => {
    const { k, calls, type, press } = await mount()

    await press('Add group')
    await press('Add')
    assert.match(k.bodyText(), /Give it a name\./)
    assert.deepEqual(calls.filter((c) => c[0] === 'addGroup'), [], 'nothing was sent')

    await type('input[aria-label="New group name"]', '  Core   skills ')
    await press('Add')
    assert.deepEqual(calls.filter((c) => c[0] === 'addGroup'), [['addGroup', 'Core skills']])
  })

  it('adds a category inside the group whose plus was pressed', async () => {
    const { k, calls, button, type, press } = await mount()

    const plus = button('Add a category to Leadership')
    assert.ok(plus, 'every group has a plus')
    await k.click(plus)
    await k.tick(5)
    await type('input[aria-label="New category name in Leadership"]', 'Coaching')
    await press('Add')

    assert.deepEqual(calls.filter((c) => c[0] === 'addCategory'), [['addCategory', 2, 'Coaching']])
  })
})

describe('changing and removing', () => {
  it('renames a category in place and sends only the new name', async () => {
    const { k, calls, button, type, press } = await mount()
    const technical = k.all('[data-testid="taxonomy-group"]').find((g) => /Technical/.test(g.textContent ?? ''))!
    await k.click(technical.querySelector('button[aria-label="Expand Technical"]') as HTMLElement)
    await k.tick(5)

    await k.click(technical.querySelectorAll('button[aria-label="Rename Unused"]')[0] as HTMLElement)
    await k.tick(5)
    await type('input[aria-label="Name"]', 'Software engineering')
    await press('Save')

    assert.deepEqual(calls.filter((c) => c[0] === 'update'), [['update', 32, { name: 'Software engineering' }]])
    assert.ok(button, 'the harness is still alive')
  })

  it('only lets an EMPTY group or category be removed, and says why the others cannot', async () => {
    const { k, calls } = await mount()
    const technical = k.all('[data-testid="taxonomy-group"]').find((g) => /Technical/.test(g.textContent ?? ''))!
    await k.click(technical.querySelector('button[aria-label="Expand Technical"]') as HTMLElement)
    await k.tick(5)

    const general = technical.querySelector('button[aria-label="Remove General"]') as HTMLButtonElement
    const unused = technical.querySelector('button[aria-label="Remove Unused"]') as HTMLButtonElement
    const technicalGroup = technical.querySelector('button[aria-label="Remove group Technical"]') as HTMLButtonElement
    assert.equal(general.disabled, true, '22 competencies are filed under it')
    assert.match(general.title, /Only an empty category can be removed/)
    assert.equal(technicalGroup.disabled, true, 'it still has categories')
    assert.match(technicalGroup.title, /Only a group with no categories can be removed/)
    assert.equal(unused.disabled, false)

    // UI-2 (owner decision 6): the click asks first; the node goes only when the destructive button answers.
    await k.click(unused)
    await k.tick(40)
    assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [], 'a click alone removes nothing')
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [['remove', 32]])

    const leadership = k.all('[data-testid="taxonomy-group"]').find((g) => /Leadership/.test(g.textContent ?? ''))!
    assert.equal((leadership.querySelector('button[aria-label="Remove group Leadership"]') as HTMLButtonElement).disabled, false, 'an empty group can go')
  })

  it('asks before an empty group or category is removed: it names it, Cancel holds the focus and changes nothing, the destructive button acts once', async () => {
    const { k, calls } = await mount()
    const leadership = k.all('[data-testid="taxonomy-group"]').find((g) => /Leadership/.test(g.textContent ?? ''))!
    const remove = leadership.querySelector('button[aria-label="Remove group Leadership"]') as HTMLButtonElement

    await k.click(remove)
    await k.tick(40)
    const dialog = () => k.one('[role="alertdialog"]')
    assert.ok(dialog(), 'the question is on the page')
    assert.match(dialog()!.textContent ?? '', /Remove the group “Leadership”\?/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'Cancel holds the focus, not the destructive button')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [], 'Cancel changes nothing')

    await k.click(remove)
    await k.tick(40)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [['remove', 2]], 'it acts exactly once')
  })

  it('draws every icon button with a name and at least 24 px of hit area', async () => {
    const { k } = await mount()
    const technical = k.all('[data-testid="taxonomy-group"]').find((g) => /Technical/.test(g.textContent ?? ''))!
    await k.click(technical.querySelector('button[aria-label="Expand Technical"]') as HTMLElement)
    await k.tick(5)
    for (const b of Array.from(technical.querySelectorAll('button'))) {
      assert.ok((b.getAttribute('aria-label') ?? b.textContent ?? '').trim() !== '', 'a name')
      if (b.className.split(/\s+/).includes('p-1')) assert.fail(`a ${b.className} button is under 24 px: ${b.getAttribute('aria-label')}`)
    }
  })

  it('shows what the server refused in its own words, and dismisses it', async () => {
    const { k, calls, press } = await mount({ actionError: 'Your role does not have add rights on Competency Library. An administrator can grant them in Role & Permissions.' })
    assert.match(k.bodyText(), /Your role does not have add rights on Competency Library\./)
    await press('Dismiss')
    assert.deepEqual(calls.filter((c) => c[0] === 'clearMessages'), [['clearMessages']])
  })
})

describe('when there is nothing to manage yet', () => {
  it('says the categories are not set up, instead of showing an empty tree', async () => {
    const { k } = await mount({ available: false, groups: [], needsCategory: null, competenciesTotal: null })
    assert.match(k.bodyText(), /Competency categories are not set up on this server yet\./)
    assert.equal(k.withText('Add group'), null)
  })

  it('shows the reason and a retry when the read failed', async () => {
    const { k, calls, press } = await mount({ available: false, groups: [], needsCategory: null, competenciesTotal: null, error: 'Network down' })
    assert.match(k.bodyText(), /Network down/)
    await press('Retry')
    assert.deepEqual(calls.filter((c) => c[0] === 'retry'), [['retry']])
  })

  it('shows placeholders while it loads', async () => {
    const { k } = await mount({ loading: true, available: null, groups: [] })
    assert.equal(k.all('[data-testid="taxonomy-group"]').length, 0)
    assert.ok(k.all('[data-testid="taxonomy-loading"]').length > 0)
  })
})
