import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * THE SKILL CATEGORIES EDITOR ASKS BEFORE AN EMPTY CATEGORY GOES (UI-2, 7 Dec 2026; owner decision 6).
 *
 * The "Skill categories" sheet of the Competency Library removed a category or sub-category the moment its bin was clicked. Now an EMPTY one asks first (the project's ConfirmDialog: it names the
 * category, Cancel holds the focus and changes nothing, the destructive button acts once). One that still holds entries is NOT asked about: the click is only a request, the server refuses it in
 * its own words, and a question saying "it is empty" would not be true. Every icon button now has a name, and the sub-category buttons are drawn without needing a hover.
 */

afterEach(disposeAll)

async function mount() {
  const k = await kit()
  const { TaxonomyManager } = await import('../../components/domain/competency/libraries/taxonomy-manager')
  const { SKILL_LIBRARY_CONFIG } = await import('../../components/domain/competency/libraries/library-config')
  const { Sheet, SheetContent } = await import('../../components/ui/sheet')
  const calls: unknown[][] = []
  const done = async () => ({ ok: true, message: 'ok' })
  const taxonomy = {
    tree: {
      type: 'skill', has_sub_level: true,
      categories: [
        { category: 'Cloud', total: 0, sub_categories: [{ name: 'AWS', total: 0 }, { name: 'Azure', total: 3 }] },
        { category: 'Data', total: 4, sub_categories: [] },
      ],
    },
    loading: false, error: null, saving: false, actionMessage: null, actionError: null, categories: ['Cloud', 'Data'], subCategoriesOf: () => [],
    retry: () => {}, addNode: done, renameNode: done, clearMessages: () => {},
    deleteNode: async (...args: unknown[]) => { calls.push(['deleteNode', ...args]); return { ok: true, message: 'ok' } },
  }
  await k.render(k.h(Sheet, { open: true }, k.h(SheetContent, { side: 'right' }, k.h(TaxonomyManager, { config: SKILL_LIBRARY_CONFIG, taxonomy: taxonomy as never, onClose: () => {} }))))
  await k.tick(10)
  const byLabel = (label: string) => k.all('button').find((b) => b.getAttribute('aria-label') === label)
  return { k, calls, byLabel }
}

describe('the skill categories editor', () => {
  it('asks before an empty category is removed: Cancel holds the focus and changes nothing, the destructive button acts once', async () => {
    const { k, calls, byLabel } = await mount()
    const remove = byLabel('Remove Cloud')
    assert.ok(remove, 'a remove button named for the category')

    await k.click(remove)
    await k.tick(40)
    const dialog = () => k.one('[role="alertdialog"]')
    assert.ok(dialog(), 'the question is on the page')
    assert.match(dialog()!.textContent ?? '', /Remove the category “Cloud”\?/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [], 'Cancel changes nothing')

    await k.click(remove)
    await k.tick(40)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls, [['deleteNode', 'Cloud']], 'it acts exactly once')
  })

  it('asks before an empty sub-category is removed, naming its parent', async () => {
    const { k, calls, byLabel } = await mount()
    await k.click(byLabel('Expand Cloud')!)
    await k.tick(10)
    await k.click(byLabel('Remove AWS')!)
    await k.tick(40)
    assert.match(k.one('[role="alertdialog"]')!.textContent ?? '', /Remove the sub-category “AWS”\?/)
    assert.match(k.one('[role="alertdialog"]')!.textContent ?? '', /removed from “Cloud”/)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls, [['deleteNode', 'Cloud', 'AWS']])
  })

  it('does not ask about a category that still holds entries: the click is a request the server refuses in its own words', async () => {
    const { k, calls, byLabel } = await mount()
    await k.click(byLabel('Remove Data')!)
    await k.tick(40)
    assert.ok(!k.one('[role="alertdialog"]'), 'no question that would say "it is empty"')
    assert.deepEqual(calls, [['deleteNode', 'Data']])
  })

  it('names every icon button', async () => {
    const { k, byLabel } = await mount()
    await k.click(byLabel('Expand Cloud')!)
    await k.tick(10)
    for (const label of ['Rename Cloud', 'Add a sub-category to Cloud', 'Remove Cloud', 'Rename AWS', 'Remove AWS', 'Rename Azure', 'Remove Azure']) assert.ok(byLabel(label), `"${label}"`)
    const unnamed = k.all('button').filter((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === '')
    assert.deepEqual(unnamed.map((b) => b.outerHTML.slice(0, 100)), [])
  })
})
