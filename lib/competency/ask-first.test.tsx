import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import {
  deleteCredentialQuestion,
  deletePathQuestion,
  deletePlanActionQuestion,
  deletePlanQuestion,
  removeAssignmentQuestion,
  removeDocumentQuestion,
  removeRequirementQuestion,
  revokeCredentialQuestion,
} from './ask-first-copy'

/**
 * EVERY DESTRUCTIVE ACTION ON PLANS AND PATHS AND ON THE CERTIFICATION REGISTER ASKS FIRST (UI-1, 7 Dec 2026; owner decision 6).
 *
 * Before this, Delete, bulk Delete, Revoke, removing a requirement and removing a document ran the moment they were clicked (the audit found no confirm in `runBulk`, the row menu or the hook),
 * and removing a plan action did the same. The question is the project's one ConfirmDialog through `useConfirm` (the pattern the framework "delete asks first" uses): it names what will
 * happen and to what, has a Cancel that takes the focus, and the destructive button is not the default. The words say only what the server does (read in source: delete and document removal are
 * soft deletes with no restore on this screen; revoke sets the status to revoked; removing a requirement clears only the link on held credentials).
 */

afterEach(disposeAll)

describe('the words of each question', () => {
  it('name the thing, say what happens, and use the verb on the button', () => {
    const one = deleteCredentialQuestion('PMP - Project Management Professional')
    assert.equal(one.title, 'Delete “PMP - Project Management Professional”?')
    assert.match(one.description, /removed from the register/)
    assert.match(one.description, /no undo/i)
    assert.equal(one.confirmLabel, 'Delete')

    const many = deleteCredentialQuestion(3)
    assert.equal(many.title, 'Delete 3 credentials?')
    assert.match(many.description, /3 credentials are removed from the register/)

    const revoke = revokeCredentialQuestion('ISO 27001 Lead Auditor')
    assert.equal(revoke.title, 'Revoke “ISO 27001 Lead Auditor”?')
    assert.match(revoke.description, /no longer counts as a valid credential/)
    assert.equal(revoke.confirmLabel, 'Revoke')
    assert.equal(revokeCredentialQuestion(2).title, 'Revoke 2 credentials?')
    assert.equal(deleteCredentialQuestion(1).title, 'Delete 1 credential?')

    const requirement = removeRequirementQuestion('ISO 27001 Lead Auditor')
    assert.match(requirement.description, /credentials people already hold keep their history/i)
    assert.equal(requirement.confirmLabel, 'Remove')

    const document = removeDocumentQuestion('PMP certificate.pdf')
    assert.match(document.title, /PMP certificate\.pdf/)
    assert.equal(document.confirmLabel, 'Remove')

    const action = deletePlanActionQuestion('Lead a cross-functional project')
    assert.match(action.description, /progress is recalculated/i)
    assert.equal(action.confirmLabel, 'Delete')

    assert.match(deletePlanQuestion('Leadership plan', 'Asha Rao').description, /Asha Rao/)
    assert.match(deletePlanQuestion('Leadership plan', null).description, /their profile/)
    assert.match(deletePathQuestion('Engineering path', 2).description, /2 plans will be unlinked/)
    assert.match(deletePathQuestion('Engineering path', 1).description, /1 plan will be unlinked/)
    assert.ok(!/unlinked/.test(deletePathQuestion('Engineering path', 0).description), 'nothing is said about plans when none are linked')
    assert.match(removeAssignmentQuestion('Data basics', 'Asha Rao').description, /Asha Rao/)
  })
})

const dialog = (k: Awaited<ReturnType<typeof kit>>) => k.one('[role="alertdialog"]')

async function openMenu(k: Awaited<ReturnType<typeof kit>>, label: string) {
  const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === label)
  assert.ok(trigger, `a menu button named "${label}"`)
  await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
  await k.tick(20)
}

const items = (k: Awaited<ReturnType<typeof kit>>) => k.all('[role="menuitem"]').map((i) => i.textContent?.trim() ?? '')

async function pick(k: Awaited<ReturnType<typeof kit>>, text: string) {
  const item = k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === text)
  assert.ok(item, `the menu offers "${text}"`)
  await k.click(item)
  await k.tick(40)
}

describe('a button that asks first', () => {
  it('opens the question, does nothing on Cancel, and acts once on the destructive button', async () => {
    const k = await kit()
    const { AskFirstButton } = await import('../../components/domain/competency/ask-first')
    const calls: string[] = []
    await k.render(k.h(AskFirstButton, {
      ariaLabel: 'Remove PMP certificate.pdf',
      question: removeDocumentQuestion('PMP certificate.pdf'),
      onConfirm: () => { calls.push('removed') },
    }, 'Remove'))

    await k.click(k.one('button[aria-label="Remove PMP certificate.pdf"]')!)
    await k.tick(40)
    assert.ok(dialog(k), 'the question is on the page')
    assert.match(dialog(k)!.textContent ?? '', /PMP certificate\.pdf/)
    assert.deepEqual(calls, [], 'nothing happened yet')
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'the Cancel button holds the focus, not the destructive one')

    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [], 'Cancel changes nothing')
    assert.equal(dialog(k), null, 'and the question closes')

    await k.click(k.one('button[aria-label="Remove PMP certificate.pdf"]')!)
    await k.tick(40)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls, ['removed'], 'the destructive button acts exactly once')
  })
})

describe('the credential row menu', () => {
  const row = { id: 7, name: 'ISO 27001 Lead Auditor', status: 'valid' }
  const STATUS = [{ value: 'valid', label: 'Active' }, { value: 'expiring', label: 'Expiring' }, { value: 'expired', label: 'Expired' }]

  async function mount(canWrite: boolean) {
    const k = await kit()
    const { CertificationRowMenu } = await import('../../components/domain/competency/certification-menus')
    const calls: string[] = []
    await k.render(k.h(CertificationRowMenu, {
      row,
      canWrite,
      statusOptions: STATUS,
      onView: () => calls.push('view'),
      onEdit: () => calls.push('edit'),
      onSetStatus: (status: string) => calls.push(`status:${status}`),
      onVerify: () => calls.push('verify'),
      onReject: () => calls.push('reject'),
      onRevoke: () => calls.push('revoke'),
      onDelete: () => calls.push('delete'),
    }))
    await openMenu(k, 'Actions for ISO 27001 Lead Auditor')
    return { k, calls }
  }

  it('offers a reader only the view, and every write to a record owner', async () => {
    const reader = await mount(false)
    assert.deepEqual(items(reader.k), ['View certificate'])
    await disposeAll()
    const owner = await mount(true)
    assert.deepEqual(items(owner.k), ['View certificate', 'Edit', 'Set active', 'Set expiring', 'Set expired', 'Mark verified', 'Reject', 'Revoke', 'Delete'])
  })

  it('asks before Delete: Cancel changes nothing, the destructive button deletes once', async () => {
    const { k, calls } = await mount(true)
    await pick(k, 'Delete')
    assert.match(dialog(k)?.textContent ?? '', /Delete “ISO 27001 Lead Auditor”\?/)
    assert.deepEqual(calls, [], 'nothing deleted by the click on the menu item')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [], 'Cancel changes nothing')

    await openMenu(k, 'Actions for ISO 27001 Lead Auditor')
    await pick(k, 'Delete')
    await k.click(k.withText('Delete', '[role="alertdialog"] button')!)
    await k.tick(40)
    assert.deepEqual(calls, ['delete'])
  })

  it('asks before Revoke the same way, and does not ask before the changes that can be changed back', async () => {
    const { k, calls } = await mount(true)
    await pick(k, 'Revoke')
    assert.match(dialog(k)?.textContent ?? '', /Revoke “ISO 27001 Lead Auditor”\?/)
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [])

    await openMenu(k, 'Actions for ISO 27001 Lead Auditor')
    await pick(k, 'Mark verified')
    assert.deepEqual(calls, ['verify'], 'verifying is not destructive and does not ask')
    assert.equal(dialog(k), null)
  })
})

describe('the bulk menu', () => {
  async function mount(canWrite: boolean) {
    const k = await kit()
    const { CertificationBulkMenu } = await import('../../components/domain/competency/certification-menus')
    const calls: string[] = []
    await k.render(k.h(CertificationBulkMenu, {
      count: 3,
      busy: false,
      canWrite,
      onVerify: () => calls.push('verify'),
      onReject: () => calls.push('reject'),
      onSetStatus: (status: string) => calls.push(`status:${status}`),
      onRevoke: () => calls.push('revoke'),
      onDelete: () => calls.push('delete'),
    }))
    return { k, calls }
  }

  it('is not drawn for a reader', async () => {
    const { k } = await mount(false)
    assert.equal(k.all('button').length, 0)
  })

  it('asks before deleting the selection, and says how many', async () => {
    const { k, calls } = await mount(true)
    const trigger = k.withText('Bulk actions')!
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    await pick(k, 'Delete')
    assert.match(dialog(k)?.textContent ?? '', /Delete 3 credentials\?/)
    assert.deepEqual(calls, [])
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [], 'Cancel deletes nothing')
  })
})

describe('the plan menus', () => {
  const plan = { id: 5, title: 'Leadership plan', employee_name: 'Asha Rao' }

  it('offers a reader only the details of a plan, and a plan manager every write, with Delete asking first', async () => {
    const k = await kit()
    const { PlanRowMenu } = await import('../../components/domain/competency/plan-menus')
    const calls: string[] = []
    const props = (canManage: boolean) => ({
      plan,
      canManage,
      onView: () => calls.push('view'),
      onEdit: () => calls.push('edit'),
      onAssignLearning: () => calls.push('assign'),
      onDelete: () => calls.push('delete'),
    })

    await k.render(k.h(PlanRowMenu, props(false)))
    await openMenu(k, 'Actions for Leadership plan')
    assert.deepEqual(items(k), ['View details'])
    await disposeAll()

    const k2 = await kit()
    await k2.render(k2.h(PlanRowMenu, props(true)))
    await openMenu(k2, 'Actions for Leadership plan')
    assert.deepEqual(items(k2), ['View details', 'Edit plan', 'Assign learning', 'Delete plan'])
    await pick(k2, 'Delete plan')
    assert.match(dialog(k2)?.textContent ?? '', /Delete “Leadership plan”\?/)
    assert.match(dialog(k2)?.textContent ?? '', /Asha Rao/)
    assert.deepEqual(calls, [])
    await k2.click(k2.withText('Cancel')!)
    await k2.tick(40)
    assert.deepEqual(calls, [], 'Cancel deletes nothing')
    await openMenu(k2, 'Actions for Leadership plan')
    await pick(k2, 'Delete plan')
    await k2.click(k2.withText('Delete', '[role="alertdialog"] button')!)
    await k2.tick(40)
    assert.deepEqual(calls, ['delete'])
  })

  it('asks before removing one action from a plan', async () => {
    const k = await kit()
    const { PlanActionMenu } = await import('../../components/domain/competency/plan-menus')
    const calls: string[] = []
    await k.render(k.h(PlanActionMenu, { title: 'Lead a cross-functional project', onEdit: () => calls.push('edit'), onDelete: () => calls.push('delete') }))
    await openMenu(k, 'Actions for Lead a cross-functional project')
    assert.deepEqual(items(k), ['Edit action', 'Delete action'])
    await pick(k, 'Delete action')
    assert.match(dialog(k)?.textContent ?? '', /Lead a cross-functional project/)
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [])
  })

  it('draws no learning menu at all for a reader, and asks before removing an assignment', async () => {
    const k = await kit()
    const { LearningRowMenu } = await import('../../components/domain/competency/plan-menus')
    const calls: string[] = []
    const props = (canManage: boolean) => ({
      row: { id: 3, course_name: 'Data basics', employee_name: 'Asha Rao', status: 'Not Started' },
      canManage,
      statusOptions: [{ value: 'In Progress', label: 'In progress' }, { value: 'Completed', label: 'Completed' }],
      onSetStatus: (status: string) => calls.push(`status:${status}`),
      onRemove: () => calls.push('remove'),
    })
    await k.render(k.h(LearningRowMenu, props(false)))
    assert.equal(k.all('button').length, 0, 'a reader has no menu of writes')

    await k.render(k.h(LearningRowMenu, props(true)))
    await openMenu(k, 'Actions for Data basics')
    assert.deepEqual(items(k), ['Mark in progress', 'Mark completed', 'Remove assignment'])
    await pick(k, 'Remove assignment')
    assert.match(dialog(k)?.textContent ?? '', /Data basics/)
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls, [])
  })

  it('shows a reader the path in the explorer and nothing that writes; asks before deleting a path', async () => {
    const k = await kit()
    const { PathRowMenu } = await import('../../components/domain/competency/plan-menus')
    const calls: string[] = []
    const props = (canManage: boolean) => ({
      path: { name: 'Engineering path', linked_plans: 2 },
      canManage,
      onView: () => calls.push('view'),
      onEdit: () => calls.push('edit'),
      onDelete: () => calls.push('delete'),
    })
    await k.render(k.h(PathRowMenu, props(false)))
    await openMenu(k, 'Actions for Engineering path')
    assert.deepEqual(items(k), ['View in explorer'])
    await disposeAll()

    const k2 = await kit()
    await k2.render(k2.h(PathRowMenu, props(true)))
    await openMenu(k2, 'Actions for Engineering path')
    assert.deepEqual(items(k2), ['View in explorer', 'Edit path', 'Delete path'])
    await pick(k2, 'Delete path')
    assert.match(dialog(k2)?.textContent ?? '', /2 plans will be unlinked/)
    await k2.click(k2.withText('Cancel')!)
    await k2.tick(40)
    assert.deepEqual(calls, [])
  })
})
