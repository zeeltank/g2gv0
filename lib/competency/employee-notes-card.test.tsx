import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * HR'S PRIVATE NOTE IS NOT THE SUBJECT'S TO READ (P1, 7 Dec 2026; owner decision 2; GAP25).
 *
 * The Notes card of the Employee Profile is drawn only for somebody who may read the note: on somebody ELSE's profile, the HR-elevated tier (administrator, HR Manager, HR Executive, executive,
 * auditor); on your OWN profile, only the people who can file a note about anybody (administrator, HR Manager, HR Executive). Everybody else is refused by the server, so the card is not
 * drawn and the profile does not ask for the note. The rule is pinned role by role in its pure form, and the REAL card is rendered for an employee on their own profile (nothing, and no text of
 * the note), an HR Manager on that employee's profile (the note, with its edit button), and an HR Manager on their own.
 */

afterEach(async () => {
  await disposeAll()
})

const NOTE = 'Struggled in the last review - consider a coaching plan.'

describe('who may read a private note (the rule)', () => {
  it('on somebody else\'s profile: the HR-elevated tier, nobody else', async () => {
    const { mayReadProfileNotes } = await import('./notes-visibility')
    for (const role of ['administrator', 'hr_manager', 'hr_executive', 'executive', 'auditor'] as const) {
      assert.equal(mayReadProfileNotes({ role, viewerId: '28', subjectId: '63' }), true, role)
    }
    for (const role of ['employee', 'reporting_manager', 'department_head', 'recruiter', null, undefined] as const) {
      assert.equal(mayReadProfileNotes({ role, viewerId: '28', subjectId: '63' }), false, String(role))
    }
  })

  it('on your own profile: only the people who can file a note about anybody', async () => {
    const { mayReadProfileNotes } = await import('./notes-visibility')
    for (const role of ['administrator', 'hr_manager', 'hr_executive'] as const) {
      assert.equal(mayReadProfileNotes({ role, viewerId: '28', subjectId: '28' }), true, role)
    }
    for (const role of ['employee', 'reporting_manager', 'department_head', 'executive', 'auditor', 'recruiter', null] as const) {
      assert.equal(mayReadProfileNotes({ role, viewerId: '28', subjectId: '28' }), false, String(role))
    }
  })

  it('compares ids as text (a number and a string are the same person) and treats an unknown subject as your own', async () => {
    const { mayReadProfileNotes } = await import('./notes-visibility')
    assert.equal(mayReadProfileNotes({ role: 'employee', viewerId: 63, subjectId: '63' }), false)
    assert.equal(mayReadProfileNotes({ role: 'executive', viewerId: 63, subjectId: null }), false)
    assert.equal(mayReadProfileNotes({ role: 'hr_manager', viewerId: 63, subjectId: undefined }), true)
  })
})

async function mountCard(role: 'employee' | 'hr_manager' | 'reporting_manager', viewerId: string, subjectId: string, over: Record<string, unknown> = {}) {
  const k = await kit()
  const { EmployeeNotesCard } = await import('../../components/domain/competency/employee-notes-card')
  const log: string[] = []
  await k.render(
    k.h(EmployeeNotesCard, {
      role, viewerId, subjectId, notes: NOTE, loading: false, canEdit: role !== 'employee', editing: false, draft: '', saving: false,
      onDraftChange: () => log.push('draft'), onEdit: () => log.push('edit'), onCancel: () => log.push('cancel'), onSave: () => log.push('save'),
      ...over,
    }),
  )
  await k.tick(10)
  return { k, log }
}

describe('the Notes card', () => {
  it('is not drawn for an employee on their own profile, and none of the note is on the page', async () => {
    const { k } = await mountCard('employee', '63', '63')

    assert.ok(!k.one('[data-testid="employee-notes"]'), 'no card')
    assert.ok(!k.bodyText().includes('coaching'), 'and no text of the note anywhere')
    assert.ok(!k.bodyText().includes('Notes'), 'not even the heading')
  })

  it('is not drawn for a reporting manager on their own profile either', async () => {
    const { k } = await mountCard('reporting_manager', '40', '40')

    assert.ok(!k.one('[data-testid="employee-notes"]'))
  })

  it('shows an HR Manager the note on an employee\'s profile, with the edit button', async () => {
    const { k, log } = await mountCard('hr_manager', '28', '63')

    assert.ok(k.one('[data-testid="employee-notes"]'), 'the card is there')
    assert.match(k.one('[data-testid="employee-notes"]')?.textContent ?? '', /Struggled in the last review/)
    const edit = k.all('button').find((b) => b.getAttribute('aria-label') === 'Edit notes')
    assert.ok(edit, 'the edit button')
    await k.click(edit)
    assert.deepEqual(log, ['edit'])
  })

  it('shows an HR Manager their own note, because they can file notes about anybody', async () => {
    const { k } = await mountCard('hr_manager', '28', '28')

    assert.match(k.one('[data-testid="employee-notes"]')?.textContent ?? '', /Struggled in the last review/)
  })

  it('keeps the editor: a draft is typed, saved and cancelled through the parent\'s handlers', async () => {
    const { k, log } = await mountCard('hr_manager', '28', '63', { editing: true, draft: 'new text' })

    assert.equal((k.one('textarea') as HTMLTextAreaElement).value, 'new text')
    await k.click(k.withText('Save')!)
    await k.click(k.withText('Cancel')!)
    assert.deepEqual(log, ['save', 'cancel'])
  })

  it('says "No notes yet." to a reader who cannot write and invites the writer to add one', async () => {
    const reader = await mountCard('hr_manager', '28', '63', { notes: '', canEdit: false })
    assert.match(reader.k.bodyText(), /No notes yet\./)
    await disposeAll()

    const writer = await mountCard('hr_manager', '28', '63', { notes: '', canEdit: true })
    assert.match(writer.k.bodyText(), /Add private notes related to this employee competency profile/)
  })
})
