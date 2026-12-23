import assert from 'node:assert/strict'
import { ok } from './ok'
import { describe, it } from 'node:test'
import {
  LIMITS,
  allowedActions,
  badRefs,
  buttonAfterMove,
  blankDoc,
  blankDraft,
  blankLine,
  checkDetails,
  checkDraft,
  confirmCopy,
  createInput,
  draftOf,
  firstMessages,
  isDirty,
  lineInput,
  moduleChoices,
  normaliseRefs,
  rowCue,
  rowsWithHiddenErrors,
  updateInput,
} from './editor'
import { MODULE, detailForEdit, line } from './fixtures'
import type { ReleaseStatus } from '@/services/releases/types'

const opened = () => draftOf(detailForEdit('1.2.0', [line('new', 'A', { id: 11, refs: 'hp_erp#677' }), line('fixed', 'B', { id: 12 })], [{ id: 5, slug: 'how-it-works', title: 'How it works', module_link: null, module_label: null, sort_order: 1, body: '# How' }]))

describe('the status changes the editor offers', () => {
  const names = (status: ReleaseStatus) => allowedActions(status).map((spec) => spec.label)

  it('offers what the server allows from each status, and nothing else', () => {
    assert.deepEqual(names('draft'), ['Schedule', 'Publish', 'Delete draft'])
    assert.deepEqual(names('upcoming'), ['Back to draft', 'Publish'])
    assert.deepEqual(names('published'), ['Withdraw'])
    assert.deepEqual(names('withdrawn'), ['Restore'])
  })

  it('knows which changes need a date and which need a reason, and what each moves to', () => {
    const by = (status: ReleaseStatus, action: string) => allowedActions(status).find((spec) => spec.action === action)

    assert.equal(by('draft', 'schedule')?.needsDate, true)
    assert.equal(by('draft', 'schedule')?.to, 'upcoming')
    assert.equal(by('published', 'withdraw')?.needsReason, true)
    assert.equal(by('draft', 'delete')?.to, null)
    assert.equal(by('withdrawn', 'restore')?.to, 'published')
  })

  it('says in one sentence who will see each change, in plain words', () => {
    const banned = /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b|!/i

    for (const action of ['schedule', 'publish', 'unschedule', 'withdraw', 'restore', 'delete'] as const) {
      const copy = confirmCopy(action, '1.2.0', '12 Jan')

      assert.match(copy.sentence, /1\.2\.0|draft|everyone|Only platform owners/i, action)
      assert.doesNotMatch(`${copy.title} ${copy.sentence}`, banned, action)
    }

    assert.match(confirmCopy('publish', '1.2.0').sentence, /^Everyone who can open Releases will see 1\.2\.0/)
    assert.equal(confirmCopy('withdraw', '1.2.0').destructive, true)
    assert.equal(confirmCopy('delete', '1.2.0').destructive, true)
    assert.equal(confirmCopy('publish', '1.2.0').destructive, false)
    assert.match(confirmCopy('schedule', '1.2.0', '12 Jan').sentence, /planned for 12 Jan\.$/)
  })
})

describe('turning the form into a request', () => {
  it('sends the revision, and only the lists that changed: changing the title does not rewrite the docs', () => {
    const base = opened()
    const request = updateInput(3, { ...base, title: 'A new title' }, base)

    assert.deepEqual(request, { rev: 3, title: 'A new title', summary: null, release_date: '2026-12-23' })
    assert.equal('items' in request, false)
    assert.equal('docs' in request, false)
    assert.equal('version' in request, false, 'the number did not change, so it is not sent (a published release may not be renumbered)')
  })

  it('sends the whole new list, in the order shown, when a list changed, and ids only for rows that exist', () => {
    const base = opened()
    const moved = { ...base, items: [base.items[1], base.items[0], { ...blankLine('security'), title: ' New one ' }] }
    const request = updateInput(3, moved, base)

    assert.deepEqual(request.items?.map((item) => item.title), ['B', 'A', 'New one'])
    assert.deepEqual(request.items?.map((item) => item.id), [12, 11, undefined])
    assert.equal(request.items?.[0].module_link, null, 'no module is null, not an empty string')
    assert.equal('docs' in request, false)
  })

  it('keeps a doc\'s address when it is renamed, and gives a new doc none', () => {
    const base = opened()
    const renamed = { ...base, docs: [{ ...base.docs[0], title: 'Renamed' }, { ...blankDoc(), title: 'Second', body: 'text' }] }
    const request = updateInput(3, renamed, base)

    assert.deepEqual(request.docs?.map((doc) => [doc.id, doc.slug, doc.title]), [[5, 'how-it-works', 'Renamed'], [undefined, undefined, 'Second']])
  })

  it('sends the number when it changed', () => {
    const base = opened()

    assert.equal(updateInput(3, { ...base, version: ' 1.2.1 ' }, base).version, '1.2.1')
  })

  it('writes pull request numbers the way the server stores them: single spaces, none twice', () => {
    assert.equal(normaliseRefs('hp_erp#677,  g2gv0#472\nhp_erp#677;hp_erp#9'), 'hp_erp#677 g2gv0#472 hp_erp#9')
    assert.deepEqual(badRefs('hp_erp#677 g2gv0#1234567 other#1 hp_erp#'), ['g2gv0#1234567', 'other#1', 'hp_erp#'])
    assert.deepEqual(badRefs(''), [])
    assert.equal(lineInput({ ...blankLine(), title: 't', refs: 'hp_erp#1, hp_erp#1' }).refs, 'hp_erp#1')
    assert.equal(lineInput({ ...blankLine(), title: 't', refs: '  ' }).refs, null)
  })

  it('makes a new release from its details, and copies docs only when asked', () => {
    const draft = { ...blankDraft('1.3.0'), title: ' Plan ', summary: '', release_date: '2027-01-05' }

    assert.deepEqual(createInput(draft, ''), { version: '1.3.0', title: 'Plan', summary: null, release_date: '2027-01-05' })
    assert.equal(createInput(draft, '1.2.0').copy_docs_from, '1.2.0')
  })

  it('knows when the form differs from what it was opened with, and ignores the spaces around text', () => {
    const base = opened()

    assert.equal(isDirty(base, opened()), false)
    assert.equal(isDirty({ ...base, title: `${base.title}  ` }, base), false)
    assert.equal(isDirty({ ...base, title: 'Other' }, base), true)
    assert.equal(isDirty({ ...base, items: base.items.slice(1) }, base), true)
    assert.equal(isDirty({ ...base, docs: [{ ...base.docs[0], body: '# Changed' }] }, base), true)
  })
})

describe('what is checked before a request is sent', () => {
  it('asks for a version, a title and a real date, and says what is wrong in plain words', () => {
    assert.deepEqual(Object.keys(checkDetails(blankDraft())), ['version', 'title'])
    assert.deepEqual(checkDetails({ ...blankDraft('1.0.0'), title: 'Ok' }), {})
    assert.match(checkDetails(blankDraft('1.0')).version, /three numbers with dots/)
    ok(checkDetails({ ...blankDraft('1.0.0'), title: 'Ok', release_date: 'tomorrow' }).release_date, 'a date that is not a date is refused')
  })

  it('holds every limit the contract states', () => {
    const base = { ...blankDraft('1.0.0'), title: 'x'.repeat(LIMITS.title + 1), summary: 'y'.repeat(LIMITS.summary + 1) }

    ok(checkDetails(base).title, 'a title over the limit is refused')
    ok(checkDetails(base).summary, 'a summary over the limit is refused')

    const full = {
      ...blankDraft('1.0.0'),
      title: 'ok',
      items: [{ ...blankLine(), title: 'a'.repeat(LIMITS.lineTitle + 1), detail: 'd'.repeat(LIMITS.detail + 1), admin_action: 'a'.repeat(LIMITS.adminAction + 1), refs: 'hp_erp#1 nope' }],
      docs: [{ ...blankDoc(), title: 't'.repeat(LIMITS.docTitle + 1), body: 'b'.repeat(LIMITS.docBody + 1) }],
    }
    const errors = checkDraft(full)

    for (const path of ['items.0.title', 'items.0.detail', 'items.0.admin_action', 'items.0.refs', 'docs.0.title', 'docs.0.body']) ok(errors[path], path)

    assert.deepEqual([LIMITS.lines, LIMITS.docs, LIMITS.reason, LIMITS.docBody], [300, 80, 255, 200_000])
    ok(checkDraft({ ...blankDraft('1.0.0'), title: 'ok', items: Array.from({ length: LIMITS.lines + 1 }, () => ({ ...blankLine(), title: 'x' })) }).items, 'more changes than the limit is refused')
  })

  it('wants a title on every change and a title and some text on every doc', () => {
    const errors = checkDraft({ ...blankDraft('1.0.0'), title: 'ok', items: [blankLine()], docs: [blankDoc()] })

    assert.deepEqual(Object.keys(errors).sort(), ['docs.0.body', 'docs.0.title', 'items.0.title'])
    assert.deepEqual(checkDraft({ ...blankDraft('1.0.0'), title: 'ok', items: [{ ...blankLine(), title: 'Fine' }], docs: [{ ...blankDoc(), title: 'T', body: 'text' }] }), {})
  })

  it('reads the server\'s field errors by the same paths, first message each', () => {
    assert.deepEqual(firstMessages({ title: ['Too long', 'x'], 'items.2.refs': ['Bad'], empty: [] }), { title: 'Too long', 'items.2.refs': 'Bad' })
    assert.deepEqual(firstMessages(null), {})
  })
})

describe('the modules a change can be filed under', () => {
  it('adds a module the form uses that the list no longer has, so a retired module keeps its name', () => {
    const choices = moduleChoices([MODULE.hrms, MODULE.tasks], [{ link: MODULE.hrms.link }, { link: '/module/old', label: 'Old module' }, { link: '/module/old', label: 'Old module' }, { link: '/module/unnamed' }, { link: '' }])

    assert.deepEqual(choices.map((choice) => [choice.link, choice.label]), [[MODULE.hrms.link, 'HRMS'], [MODULE.tasks.link, 'Task management'], ['/module/old', 'Old module'], ['/module/unnamed', '/module/unnamed']])
  })
})

describe('rows that fold', () => {
  const held = (over: Partial<ReturnType<typeof blankLine>>) => ({ ...blankLine(), ...over })

  it('says in words what a folded change still holds, in the order detail, action, pull requests', () => {
    assert.equal(rowCue(held({ detail: 'Some detail' })), 'Detail')
    assert.equal(rowCue(held({ detail: 'x', admin_action: 'Do this' })), 'Detail, action')
    assert.equal(rowCue(held({ admin_action: 'Do this' })), 'Action')
    assert.equal(rowCue(held({ refs: 'hp_erp#1' })), 'Pull requests')
    assert.equal(rowCue(held({ detail: 'x', admin_action: 'y', refs: 'z' })), 'Detail, action, pull requests')
  })

  it('says nothing for a change that holds nothing, and counts spaces as nothing', () => {
    assert.equal(rowCue(held({})), null)
    assert.equal(rowCue(held({ detail: '   ', admin_action: ' ', refs: ' ' })), null)
  })

  it('names the rows whose error is in a part a folded row hides, by position, and no others', () => {
    const errors = {
      title: 'Give the release a title',
      'items.0.title': 'Say what changed',
      'items.2.refs': 'Write pull requests like hp_erp#677',
      'items.2.detail': 'The detail can be at most 600 characters',
      'items.5.admin_action': 'Too long',
      'docs.1.body': 'Write the doc, or remove it',
      'docs.1.title': 'Give the doc a title',
      'docs.3.title': 'Give the doc a title',
    }

    assert.deepEqual(rowsWithHiddenErrors(errors, 'items'), [2, 5], 'the title of a change is on the folded row, so a title error does not open it')
    assert.deepEqual(rowsWithHiddenErrors(errors, 'docs'), [1], 'only the text of a doc is folded away')
    assert.deepEqual(rowsWithHiddenErrors({}, 'items'), [])
    assert.deepEqual(rowsWithHiddenErrors({ 'items.x.refs': 'no', 'items.1.unknown': 'no' }, 'items'), [])
  })
})

describe('where the keyboard goes after a row moves', () => {
  it('stays on the button that was pressed until the row reaches the end it was heading for, and then goes to the other one', () => {
    // Four rows. A row that moved up to position 2 can move up again; one that reached 0 cannot.
    assert.equal(buttonAfterMove(-1, 2, 4), 'up')
    assert.equal(buttonAfterMove(-1, 1, 4), 'up')
    assert.equal(buttonAfterMove(-1, 0, 4), 'down', 'at the top the up button is disabled')
    assert.equal(buttonAfterMove(1, 1, 4), 'down')
    assert.equal(buttonAfterMove(1, 2, 4), 'down')
    assert.equal(buttonAfterMove(1, 3, 4), 'up', 'at the bottom the down button is disabled')
    assert.equal(buttonAfterMove(-1, 0, 2), 'down')
    assert.equal(buttonAfterMove(1, 1, 2), 'up')
  })
})
