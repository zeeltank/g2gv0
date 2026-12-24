import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, textOf, typeInto, type Opened } from './kit'
import { detailFixture, levelFixture, livePreviewFixture, previewFor, refusal } from './fake-client'
import type { PreviewResult } from '@/types/master-setup'

/**
 * The area screen in a fake browser with a fake server: the header (whether it is in use, who it applies to), the preview that is the test, the bar that saves, a refused save,
 * the groups a rule applies to, the history, turning on, a person who may only look, and the phone. The fake answers the preview from the payload it is sent.
 */

const input = (e: Opened, path: string) => e.field(path) as HTMLInputElement
const amount = (e: Opened) => input(e, 'leave_types.12.amount')
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const saveCalls = (e: Opened) => e.fake.callsTo('saveChange')
const rowOfField = (e: Opened, path: string) => e.field(path).closest('.grid') as HTMLElement

/** The payload of a Save, read back. */
const sentAmount = (e: Opened, index = 0) => ((saveCalls(e)[index].args[1] as { payload: { leave_types: Record<string, { amount: number }> } }).payload.leave_types['12'].amount)

const withSales = () => {
  const base = detailFixture()
  const sales = levelFixture({ scope_type: 'department', scope_id: 5, applies_to: 'the Sales department' })

  return detailFixture({ levels: [...base.levels, sales] })
}

describe('the area screen: the header and what this does', () => {
  afterEach(disposeAll)

  it('says what the area is, whether it is in use, and who it applies to, in four places and no more', async () => {
    const e = await openArea()
    assert.equal(textOf(e.root().querySelector('h2')), 'Leave policy')
    assert.match(textOf(e.root().querySelector('[data-chip]')), /^Not turned on$/)
    assert.match(e.text(), /Saved, but not in use yet\. People still get leave the old way\./)
    assert.match(e.text(), /How many days of leave people get and what happens to the days they do not use/)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)')
    assert.ok(e.named('History'))
    assert.ok(bar(e), 'the bar that saves')
  })

  it('shows the server’s own sentences, the year of a typical person, and the arithmetic, and follows a change', async () => {
    const e = await openArea()
    const panel = e.root().querySelector('section[aria-labelledby]') as HTMLElement
    assert.match(textOf(panel), /What this does/)
    assert.match(textOf(panel), /Everyone gets 21 days on 1 April each year\./)
    assert.match(textOf(panel), /124 people × 21 days a year/)
    assert.match(textOf(panel), /Balance today 17 days\. 4 days used\. 21 days arrive on 1 Apr 2027\. 5 days carry over\./)
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as { user_id?: number }).user_id, undefined, 'a typical person: no one is named')

    await e.typeDays('leave_types.12.amount', '24')
    await e.quiet()
    assert.match(textOf(panel), /Everyone gets 24 days on 1 April each year\./)
    assert.match(textOf(panel), /124 people × 24 days a year/)
    assert.match(textOf(panel), /Now 17 days, new 20 days/, 'the rule in force next to the new one')
  })

  it('puts aria-live on the sentences alone, never on the picture', async () => {
    const e = await openArea()
    const live = e.k.all('[aria-live="polite"]')
    assert.equal(live.length, 1)
    assert.match(textOf(live[0]), /Everyone gets 21 days/)
    assert.ok(live[0].querySelector('svg') === null)
  })

  it('swaps in a named person, found by name with the department beside it, and says which rule they follow', async () => {
    const e = await openArea()
    const box = e.labelled('Show for') as HTMLInputElement
    assert.equal(box.value, 'A typical person')

    await e.k.click(box)
    await typeInto(e.k, box, 'Priya')
    await e.quiet(500)
    const options = e.k.all('[role="option"]')
    assert.deepEqual(options.map(textOf), ['A typical person', 'Priya Shah, Sales', 'Priyanka Rao, Support'])

    await e.k.click(options[1])
    await e.quiet(200)
    assert.equal((e.labelled('Show for') as HTMLInputElement).value, 'Priya Shah, Sales')
    assert.match(e.text(), /Priya Shah follows the rule for the Sales department\./)
    const last = e.fake.callsTo('previewPolicy').at(-1)!.args[1] as { user_id?: number }
    assert.equal(last.user_id, 41, 'the server is asked about her, by her number, which the screen never shows')
    assert.ok(!e.text().includes('41'))
  })

  it('opens the one-row preview on a phone, and shows only a line until it is opened', async () => {
    const e = await openArea({ phone: true })
    const toggle = e.named('Show what this does')!
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    const body = e.k.one(`#${toggle.getAttribute('aria-controls')}`)!
    assert.ok(body.className.includes('hidden'), 'collapsed')
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Everyone gets 21 days on 1 April each year\./)

    await e.k.click(toggle)
    assert.ok(!body.className.split(' ').includes('hidden'), 'open in place')
    assert.equal(e.named('Hide what this does')!.getAttribute('aria-expanded'), 'true')
  })
})

describe('the area screen: the preview is debounced and the old question is withdrawn', () => {
  afterEach(disposeAll)

  it('asks once, a moment after the last change, and not on every key', async () => {
    // A long wait, because typing in a fake browser is slow: what is tested is that the keys that come within the wait make one question, not four.
    const e = await openArea({ props: { previewDelayMs: 1500 } })
    await e.quiet(2400)
    assert.deepEqual(askedAmounts(e), [21], 'the first answer, for the rules as they were opened')

    for (const text of ['2', '25', '25.', '25.5']) await typeInto(e.k, amount(e), text)
    assert.deepEqual(askedAmounts(e).filter((days) => days !== 21), [], 'no question about a number that was typed has gone out yet')
    await e.quiet(2400)
    assert.deepEqual(askedAmounts(e).filter((days) => days !== 21), [25.5], 'one question, for the last thing typed')
  })

  it('withdraws the question that is still out when the next change is made, and keeps the last answer on screen meanwhile', async () => {
    const e = await openArea({
      handlers: {
        previewPolicy: (key, body, signal) => {
          const days = Number((body.payload as { leave_types: Record<string, { amount: number }> }).leave_types['12'].amount)
          // A question about 30 days is never answered, as a slow server would not.
          if (days === 30) return new Promise<PreviewResult>(() => undefined)
          return Promise.resolve(previewFor(body))
        },
      },
    })

    await e.typeDays('leave_types.12.amount', '30')
    await e.quiet(100)
    const asked = e.fake.callsTo('previewPolicy')
    const slow = asked.at(-1)!
    assert.equal(slow.signal!.aborted, false, 'still waiting for an answer')
    assert.match(e.text(), /Everyone gets 21 days on 1 April each year\./, 'the last answer stays on screen')
    assert.equal((e.k.one('[aria-busy="true"]')) !== null, true, 'and is marked as out of date')
    assert.equal(e.save().disabled, true, 'Save waits for the answer')

    await e.typeDays('leave_types.12.amount', '31')
    assert.equal(slow.signal!.aborted, true, 'the old question was withdrawn as soon as the rules changed')
    await e.quiet(100)
    assert.match(e.text(), /Everyone gets 31 days on 1 April each year\./)
    assert.equal(e.save().disabled, false)
  })

  it('disables Save from the first key until the answer is in', async () => {
    const e = await openArea({ props: { previewDelayMs: 400 } })
    assert.equal(e.save().disabled, true, 'nothing has changed')

    await typeInto(e.k, amount(e), '22')
    assert.equal(e.save().disabled, true, 'a question is on its way')
    assert.match(textOf(bar(e)), /Checking/)
    await e.quiet(700)
    assert.equal(e.save().disabled, false)
    assert.doesNotMatch(textOf(bar(e)), /Checking/)
  })
})

/** The days each question to the server was about, in the order they were asked. (21 is the rule in force: it is asked once, for "now", when a change begins.) */
function askedAmounts(e: Opened): number[] {
  return e.fake.callsTo('previewPolicy').map((call) => (call.args[1] as { payload: { leave_types: Record<string, { amount: number }> } }).payload.leave_types['12'].amount)
}

describe('the area screen: the bar that saves', () => {
  afterEach(disposeAll)

  it('says how many people, from when, and that approved leave is not changed', async () => {
    const e = await openArea()
    assert.match(textOf(bar(e)), /^124 people, from ?Next leave year \(1 Apr 2027\).*Approved leave is not changed\./)
    const choose3 = (bar(e).querySelector('select') as HTMLSelectElement)
    assert.deepEqual(Array.from(choose3.options).map((option) => option.text), ['Next leave year (1 Apr 2027)', 'Today', 'Pick a date'])
    assert.equal(choose3.value, 'next', 'a rule that is in force changes from the next leave year')
  })

  it('starts a first rule today, because there is nothing yet to protect', async () => {
    const e = await openArea({ detail: detailFixture({ levels: [], has_organisation_policy: false, live: null }) })
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
  })

  it('saves a new change for the day chosen, with the rules as they stand, and says so', async () => {
    const e = await openArea()
    await e.typeDays('leave_types.12.amount', '24')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saveCalls(e).length, 1)
    const body = saveCalls(e)[0].args[1] as { scope_type: string; scope_id: number; state: string; effective_from: string }
    assert.deepEqual({ scope_type: body.scope_type, scope_id: body.scope_id, state: body.state, effective_from: body.effective_from }, { scope_type: 'organisation', scope_id: 0, state: 'set', effective_from: '2027-04-01' })
    assert.equal(sentAmount(e), 24)
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 1 Apr 2027\./)
    assert.equal(e.dirty.at(-1), false, 'nothing is waiting to be saved any more')
    assert.equal(amount(e).value, '24', 'the form does not flip back to the old rules while the screen reads them again')
    assert.equal(e.save().disabled, true)
    assert.ok(e.fake.callsTo('getArea').length >= 2, 'the area was read again')
  })

  it('starts the change today when asked, and on a date the person picks, never earlier', async () => {
    const e = await openArea()
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)

    await choose(e.k, bar(e).querySelector('select')!, 'today')
    await e.quiet()
    await e.press('Save')
    assert.equal((saveCalls(e)[0].args[1] as { effective_from: string }).effective_from, '2026-12-21')
  })

  it('refuses a day before today in the bar itself, before the server is asked', async () => {
    const e = await openArea()
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)
    await choose(e.k, bar(e).querySelector('select')!, 'date')
    await e.quiet()
    const date = bar(e).querySelector('input[type="date"]') as HTMLInputElement
    assert.equal(date.min, '2026-12-21')
    await typeInto(e.k, date, '2026-12-01')
    await e.quiet()
    assert.match(textOf(bar(e)), /Choose today or a later day\./)
    assert.equal(e.save().disabled, true)

    await typeInto(e.k, date, '2027-02-01')
    await e.quiet()
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.equal((saveCalls(e)[0].args[1] as { effective_from: string }).effective_from, '2027-02-01')
  })

  it('discards the changes on Cancel and says nothing was saved', async () => {
    const e = await openArea()
    await e.typeDays('leave_types.12.amount', '30')
    await e.quiet(100)
    await e.press('Cancel')
    assert.equal(amount(e).value, '21')
    assert.equal(saveCalls(e).length, 0)
    assert.equal(e.dirty.at(-1), false)
  })

  it('keeps the page from hiding a control behind the bar: the page scrolls with padding as tall as the bar', async () => {
    const proto = (await import('../scaffolds/dom-test-kit')).w.HTMLElement.prototype
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get: () => 72 })
    const e = await openArea()
    assert.equal(e.doc().documentElement.style.scrollPaddingBottom, '72px')
    await e.k.unmount()
    assert.equal(e.doc().documentElement.style.scrollPaddingBottom, '', 'put back when the screen goes')
    delete (proto as unknown as { offsetHeight?: unknown }).offsetHeight
  })

  it('has no bar for a person who may only look, and says so', async () => {
    const e = await openArea({ detail: detailFixture({ can_edit: false }) })
    assert.ok(bar(e) === null)
    assert.match(e.text(), /You can look but not change\. Ask your administrator\./)
    assert.equal(amount(e).disabled, true)
  })
})

describe('the area screen: a refused save', () => {
  afterEach(disposeAll)

  const refuseWith = (errors: Record<string, string>) => ({
    saveChange: () => {
      throw refusal(errors)
    },
  })

  it('puts the server’s sentence next to the field it is about, lists them above, and moves focus to the first', async () => {
    const e = await openArea({ handlers: refuseWith({ 'leave_types.12.carry_cap': 'Say how many days carry over.', 'leave_types.12.notice_days': 'Notice cannot be more than 365 days.' }) })
    await e.typeDays('leave_types.12.amount', '24')
    await e.quiet(100)
    await e.press('Save')

    const carry = input(e, 'leave_types.12.carry_cap')
    assert.match(textOf(rowOfField(e, 'leave_types.12.carry_cap')), /Say how many days carry over\./, 'next to the carry limit')
    assert.equal(carry.getAttribute('aria-invalid'), 'true')
    const described = carry.getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Say how many days carry over\./, 'a screen reader reads it with the field')
    assert.ok(e.doc().activeElement === carry, 'focus is on the first invalid field')

    // The second sentence is about a field that was folded away: it opens, and the sentence is next to it.
    assert.match(textOf(rowOfField(e, 'leave_types.12.notice_days')), /Notice cannot be more than 365 days\./)

    const summary = e.k.one('[role="alert"]')!
    assert.match(textOf(summary), /This could not be saved Say how many days carry over\. Notice cannot be more than 365 days\./)
    assert.equal(e.dirty.at(-1), true, 'what was typed is kept')
    assert.equal(amount(e).value, '24')
    assert.equal(e.save().disabled, false, 'and can be saved again once fixed')
  })

  it('opens the leave type a sentence is about and focuses its field', async () => {
    const e = await openArea({ handlers: refuseWith({ 'leave_types.13.amount': 'Enter days from 0 to 366.' }) })
    await e.press('Sick leave · not set')
    await e.choosing('Every month')
    await e.press('Casual leave')
    assert.equal(textOf(e.k.one('[role="tab"][aria-selected="true"]')), 'Casual leave')
    await e.press('Save')

    assert.equal(textOf(e.k.one('[role="tab"][aria-selected="true"]')), 'Sick leave', 'the tab with the problem is open')
    assert.ok(e.doc().activeElement === input(e, 'leave_types.13.amount'), "focus is on the field the server named")
    assert.match(textOf(rowOfField(e, 'leave_types.13.amount')), /Enter days from 0 to 366\./)
  })

  it('puts a sentence about the day next to the day, and focuses it', async () => {
    const e = await openArea({ handlers: refuseWith({ effective_from: 'A change cannot start before today.' }) })
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)
    await e.press('Save')
    assert.ok(e.doc().activeElement === bar(e).querySelector('select'), "focus is on the field the server named")
    assert.match(textOf(bar(e)), /A change cannot start before today\./)
  })

  it('puts focus on the summary when no field can take it', async () => {
    const e = await openArea({ handlers: refuseWith({ rules: 'A rule needs at least one leave type.' }) })
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)
    await e.press('Save')
    assert.ok(e.doc().activeElement === e.k.one('[role="alert"]'), "focus is on the field the server named")
  })

  it('takes the old sentences away as soon as the person changes a rule', async () => {
    const e = await openArea({ handlers: refuseWith({ 'leave_types.12.carry_cap': 'Say how many days carry over.' }) })
    await e.typeDays('leave_types.12.amount', '24')
    await e.quiet(100)
    await e.press('Save')
    assert.match(e.text(), /Say how many days carry over\./)

    await e.typeDays('leave_types.12.carry_cap', '6')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Say how many days carry over\./)
  })

  it('shows the server’s sentences about a rule while it is being written, and keeps Save from sending what it would refuse', async () => {
    const e = await openArea({
      handlers: {
        previewPolicy: (key, body) => {
          const days = (body.payload as { leave_types: Record<string, { amount: number }> }).leave_types['12'].amount
          if (days > 100) throw refusal({ 'leave_types.12.amount': 'Enter days from 0 to 100.' })
          return Promise.resolve(previewFor(body))
        },
      },
    })
    await e.typeDays('leave_types.12.amount', '150')
    await e.quiet(120)
    assert.match(textOf(rowOfField(e, 'leave_types.12.amount')), /Enter days from 0 to 100\./)
    assert.match(e.text(), /Fix the rules marked on the left to see what this does\./)
    assert.equal(e.save().disabled, true)

    await e.typeDays('leave_types.12.amount', '15')
    await e.quiet(120)
    assert.doesNotMatch(e.text(), /Enter days from 0 to 100\./)
    assert.equal(e.save().disabled, false)
  })

  it('says a refusal that is not about a field in words and never in a status code', async () => {
    for (const [status, pattern] of [[403, /You do not have access to this\. Ask your administrator\./], [429, /That was too fast\. Wait a moment and try again\./], [0, /The server could not be reached\. Check your connection and try again\./]] as const) {
      const e = await openArea({
        handlers: {
          saveChange: () => {
            throw refusal({}, status)
          },
        },
      })
      await e.typeDays('leave_types.12.amount', '22')
      await e.quiet(100)
      await e.press('Save')
      assert.match(e.text(), pattern)
      assert.ok(!/\b(403|429|422|status|forbidden)\b/i.test(e.text()), `no code for ${status}`)
      assert.equal(e.dirty.at(-1), true)
      await disposeAll()
    }

    const gone = await openArea({
      handlers: {
        saveChange: () => {
          throw refusal({}, 401)
        },
      },
    })
    await gone.typeDays('leave_types.12.amount', '22')
    await gone.quiet(100)
    await gone.press('Save')
    assert.equal((gone.named('Sign in again') as HTMLAnchorElement).getAttribute('href'), '/login')
  })
})

describe('the area screen: no right, and a failed read', () => {
  afterEach(disposeAll)

  it('says the plain sentence for a person who may not open the area (403), without a code and without Try again', async () => {
    const e = await openArea({ handlers: { getArea: () => { throw refusal({}, 403) } } })
    assert.match(e.text(), /You do not have access to this\. Ask your administrator\./)
    assert.ok(!/403|forbidden/i.test(e.text()))
    assert.ok(e.named('Try again') === null)
  })

  it('says a failed read in words and reads again when asked', async () => {
    let attempts = 0
    const e = await openArea({
      handlers: {
        getArea: async () => {
          attempts += 1
          if (attempts === 1) throw new Error('boom')
          return detailFixture()
        },
      },
    })
    assert.match(e.text(), /That did not work\. Try again in a moment\./)
    await e.press('Try again')
    assert.equal(textOf(e.root().querySelector('h2')), 'Leave policy')
  })

  it('says there is no screen for an area it cannot open, instead of a blank page', async () => {
    const e = await openArea({ props: { areaKey: 'task.priorities' } })
    assert.match(e.text(), /This setting cannot be opened on this screen yet\./)
    assert.ok(e.named('All settings'))
  })

  it('goes back to the list, and asks before throwing changes away', async () => {
    const e = await openArea()
    await e.press('All settings')
    assert.deepEqual(e.opened, [null], 'nothing was changed, so it goes at once')

    await e.typeDays('leave_types.12.amount', '23')
    await e.quiet(100)
    await e.press('All settings')
    assert.deepEqual(e.opened, [null], 'a question first')
    assert.match(textOf(alertDialog(e)), /Leave without saving\? You changed rules that are not saved\. Leaving discards them\./)
    await e.press('Discard changes', alertDialog(e)!)
    assert.deepEqual(e.opened, [null, null])
  })
})

describe('the area screen: who the rule applies to', () => {
  afterEach(disposeAll)

  it('lists the groups that have a rule from the server’s levels, with how many people each reaches', async () => {
    const e = await openArea({ detail: withSales() })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    const levels = Array.from(dialog(e)!.querySelectorAll('li[data-level]'))
    assert.deepEqual(levels.map((level) => textOf(level.querySelector('p'))), ['Everyone 124 people', 'The Sales department 12 people'])
    assert.match(textOf(levels[0]), /Applies now/)
    assert.match(textOf(levels[0]), /You are changing the rule for everyone\./)
    assert.equal(e.named('Edit the rule for everyone')!.hasAttribute('disabled'), true, 'it is the one on screen')
    assert.equal(e.named('Edit the rule for the Sales department')!.hasAttribute('disabled'), false)
  })

  it('offers no exception for an area that is only ever one rule for everyone', async () => {
    const e = await openArea({ detail: detailFixture({ scopes: ['organisation'] }) })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    assert.doesNotMatch(textOf(dialog(e)), /Add an exception/, 'the area lists only the organisation level')
    assert.match(textOf(dialog(e)), /Everyone/)
  })

  it('shows names on request, never numbers', async () => {
    const e = await openArea({ detail: withSales() })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Show who')
    assert.match(textOf(dialog(e)), /Anita Joshi, Ravi Menon and 122 more/)
  })

  it('changes to the rule of a group when its Edit is pressed, with that group’s own rules and count', async () => {
    const detail = withSales()
    const e = await openArea({ detail })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Edit the rule for the Sales department')
    assert.ok(dialog(e) === null, 'the drawer closes')
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: The Sales department (12)')
    assert.match(e.text(), /You are changing the rule for the Sales department\./)
    assert.match(textOf(bar(e)), /^12 people, from/)

    await e.typeDays('leave_types.12.amount', '25')
    await e.quiet(100)
    await e.press('Save')
    const body = saveCalls(e)[0].args[1] as { scope_type: string; scope_id: number }
    assert.deepEqual({ scope_type: body.scope_type, scope_id: body.scope_id }, { scope_type: 'department', scope_id: 5 })
  })

  it('adds an exception from the lists the server gives: departments that have none yet, categories only when the organisation keeps them, and people by name', async () => {
    const e = await openArea({ detail: withSales() })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    assert.match(textOf(dialog(e)), /Add an exception/)
    const kinds = Array.from(dialog(e)!.querySelectorAll('label')).filter((label) => label.querySelector('input[type="radio"]')).map(textOf)
    assert.deepEqual(kinds, ['A department', 'A category', 'One person'])

    const select = e.labelled('Department', dialog(e)!) as HTMLSelectElement
    assert.deepEqual(Array.from(select.options).map((option) => option.text), ['Choose', 'Support'], 'Sales already has one')
    assert.equal(e.named('Add exception', dialog(e)!)!.hasAttribute('disabled'), true)
    await choose(e.k, select, '6')
    await e.quiet()
    await e.press('Add exception', dialog(e)!)

    assert.ok(dialog(e) === null)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: The Support department (8)')
    assert.match(e.text(), /The form now shows a rule for the Support department\. It is not saved yet\./)
    assert.equal(amount(e).value, '21', 'it starts as a copy of the rule for everyone')
  })

  it('leaves a category out when the organisation keeps none', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ pickers: { ...base.pickers, category_field: false } }) })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    const kinds = Array.from(dialog(e)!.querySelectorAll('label')).filter((label) => label.querySelector('input[type="radio"]')).map(textOf)
    assert.deepEqual(kinds, ['A department', 'One person'])
  })

  it('asks "Change for all 124" or "Only for the Support department" once a rule is in force and an exception is picked, and saves where it is told', async () => {
    const e = await openArea({ detail: withSales() })
    const pickSupport = async () => {
      await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
      await e.quiet()
      await choose(e.k, e.labelled('Department', dialog(e)!), '6')
      await e.quiet()
      await e.press('Add exception', dialog(e)!)
    }

    await pickSupport()
    const choices = Array.from(bar(e).querySelectorAll('label')).map(textOf)
    assert.deepEqual(choices, ['Only for the Support department', 'Change for all 124'])
    assert.equal(e.radio('Only for the Support department').checked, true, 'it starts on the group that was picked')

    await e.typeDays('leave_types.12.amount', '23')
    await e.quiet(100)
    assert.match(textOf(bar(e)), /8 people, from/)
    await e.choosing('Change for all 124')
    assert.match(textOf(bar(e)), /124 people, from/)
    await e.press('Save')
    const body = saveCalls(e)[0].args[1] as { scope_type: string }
    assert.equal(body.scope_type, 'organisation', 'saved for everyone')
  })

  it('ends an exception after asking, as a change that sends the group back to the rule for everyone', async () => {
    const e = await openArea({ detail: withSales() })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('End exception: the Sales department')
    assert.match(textOf(alertDialog(e)), /End the exception for the Sales department\? the Sales department follows the rule for everyone again, from today\. The exception stays in the history\./)
    assert.equal(saveCalls(e).length, 0, 'not before the answer')
    await e.press('End exception', alertDialog(e)!)

    assert.equal(saveCalls(e).length, 1)
    const body = saveCalls(e)[0].args[1] as { scope_type: string; scope_id: number; state: string; payload?: unknown; effective_from: string }
    assert.deepEqual({ ...body }, { scope_type: 'department', scope_id: 5, state: 'inherit', effective_from: '2026-12-21' })
    assert.match(e.text(), /The exception for the Sales department has ended\./)
  })

  it('asks first to set the rule for everyone when there is none, and offers no exception before it', async () => {
    const e = await openArea({ detail: detailFixture({ levels: [], has_organisation_policy: false, live: null }) })
    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    assert.match(textOf(dialog(e)), /Save the rule for everyone first\. Then you can add exceptions\./)
    assert.ok(e.named('Add exception', dialog(e)!) === null)
  })

  it('on a phone says it in one line, with the day, and puts the day’s choice in the sheet', async () => {
    const e = await openArea({ phone: true })
    assert.equal(textOf(e.root().querySelector('[data-applies-chip-phone]')), 'Everyone (124) · from 1 Apr', 'nothing drafted: the day the saved rule started, not the day of a change nobody is making')
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip-phone]')), 'Everyone (124) · change from 1 Apr 2027', 'a draft: its own day, called a change')
    await e.k.click(e.root().querySelector('[data-applies-chip-phone]') as HTMLElement)
    await e.quiet()
    assert.match(textOf(dialog(e)), /From when/)
    assert.ok(dialog(e)!.querySelector('select'), 'the day is chosen here on a phone')
  })

  it('on a phone, the bar is one line and the long sentence is asked before saving', async () => {
    const e = await openArea({ phone: true })
    await e.typeDays('leave_types.12.amount', '22')
    await e.quiet(100)
    assert.equal(textOf(bar(e)), '124 people · from 1 Apr 2027 Save')
    assert.ok(bar(e).querySelector('select') === null)

    await e.press('Save')
    assert.equal(saveCalls(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 1 Apr 2027\. Approved leave is not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saveCalls(e).length, 1)
  })
})

describe('the area screen: history', () => {
  afterEach(disposeAll)

  it('lists every change, newest first, in the same sentences, and what each one changed', async () => {
    const e = await openArea()
    await e.press('History')
    const entries = Array.from(dialog(e)!.querySelectorAll('li[data-change]'))
    assert.deepEqual(entries.map((entry) => entry.getAttribute('data-change')), ['2', '1'])
    assert.match(textOf(entries[0]), /^12 Dec, Anita Applies from 1 Apr 2027 Casual leave: 21 days a year → 24 days a year/)
    assert.doesNotMatch(textOf(entries[0]), /Casual leave: extra days unpaid/, 'only what changed')
    assert.match(textOf(entries[1]), /^20 Mar, Ravi Applies from 1 Apr/)
    assert.match(textOf(entries[1]), /First saved Everyone gets 21 days on 1 April each year\./)
    assert.match(textOf(entries[1]), /Note: First setup/)
    assert.deepEqual(e.fake.callsTo('getHistory')[0].args[1], { scope_type: 'organisation', scope_id: 0 })
  })

  it('draws the typical person’s year before and after a change on request', async () => {
    const e = await openArea()
    await e.press('History')
    const first = dialog(e)!.querySelector('li[data-change="2"]') as HTMLElement
    const before = e.fake.callsTo('previewPolicy').length
    await e.press('See the year', first)
    const strips = Array.from(first.querySelectorAll('svg[role="img"]'))
    assert.deepEqual(strips.map((svg) => textOf(svg.querySelector('title'))), ['Before', 'After'])
    assert.equal(e.fake.callsTo('previewPolicy').length, before + 2)
  })

  it('does not rewrite the past: "Use this again" puts the rules back in the form, and saving them is a new change', async () => {
    const e = await openArea()
    await e.press('History')
    await e.press('Use the rules from 12 Dec again')
    assert.ok(dialog(e) === null)
    assert.equal(amount(e).value, '24')
    assert.match(e.text(), /The rules from that day are back in the form\. Check them, then save\./)
    assert.equal(saveCalls(e).length, 0, 'nothing was saved by pressing it')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(sentAmount(e), 24)
  })

  it('says a history that is empty or could not be read', async () => {
    const empty = await openArea({ handlers: { getHistory: async () => [] } })
    await empty.press('History')
    assert.match(textOf(dialog(empty)), /No changes have been saved yet\./)
    await disposeAll()

    const broken = await openArea({ handlers: { getHistory: () => { throw new Error('boom') } } })
    await broken.press('History')
    assert.match(textOf(dialog(broken)), /The history could not be loaded\./)
  })
})

describe('the area screen: turning on', () => {
  afterEach(disposeAll)

  it('offers Turn on for an area that is saved and not in use, and shows what would happen before anything does', async () => {
    const e = await openArea()
    await e.press('Turn on')
    assert.match(textOf(dialog(e)), /Turn on Leave policy/)
    assert.match(textOf(dialog(e)), /What people start with Person Leave Left now Used By the new rules Priya Shah Casual leave 12 21 Ravi Menon ?Changes from 9 days to 11 days\. The new rule counts his joining month ?Casual leave 9 11/)
    assert.doesNotMatch(textOf(dialog(e)), /Balances that change/, 'a person who is in the first table is not listed again in a second one')
    assert.equal(e.fake.callsTo('turnOn').length, 0)

    await e.press('Turn on for 124 people', dialog(e)!)
    assert.deepEqual(e.fake.callsTo('turnOn')[0].args, ['leave.policy', '2026-12-21', 'legacy'], 'the way people start is the one the server preselected')
    assert.match(e.text(), /Leave policy is on for 124 people from 21 Dec\./)
    assert.ok(dialog(e) === null)
  })

  it('keeps "Balances that change" for a change that has no row in the first table', async () => {
    const e = await openArea({ handlers: { getLivePreview: async () => livePreviewFixture({ differences: [{ person: 'Meera Joshi', leave_type: 'Sick leave', old: 3, new: 5, reason: 'She joined in the middle of the year' }] }) } })
    await e.press('Turn on')
    assert.match(textOf(dialog(e)), /Balances that change .* Meera Joshi Sick leave 3 days → 5 days ?She joined in the middle of the year/)
    assert.doesNotMatch(textOf(dialog(e)), /Changes from/, 'nobody in the first table has a changed balance, so no row carries a sentence')
  })

  it('cannot be confirmed while the server lists a reason, and says the reason in words', async () => {
    const e = await openArea({ handlers: { getLivePreview: async () => ({ ready: false, blockers: ['Two people have no joining date.'], people: 124, modes: [], default_mode: null, opening: [], differences: [] }) } })
    await e.press('Turn on')
    assert.match(textOf(dialog(e)), /Not ready to turn on Two people have no joining date\./)
    assert.equal((e.named('Turn on for 124 people', dialog(e)!) as HTMLButtonElement).disabled, true)
  })

  it('takes the first step of turning on right after the first save, because a saved rule nobody uses does nothing', async () => {
    const e = await openArea({ detail: detailFixture({ levels: [], has_organisation_policy: false }) })
    await e.choosing('Once a year')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saveCalls(e).length, 1)
    assert.match(textOf(dialog(e)), /Turn on Leave policy/)
    assert.equal((e.fake.callsTo('turnOn').length), 0, 'asked, not done')
  })

  it('shows no Turn on where the server says this area has no on / off (404), and an area with none shows no state to turn', async () => {
    const e = await openArea({ handlers: { getLivePreview: () => { throw refusal({}, 404) } } })
    assert.ok(e.named('Turn on') === null)
    await disposeAll()

    const none = await openArea({ detail: detailFixture({ live: null }) })
    assert.ok(none.named('Turn on') === null)
    assert.equal(none.fake.callsTo('getLivePreview').length, 0, 'it is not even asked')
    assert.doesNotMatch(none.text(), /Not turned on/)
  })

  it('turns off after asking, and keeps the saved rules', async () => {
    const e = await openArea({ detail: detailFixture({ live: { live: true, from: '2026-04-01' } }) })
    assert.match(textOf(e.root().querySelector('[data-chip]')), /^On from 1 Apr$/)
    await e.press('Turn off')
    assert.match(textOf(alertDialog(e)), /Turn off Leave policy\? Leave policy stops being used .* Your saved rules are kept\./)
    assert.equal(e.fake.callsTo('turnOff').length, 0)
    await e.press('Turn off', alertDialog(e)!)
    assert.equal(e.fake.callsTo('turnOff').length, 1)
    assert.match(e.text(), /Leave policy is off\. Your saved rules are kept\./)
  })
})

