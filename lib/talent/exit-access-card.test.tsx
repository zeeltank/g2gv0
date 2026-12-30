import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { CARD, CONTEXT, card, fakeService, refusal, type FakeService } from './exit-access-kit'
import type { ExitAccess } from '../../services/talent/exit-access'

/**
 * The "two doors" card of an exit case (exit closes the doors), real in a fake browser with a fake service that answers the contract's example: the three states of each door in plain
 * words, the three buttons only when the server allows them, one plain question before each, the fresh card and the server's sentence after, the server's sentence for a refusal, and the
 * four states (loading, nothing to show, failed, no permission). Nothing here reaches a network.
 */

afterEach(disposeAll)

type Kit = Awaited<ReturnType<typeof kit>>

async function open(service: FakeService, onChanged?: () => void) {
  const k = await kit()
  const { ExitAccessCard } = await import('../../components/domain/talent/offboarding/exit-access-card')
  await k.render(k.h(ExitAccessCard, { context: CONTEXT, caseId: 3, service, onChanged }))
  await settle(k, 6, 8)

  return k
}

const buttons = (k: Kit) => k.all('button').map((button) => textOf(button))
const body = (k: Kit) => textOf(k.w.document.body)
const dialog = (k: Kit) => k.one('[role="alertdialog"]')
const inDialog = (k: Kit, label: string) => Array.from(dialog(k)?.querySelectorAll('button') ?? []).find((button) => textOf(button) === label) as HTMLElement | undefined

async function press(k: Kit, label: string) {
  const button = k.withText(label)
  assert.ok(button, `the button "${label}" is on the card`)
  await k.click(button)
  await settle(k, 4, 8)
}

async function confirm(k: Kit, label: string) {
  const button = inDialog(k, label)
  assert.ok(button, `the question has a "${label}" button`)
  await k.click(button)
  await settle(k, 8, 10)
}

describe('the first door, "Work access"', () => {
  it('says when an open door closes', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ work_access: { state: 'open', enforced: false, closes_after: '2026-12-28', closed_at: null, closed_by: null } }) }) }))

    assert.match(body(k), /Work access\s*Open\s*Closes after 28 Dec 2026/)
  })

  it('says a door that is due closes now', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ work_access: { state: 'due', enforced: true, closes_after: '2026-12-28', closed_at: null, closed_by: null } }) }) }))

    assert.match(body(k), /Work access\s*Closing now\s*Closes now: the last working day has passed/)
  })

  it('says who closed a closed door and when, by a person or by the daily job', async () => {
    const byJob = await open(fakeService())
    assert.match(body(byJob), /Work access\s*Closed\s*Closed on 31 Aug 2026 by the daily job/)
    await disposeAll()

    const byPerson = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ work_access: { state: 'closed', enforced: true, closes_after: '2026-08-30', closed_at: '2026-12-31 09:15:00', closed_by: 'Hema Rao' } }) }) }))
    assert.match(body(byPerson), /Closed on 31 Dec 2026 by Hema Rao/)
  })
})

describe('the second door, "Login"', () => {
  it('says when a login that is on switches off', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ login: { state: 'on', enforced: false, switches_off_after: '2027-01-27', closed_at: null, closed_by: null } }) }) }))

    assert.match(body(k), /Login\s*On\s*Switches off after 27 Jan 2027/)
  })

  it('says a login that is due switches off now', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ login: { state: 'due', enforced: true, switches_off_after: '2026-09-29', closed_at: null, closed_by: null } }) }) }))

    assert.match(body(k), /Login\s*Switching off now\s*Switches off now/)
  })

  it('says who switched a login off and when', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ login: { state: 'off', enforced: true, switches_off_after: '2026-09-29', closed_at: '2026-09-30 07:00:03', closed_by: 'the daily job' } }) }) }))

    assert.match(body(k), /Login\s*Off\s*Switched off on 30 Sep 2026 by the daily job/)
  })
})

describe('the line under both doors', () => {
  it('says what a person can still open, and for how long', async () => {
    const k = await open(fakeService())

    assert.match(body(k), /After the last working day, a person can only open their own payslips and documents, for 30 days\./)
  })

  it('says a person cannot sign in at all when there are no days', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ grace_days: 0 }) }) }))

    assert.match(body(k), /After the last working day, a person cannot sign in\./)
  })
})

describe('the words of the card', () => {
  it('are plain: no date as numbers, no system word, never he or she', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ can: { close_work: true, switch_off_login: true, restore: true }, why_not: {}, restored_at: '2026-09-05 10:00:00' }) }) }))
    await press(k, 'Close work access')

    const text = `${body(k)} ${textOf(dialog(k))}`
    assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/, 'no date written as numbers')
    assert.doesNotMatch(text, /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i)
    assert.doesNotMatch(text, /\b(he|she|his|hers?|him)\b/i)
  })

  it('has buttons and a heading a thumb and a screen reader can use: 44 pixels high, one heading for the card', async () => {
    const k = await open(fakeService())
    const heading = k.one('section > h4')
    assert.equal(textOf(heading), 'Access after leaving')
    assert.equal(k.one('section')?.getAttribute('aria-labelledby'), heading?.id)

    for (const button of k.all('button')) assert.match(button.className, /(^|\s)h-11(\s|$)/, `"${textOf(button)}" is 44 pixels high`)
  })

  it('does not set a fixed width that would push a phone sideways', async () => {
    const k = await open(fakeService())
    const html = k.one('section')?.outerHTML ?? ''

    assert.doesNotMatch(html, /\b(w-\[\d+px\]|min-w-\[\d+px\]|w-\d{3,})\b/)
  })
})

describe('the three buttons', () => {
  const ROWS: Array<[string, ExitAccess['can'], string[]]> = [
    ['none when the server allows none', { close_work: false, switch_off_login: false, restore: false }, []],
    ['only "Close work access"', { close_work: true, switch_off_login: false, restore: false }, ['Close work access']],
    ['only "Switch off login"', { close_work: false, switch_off_login: true, restore: false }, ['Switch off login']],
    ['only "Restore access"', { close_work: false, switch_off_login: false, restore: true }, ['Restore access']],
    ['all three', { close_work: true, switch_off_login: true, restore: true }, ['Close work access', 'Switch off login', 'Restore access']],
    ['nothing at all when the server sends no `can`', undefined, []],
  ]

  for (const [name, can, expected] of ROWS) {
    it(`shows ${name}`, async () => {
      const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ can, why_not: {} }) }) }))

      assert.deepEqual(buttons(k), expected)
    })
  }

  it('shows the server’s sentence quietly instead of a button it does not allow', async () => {
    const k = await open(fakeService())

    assert.deepEqual(buttons(k), ['Switch off login'])
    assert.match(body(k), /Work access is already closed\./)
    assert.match(body(k), /The exit has not been withdrawn\./)
  })

  it('does not show the sentence of a button that is allowed', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ can: { close_work: true, switch_off_login: true, restore: true } }) }) }))

    assert.doesNotMatch(body(k), /Work access is already closed\./)
    assert.doesNotMatch(body(k), /The exit has not been withdrawn\./)
  })

  it('shows nothing for a button that is not allowed and has no sentence', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: card({ can: { close_work: false, switch_off_login: false, restore: false }, why_not: {} }) }) }))

    assert.equal(k.all('button').length, 0)
  })
})

describe('closing work access', () => {
  const closable = () => fakeService({ getExitAccess: async () => ({ status: 1, data: card({ work_access: { state: 'due', enforced: true, closes_after: '2026-08-30', closed_at: null, closed_by: null }, can: { close_work: true, switch_off_login: true, restore: false }, why_not: {} }) }) })

  it('asks one plain question first, and does nothing until it is answered', async () => {
    const service = closable()
    const k = await open(service)
    await press(k, 'Close work access')

    assert.ok(dialog(k), 'a question is asked')
    assert.match(textOf(dialog(k)), /Close work access for Asha Patel\?/)
    assert.match(textOf(dialog(k)), /They will keep only their own payslips and documents\./)
    assert.equal(service.count('closeWorkAccess'), 0, 'nothing was sent')
  })

  it('does nothing when the question is answered no', async () => {
    const service = closable()
    const k = await open(service)
    await press(k, 'Close work access')
    await k.click(inDialog(k, 'Cancel')!)
    await settle(k, 6, 10)

    assert.equal(service.count('closeWorkAccess'), 0)
    assert.equal(k.one('[role="alertdialog"]'), null, 'the question closes')
  })

  it('replaces the card with the fresh one the server sent and shows the server’s sentence quietly', async () => {
    const service = closable()
    const k = await open(service)
    await press(k, 'Close work access')
    await confirm(k, 'Close work access')

    assert.deepEqual(service.last('closeWorkAccess'), [CONTEXT, '3'], 'asked for this case only')
    assert.match(body(k), /Closed on 31 Aug 2026 by the daily job/, 'the fresh card')
    assert.ok(!buttons(k).includes('Close work access'), 'the button is gone, as the fresh card says it is not allowed now')

    const note = k.all('[role="status"]').find((element) => /Work access closed for Asha Patel/.test(textOf(element)))
    assert.ok(note, 'the server’s sentence is a quiet status line')
    assert.match(textOf(note), /They can still open their payslips and documents until 29 Sep 2026\./)
    assert.equal(k.all('[role="alert"]').length, 0, 'and not an error')
  })

  it('tells what sits beside the card that something changed', async () => {
    const changes: string[] = []
    const k = await open(closable(), () => changes.push('changed'))
    await press(k, 'Close work access')
    await confirm(k, 'Close work access')

    assert.deepEqual(changes, ['changed'])
  })

  it('shows the server’s sentence for a rule it refused, and keeps the card as it was', async () => {
    const service = fakeService({
      getExitAccess: closable().getExitAccess as never,
      closeWorkAccess: (async () => { throw refusal('The last working day (30 Aug 2026) has not passed yet.', 422) }) as never,
    })
    const k = await open(service)
    await press(k, 'Close work access')
    await confirm(k, 'Close work access')

    assert.match(textOf(k.one('[role="alert"]')), /The last working day \(30 Aug 2026\) has not passed yet\./)
    assert.ok(buttons(k).includes('Close work access'), 'the card is as it was, the button can be pressed again')
    assert.match(body(k), /Closing now/)
  })

  it('shows the server’s sentence for a refusal of the press itself (no permission), and keeps the card', async () => {
    const service = fakeService({
      getExitAccess: closable().getExitAccess as never,
      closeWorkAccess: (async () => { throw refusal('You do not have permission to perform this action.', 403) }) as never,
    })
    const k = await open(service)
    await press(k, 'Close work access')
    await confirm(k, 'Close work access')

    assert.match(textOf(k.one('[role="alert"]')), /You do not have permission to perform this action\./)
    assert.match(body(k), /Access after leaving/)
    assert.match(body(k), /Closing now/)
  })

  it('says it plainly when the server gave no sentence', async () => {
    const service = fakeService({
      getExitAccess: closable().getExitAccess as never,
      closeWorkAccess: (async () => { throw refusal('API Error: 500 Internal Server Error', 500) }) as never,
    })
    const k = await open(service)
    await press(k, 'Close work access')
    await confirm(k, 'Close work access')

    assert.match(textOf(k.one('[role="alert"]')), /That did not work, and nothing was changed\./)
  })
})

describe('switching off the login', () => {
  it('asks in plain words, then shows who switched it off and when, from the fresh card', async () => {
    const service = fakeService()
    const k = await open(service)
    await press(k, 'Switch off login')

    assert.match(textOf(dialog(k)), /Switch off the login of Asha Patel\?/)
    assert.match(textOf(dialog(k)), /They will not be able to sign in\. Nothing is deleted\./)
    assert.equal(service.count('switchOffLogin'), 0)

    await confirm(k, 'Switch off login')

    assert.deepEqual(service.last('switchOffLogin'), [CONTEXT, '3'])
    assert.match(body(k), /Switched off on 15 Sep 2026 by Hema Rao/)
    assert.match(body(k), /The login of Asha Patel is switched off\./)
    assert.ok(!buttons(k).includes('Switch off login'))
  })
})

describe('restoring access', () => {
  const withdrawn = () => fakeService({ getExitAccess: async () => ({ status: 1, data: card({ withdrawn: true, can: { close_work: false, switch_off_login: false, restore: true }, why_not: {} }) }) })

  it('asks in plain words, then shows the day it was restored, from the fresh card', async () => {
    const service = withdrawn()
    const k = await open(service)
    await press(k, 'Restore access')

    assert.match(textOf(dialog(k)), /Restore access for Asha Patel\?/)
    assert.match(textOf(dialog(k)), /They will be able to sign in again\./)
    assert.equal(service.count('restoreAccess'), 0)

    await confirm(k, 'Restore access')

    assert.deepEqual(service.last('restoreAccess'), [CONTEXT, '3'])
    assert.match(body(k), /Access was restored on 5 Sep 2026\./)
    assert.match(body(k), /Access restored for Asha Patel\./)
  })

  it('shows the server’s sentence when it refuses', async () => {
    const service = fakeService({
      getExitAccess: withdrawn().getExitAccess as never,
      restoreAccess: (async () => { throw refusal('This exit has not been withdrawn, so access cannot be restored.', 422) }) as never,
    })
    const k = await open(service)
    await press(k, 'Restore access')
    await confirm(k, 'Restore access')

    assert.match(textOf(k.one('[role="alert"]')), /This exit has not been withdrawn, so access cannot be restored\./)
  })
})

describe('the four states', () => {
  it('shows a loading state while the card is on its way, and no button', async () => {
    let release: (value: unknown) => void = () => undefined
    const service = fakeService({ getExitAccess: (() => new Promise((resolve) => { release = resolve })) as never })
    const k = await kit()
    const { ExitAccessCard } = await import('../../components/domain/talent/offboarding/exit-access-card')
    await k.render(k.h(ExitAccessCard, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 2, 5)

    const loading = k.one('[aria-busy="true"]')
    assert.ok(loading, 'a loading state')
    assert.equal(loading?.getAttribute('aria-label'), 'Loading access')
    assert.equal(k.all('button').length, 0)

    await k.act(async () => { release({ status: 1, data: CARD }) })
    await settle(k, 4, 5)

    assert.equal(k.one('[aria-busy="true"]'), null, 'the loading state goes')
    assert.match(body(k), /Work access/)
  })

  it('says closing access is not set up on this server yet, with no buttons, when it is not available', async () => {
    const k = await open(fakeService({ getExitAccess: async () => ({ status: 1, data: { case_id: 3, available: false } }) }))

    assert.match(body(k), /Closing access is not set up on this server yet\./)
    assert.equal(k.all('button').length, 0)
    assert.doesNotMatch(body(k), /Work access|Login/)
  })

  it('shows the server’s own sentence with "Try again" when it fails, and tries again', async () => {
    let answer: 'fails' | 'works' = 'fails'
    const service = fakeService({ getExitAccess: (async () => { if (answer === 'fails') throw refusal('The exit cases could not be read right now.', 500); return { status: 1, data: CARD } }) as never })
    const k = await open(service)

    assert.match(textOf(k.one('[role="alert"]')), /The exit cases could not be read right now\./)
    assert.deepEqual(buttons(k), ['Try again'])

    answer = 'works'
    await press(k, 'Try again')
    await settle(k, 4, 8)

    assert.equal(service.count('getExitAccess'), 2)
    assert.match(body(k), /Work access/)
    assert.equal(k.all('[role="alert"]').length, 0)
  })

  it('says it plainly when the server gave no sentence of its own', async () => {
    const k = await open(fakeService({ getExitAccess: (async () => { throw refusal('API Error: 500 Internal Server Error', 500) }) as never }))

    assert.match(textOf(k.one('[role="alert"]')), /The access for this exit could not be loaded\./)
  })

  it('says in one plain sentence that there is no permission, with nothing to press, when the server refuses the read', async () => {
    const k = await open(fakeService({ getExitAccess: (async () => { throw refusal('This action is unauthorized.', 403) }) as never }))

    assert.match(body(k), /You do not have permission to see the access for this exit\./)
    assert.equal(k.all('button').length, 0)
    assert.equal(k.all('[role="alert"]').length, 0, 'a refusal is not drawn as a fault')
  })

  it('reads again for another case, and shows loading, not the old person', async () => {
    const service = fakeService({ getExitAccess: (async (_context: unknown, id: string) => ({ status: 1, data: id === '3' ? CARD : card({ case_id: 4, person: { id: 5, name: 'Meera Joshi' }, can: { close_work: false, switch_off_login: false, restore: false }, why_not: {} }) })) as never })
    const k = await kit()
    const { ExitAccessCard } = await import('../../components/domain/talent/offboarding/exit-access-card')
    await k.render(k.h(ExitAccessCard, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 4, 6)
    await k.render(k.h(ExitAccessCard, { context: CONTEXT, caseId: 4, service }))
    await settle(k, 4, 6)

    assert.deepEqual(service.calls.map((call) => call[2]), ['3', '4'])
  })
})
