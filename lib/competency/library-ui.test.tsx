import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import {
  archiveCompetencyQuestion,
  removeEvidenceQuestion,
  removeSkillCategoryQuestion,
  removeTaxonomyCategoryQuestion,
  removeTaxonomyGroupQuestion,
} from './library-ask-first-copy'
import { ARCHIVE_EFFECT, ARCHIVE_UNDO, RESTORE_EFFECT } from './archive-wording'

/**
 * THE SMALL PARTS OF THE COMPETENCY LIBRARY AND THE EMPLOYEE PROFILE (UI-2, 7 Dec 2026): the words of every "ask first" question, the drawer's header actions for a person who may and a person
 * who may not write, and the hook that gives focus back to the button that opened a dialog (TE4 finding d).
 */

afterEach(async () => {
  await disposeAll()
})

describe('the words of each question', () => {
  it('name the thing, say what happens, and use the verb on the button', () => {
    const evidence = removeEvidenceQuestion('Portfolio review')
    assert.equal(evidence.title, 'Remove “Portfolio review”?')
    assert.match(evidence.description, /removed from this person’s profile/)
    assert.match(evidence.description, /no undo/i)
    assert.equal(evidence.confirmLabel, 'Remove')

    assert.equal(removeTaxonomyGroupQuestion('Core').title, 'Remove the group “Core”?')
    assert.match(removeTaxonomyGroupQuestion('Core').description, /no categories, so nothing is unfiled/)
    assert.equal(removeTaxonomyCategoryQuestion('Leadership').title, 'Remove the category “Leadership”?')
    assert.match(removeTaxonomyCategoryQuestion('Leadership').description, /No competency is filed under it/)
    assert.equal(removeSkillCategoryQuestion('Cloud').title, 'Remove the category “Cloud”?')
    assert.equal(removeSkillCategoryQuestion('AWS', 'Cloud').title, 'Remove the sub-category “AWS”?')
    assert.match(removeSkillCategoryQuestion('AWS', 'Cloud').description, /removed from “Cloud”/)
    for (const q of [removeTaxonomyGroupQuestion('x'), removeTaxonomyCategoryQuestion('x'), removeSkillCategoryQuestion('x')]) assert.equal(q.confirmLabel, 'Remove')
  })

  it('say about an archive only what the archive wording pins, and make restore a plain (not red) question', () => {
    const archive = archiveCompetencyQuestion('Secure coding', false)
    assert.equal(archive.title, 'Archive “Secure coding”?')
    assert.ok(archive.description.includes(ARCHIVE_EFFECT) && archive.description.includes(ARCHIVE_UNDO))
    assert.equal(archive.confirmLabel, 'Archive')
    assert.equal(archive.tone, 'destructive')

    const restore = archiveCompetencyQuestion('Secure coding', true)
    assert.equal(restore.title, 'Restore “Secure coding”?')
    assert.equal(restore.description, RESTORE_EFFECT)
    assert.equal(restore.confirmLabel, 'Restore')
    assert.equal(restore.tone, 'default', 'a restore destroys nothing, so its button is not the red one')
  })
})

describe('the drawer header actions', () => {
  async function mount(over: Record<string, unknown>) {
    const k = await kit()
    const { LibraryDrawerActions } = await import('../../components/domain/competency/library-drawer-actions')
    const calls: string[] = []
    await k.render(k.h(LibraryDrawerActions, {
      canWrite: true, canSubmitForApproval: true, saving: false, submitting: false,
      onEdit: () => calls.push('edit'), onClone: () => calls.push('clone'), onExport: () => calls.push('export'), onSubmitForApproval: () => calls.push('submit'),
      ...over,
    }))
    return { k, calls }
  }
  const names = (k: Awaited<ReturnType<typeof kit>>) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim())
  async function openMenu(k: Awaited<ReturnType<typeof kit>>) {
    const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === 'More actions')
    assert.ok(trigger, 'a menu button named "More actions"')
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    return k.all('[role="menuitem"]').map((i) => i.textContent?.trim() ?? '')
  }

  it('gives a person who may write Edit and one menu (Clone, Export, Submit for approval) - and no Archive: that is in the footer, once', async () => {
    const { k } = await mount({})
    assert.deepEqual(names(k), ['Edit', 'More actions'])
    assert.deepEqual(await openMenu(k), ['Clone', 'Export', 'Submit for approval'])
  })

  it('leaves Submit for approval out when the competency is already in the queue or archived', async () => {
    const { k } = await mount({ canSubmitForApproval: false })
    assert.deepEqual(await openMenu(k), ['Clone', 'Export'])
  })

  it('gives a person who may not write Export only: no Edit and no menu of writes', async () => {
    const { k, calls } = await mount({ canWrite: false })
    assert.deepEqual(names(k), ['Export'])
    await k.click(k.withText('Export')!)
    assert.deepEqual(calls, ['export'], 'and Export still works')
  })
})

describe('focus goes back to the button that opened a dialog', () => {
  async function harness(withHook: boolean) {
    const k = await kit()
    const { useReturnFocus } = await import('../../hooks/use-return-focus')
    const { Dialog, DialogContent, DialogTitle, DialogDescription } = await import('../../components/ui/dialog')
    const React = k.React

    function Screen() {
      const [open, setOpen] = React.useState(false)
      const { remember, onCloseAutoFocus } = useReturnFocus()
      return k.h(React.Fragment, null,
        k.h('button', { id: 'opener', type: 'button', onClick: (e: { currentTarget: Element }) => { remember(e.currentTarget); setOpen(true) } }, 'Create competency'),
        k.h(Dialog, { open, onOpenChange: setOpen },
          k.h(DialogContent, withHook ? { onCloseAutoFocus } : {},
            k.h(DialogTitle, null, 'Create competency'),
            k.h(DialogDescription, null, 'Add one.'),
            k.h('button', { type: 'button', id: 'inside' }, 'Cancel'))),
      )
    }
    await k.render(k.h(Screen, null))
    const opener = k.one('#opener')!
    opener.focus()
    await k.click(opener)
    await k.tick(60)
    assert.ok(k.one('[role="dialog"]'), 'the dialog is open')
    await k.press('Escape', k.one('[role="dialog"]')!)
    await k.tick(80)
    assert.ok(!k.one('[role="dialog"]'), 'Escape closed it')
    return { k, opener }
  }

  it('puts focus back on the opener after Escape', async () => {
    const { k, opener } = await harness(true)
    assert.equal(k.w.document.activeElement, opener, 'focus is on the button that opened it')
  })

  it('and, without the hook, loses it: focus is not on the opener (the defect TE4 found)', async () => {
    const { k, opener } = await harness(false)
    assert.notEqual(k.w.document.activeElement, opener)
  })
})
