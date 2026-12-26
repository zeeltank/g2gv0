/**
 * THE HR SIDE OF THE OUTSIDE-GUEST DOOR: "Add guest" and "Access details" (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5). The REAL dialogs, the REAL service and the REAL api client
 * run in a fake browser; only the network is replaced, so every request is on record.
 *
 * EXPECTED, written before the assertions:
 *   who         an administrator and HR see "Access details" beside a guest's name; a recruiter reads the words and has no button, and the call is never made for them (the dialog is not mounted)
 *   the details ONE read when the dialog opens: the Interview ID, the passcode, when the access ends, the state in words, whether it was opened; the LINK is built in the BROWSER from the
 *               address the screen is open at (a server's own front-end address is not used and not even sent)
 *   copy        "Copy all" puts one block of text on the clipboard (no candidate, no job, no score) and says "Copied" in words; each detail has its own copy button
 *   new details a plain warning first (the old ones stop working at once, also for a guest who is signed in), then the call; the screen shows the new passcode
 *   switch off  a plain warning first, then the call; the state reads "switched off" and the button goes off
 *   e-mail      "Send e-mail" asks the server; when it did not go, the server's reason is printed and the button is off, and the details can still be copied (e-mail off is not a dead end)
 *   add         a name and an address; a plain refusal for a person who has an account; the answer says whether the details were e-mailed and why not; the passcode is never on that screen
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/candidate-assessment-page.test.tsx */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReactElement } from 'react'
import { afterEach, describe, it } from 'node:test'
import { typeInto } from '../fields/dom-helpers'
import { cleanup, harness } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'

afterEach(async () => {
  await cleanup()
})

const INTERVIEW = 5
const GUEST = 9
const EMAIL_OFF = 'E-mail is not switched on for this organisation, so nothing was sent. Copy the details and send them yourself.'

const DETAILS = {
  participant_id: GUEST, name: 'Dr. Rao', email: 'rao@outside.example.test', access_id: 'IV-ABCD2345', passcode: 'ABCD-2KQ7', expires_at: '2027-03-13T12:00:00+00:00', state: 'active',
  last_opened_at: null as string | null, locked_until: null as string | null, emailed_at: null as string | null,
}

const answer = (data: unknown, message = ''): Reply => ({ status: 200, body: { status: true, message, data } })
const refuse = (status: number, message: string, code = 'rule'): Reply => ({ status, body: { status: false, message, code } })

interface Server {
  details?: Partial<typeof DETAILS>
  regenerate?: Partial<typeof DETAILS>
  revoke?: Partial<typeof DETAILS>
  resend?: { sent: boolean; reason: string | null }
  add?: Reply
}

const hrOf = (server: Server) => (call: Call): Reply | null => {
  const found = /^\/api\/interview-schedules\/(\d+)\/(guests|participants\/(\d+)\/(access|regenerate|revoke|resend))$/.exec(call.path)
  if (!found || call.method !== 'POST') return null
  const action = found[4] ?? 'guests'

  if (action === 'guests') {
    return server.add ?? answer({ participant: { id: GUEST, name: String(call.body?.name), kind: 'guest', access_state: 'active', opened: false }, email_sent: false, email_reason: EMAIL_OFF }, 'Guest added. The details were not e-mailed.')
  }
  if (action === 'access') return answer({ access: { ...DETAILS, ...server.details } })
  if (action === 'regenerate') return answer({ access: { ...DETAILS, passcode: 'ZZZZ-9999', ...server.regenerate } }, 'New details made.')
  if (action === 'revoke') return answer({ access: { ...DETAILS, state: 'revoked', ...server.revoke } }, 'Switched off.')

  return answer(server.resend ?? { sent: true, reason: null })
}

type Dialogs = typeof import('../../components/domain/talent/interviews/interview-guest-dialogs')

/** The REAL dialogs in a fake browser where an administrator is signed in; `build` makes the element to draw. */
async function mount(server: Server, build: (t: Awaited<ReturnType<typeof harness>>, dialogs: Dialogs, spy: { changed: number; closed: number; added: number }) => ReactElement) {
  const t = await harness({ delegate: hrOf(server) })
  const dialogs = require('../../components/domain/talent/interviews/interview-guest-dialogs') as Dialogs
  const copied: string[] = []
  const spy = { changed: 0, closed: 0, added: 0 }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (value: string) => { copied.push(value) } }, configurable: true })

  await t.mount(build(t, dialogs, spy))
  await t.k.tick(60)

  return { ...t, copied, spy }
}

type Mounted = Awaited<ReturnType<typeof mount>>

const accessDialog = (server: Server = {}) =>
  mount(server, (t, dialogs, spy) =>
    t.k.h(dialogs.GuestAccessDialog, { interviewId: INTERVIEW, participantId: GUEST, name: 'Dr. Rao', onClose: () => { spy.closed += 1 }, onChanged: () => { spy.changed += 1 } }))

const text = (t: Mounted) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const hrCalls = (t: Mounted) => t.server.log.filter((call) => call.path.startsWith('/api/interview-schedules/')).map((call) => `${call.method} ${call.path.replace('/api/interview-schedules/', '')}`)
const button = (t: Mounted, label: string) => t.k.withText(label) as HTMLButtonElement | null

async function press(t: Mounted, label: string, ms = 60) {
  const target = button(t, label)
  assert.ok(target !== null, `a button named "${label}"`)
  await t.k.click(target!)
  await t.k.tick(ms)
}

describe('who sees the access details', () => {
  it('shows the button beside a guest to administrators and HR, and to nobody else, who read only the words', async () => {
    const { canSeeGuestDetails } = require('../../services/talent/interview-guests') as typeof import('../../services/talent/interview-guests')

    for (const [role, sees] of [['administrator', true], ['hr_manager', true], ['hr_executive', true], ['recruiter', false], ['employee', false], ['department_head', false], ['auditor', false], ['executive', false], [null, false]] as const) {
      assert.equal(canSeeGuestDetails(role), sees, String(role))
    }

    for (const [role, sees] of [['administrator', true], ['recruiter', false]] as const) {
      const t = await mount({}, (h, dialogs) =>
        h.k.h('ul', null, h.k.h('li', null, 'Dr. Rao: not yet', h.k.h(dialogs.GuestAccessNote, { name: 'Dr. Rao', accessState: 'active', opened: false, canSeeDetails: canSeeGuestDetails(role), onShowDetails: () => undefined }))))

      assert.ok(text(t).includes('Dr. Rao: not yet; guest, access on, not opened yet'), role + ' reads where the access stands')
      assert.equal(t.k.withText('Access details') !== null, sees, role)
      assert.equal(hrCalls(t).length, 0, 'the note asks the server for nothing')
      await cleanup()
    }
  })

  it('is mounted on the Recruitment screen for an administrator or HR only (the gate is in the source, so the call cannot be made for anybody else)', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'components', 'domain', 'talent', 'recruitment', 'recruitment-center.tsx'), 'utf8')

    assert.match(source, /const seesGuestDetails = canSeeGuestDetails\(user\?\.role\)/)
    assert.match(source, /guestAccess !== null && seesGuestDetails && <GuestAccessDialog/)
    assert.match(source, /canSeeDetails=\{seesGuestDetails\}/)
    assert.match(source, /canCancel && interview\.participants\.length > 0 && interview\.status !== 'Cancelled' && \(/, '"Add guest" is for administrator, HR and recruiter, for an interview that will still happen')
  })
})

describe('the access details', () => {
  it('asks the server ONCE, and shows the ID, the passcode, the end, the state in words and the link built from this address', async () => {
    const t = await accessDialog()

    assert.deepEqual(hrCalls(t), [`POST ${INTERVIEW}/participants/${GUEST}/access`])
    assert.equal(t.server.log.filter((call) => call.path.endsWith('/access'))[0].body && Object.keys(t.server.log.filter((call) => call.path.endsWith('/access'))[0].body!).length, 0, 'nothing is sent with it')
    assert.equal(t.k.one('[data-testid="guest-id"]')?.textContent, 'IV-ABCD2345')
    assert.equal(t.k.one('[data-testid="guest-passcode"]')?.textContent, 'ABCD-2KQ7')
    assert.equal(t.k.one('[data-testid="guest-link"]')?.textContent, `${t.k.w.location.origin}/interview?id=IV-ABCD2345`, 'built here, from the address this screen is open at')

    const body = text(t)
    for (const expected of ['Access details', 'Dr. Rao, guest interviewer', 'The access is on.', 'Not opened yet.', '13 Mar 2027', 'rao@outside.example.test', 'Make new details', 'Switch off', 'Copy all', 'Send e-mail']) {
      assert.ok(body.includes(expected), expected)
    }
    assert.ok(!body.includes('!'), 'no exclamation mark')
  })

  it('says in words that it was opened, locked, ended or switched off', async () => {
    for (const [details, words] of [
      [{ last_opened_at: '2027-03-10T12:00:00+00:00' }, 'Last opened on 10 Mar 2027.'],
      [{ state: 'locked' }, 'Locked for a while: too many wrong passcodes were typed.'],
      [{ state: 'expired' }, 'The access has ended. Make new details to give this guest three more days.'],
      [{ state: 'revoked' }, 'The access is switched off. Make new details to switch it on again.'],
    ] as const) {
      const t = await accessDialog({ details })
      assert.ok(text(t).includes(words), words)
      await cleanup()
    }
  })

  it('shows no dead link, ID, passcode or hand-out button once the access is switched off, and still offers new details', async () => {
    // seen in a real browser run (26 Dec 2026): after "Switch off" the dialog kept showing the old details and the buttons that hand them out, none of which can work any more
    const t = await accessDialog({ details: { state: 'revoked' } })
    const body = text(t)

    assert.ok(body.includes('The access is switched off. Make new details to switch it on again.'))
    assert.equal(t.k.one('[data-testid="guest-link"]'), null)
    assert.equal(t.k.one('[data-testid="guest-id"]'), null)
    assert.equal(t.k.one('[data-testid="guest-passcode"]'), null)
    assert.equal(t.k.withText('Copy all'), null, 'nothing to hand out')
    assert.equal(t.k.withText('Send e-mail'), null)
    assert.ok(!body.includes('ABCD-2KQ7') && !body.includes('IV-ABCD2345'), 'the dead details are not on the screen')
    assert.ok(t.k.withText('Make new details') !== null, 'new details bring the access back')
    assert.equal((t.k.withText('Switch off') as HTMLButtonElement).disabled, true, 'it cannot be switched off twice')
    assert.ok(body.includes('13 Mar 2027') && body.includes('rao@outside.example.test'), 'the end of the access and the e-mail stay')
  })

  it('prints a plain sentence and offers a second try when it cannot be read, and reads again only when asked', async () => {
    const dropped = await harness({ delegate: () => ({ status: 200, body: {}, dropped: true }) })
    const dialogs = require('../../components/domain/talent/interviews/interview-guest-dialogs') as Dialogs
    await dropped.mount(dropped.k.h(dialogs.GuestAccessDialog, { interviewId: INTERVIEW, participantId: GUEST, name: 'Dr. Rao', onClose: () => undefined }))
    await dropped.k.tick(60)

    assert.ok((dropped.k.w.document.body.textContent ?? '').includes('The server could not be reached. Check your connection and try again.'), 'a plain sentence')
    assert.ok(dropped.k.withText('Try again') !== null)
    const asked = dropped.server.log.filter((call) => call.path.endsWith('/access')).length
    assert.equal(asked, 1, 'one read, and no more until the person asks')
  })

  it('copies one block with the link, the ID, the passcode and the end, and nothing about the candidate, and says Copied in words', async () => {
    const t = await accessDialog()

    assert.ok(button(t, 'Copy all') !== null)
    await press(t, 'Copy all')

    assert.deepEqual(t.copied, [[
      'Guest interviewer access for Dr. Rao',
      `Open this page: ${t.k.w.location.origin}/interview?id=IV-ABCD2345`,
      'Interview ID: IV-ABCD2345',
      'Passcode: ABCD-2KQ7',
      'The access ends on 13 Mar 2027.',
    ].join('\n')])
    assert.ok(button(t, 'Copied') !== null, 'the button says Copied in words')

    // each detail has its own copy button, named for what it copies
    const named = (label: string) => t.k.all('button').find((one) => one.getAttribute('aria-label') === label)!
    await t.k.click(named('Copy the Interview ID'))
    await t.k.click(named('Copy the passcode'))
    await t.k.click(named('Copy the link'))
    await t.k.tick(30)
    assert.deepEqual(t.copied.slice(1), ['IV-ABCD2345', 'ABCD-2KQ7', `${t.k.w.location.origin}/interview?id=IV-ABCD2345`])

    for (const leak of ['candidate', 'Candidate', 'score', 'salary', 'Mathematics']) assert.ok(!t.copied[0].includes(leak), leak)
  })

  it('says it could not copy when the browser refuses, and the details are still there to read', async () => {
    const t = await accessDialog()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied') } }, configurable: true })

    await press(t, 'Copy all')
    assert.ok(button(t, 'Could not copy') !== null)
    assert.equal(t.k.one('[data-testid="guest-passcode"]')?.textContent, 'ABCD-2KQ7')
  })
})

describe('making new details and switching off', () => {
  it('warns first in plain words, changes nothing until it is confirmed, then shows the new passcode and tells the list', async () => {
    const t = await accessDialog()
    await press(t, 'Make new details')

    assert.deepEqual(hrCalls(t), [`POST ${INTERVIEW}/participants/${GUEST}/access`], 'nothing yet: only a warning')
    assert.ok(text(t).includes('The old ID and passcode stop working at once, also for a guest who is signed in now'))
    assert.ok(button(t, 'Keep the old ones') !== null)

    await press(t, 'Keep the old ones')
    assert.equal(hrCalls(t).length, 1)
    assert.ok(button(t, 'Make new details') !== null, 'back to the two buttons')

    await press(t, 'Make new details')
    await press(t, 'Make new details')   // the confirm button carries the same words
    assert.deepEqual(hrCalls(t), [`POST ${INTERVIEW}/participants/${GUEST}/access`, `POST ${INTERVIEW}/participants/${GUEST}/regenerate`])
    assert.equal(t.k.one('[data-testid="guest-passcode"]')?.textContent, 'ZZZZ-9999')
    assert.ok(text(t).includes('New details are made. The old ID and passcode no longer work.'))
    assert.equal(t.spy.changed, 1, 'the list is asked again')
  })

  it('warns first, then switches off: the state reads switched off and the button goes off', async () => {
    const t = await accessDialog()
    await press(t, 'Switch off')

    assert.ok(text(t).includes('This guest will no longer be able to open the interview, and a guest who is signed in now is signed out.'))
    assert.equal(hrCalls(t).length, 1)

    await press(t, 'Switch off')
    assert.deepEqual(hrCalls(t).slice(1), [`POST ${INTERVIEW}/participants/${GUEST}/revoke`])
    assert.ok(text(t).includes('The access is switched off.'))
    assert.equal((button(t, 'Switch off') as HTMLButtonElement).disabled, true, 'it cannot be switched off twice')
    assert.equal(t.spy.changed, 1)

    // making new details switches it on again, and says so before it does
    await press(t, 'Make new details')
    assert.ok(text(t).includes('It also switches the access on again.'))
  })

  it('shows the server\'s plain sentence and keeps what it had when a change is refused', async () => {
    const refused = await harness({ delegate: (call) => (call.path.endsWith('/revoke') ? refuse(422, 'This person signs in with their own account.') : hrOf({})(call)) })
    const dialogs = require('../../components/domain/talent/interviews/interview-guest-dialogs') as Dialogs
    await refused.mount(refused.k.h(dialogs.GuestAccessDialog, { interviewId: INTERVIEW, participantId: GUEST, name: 'Dr. Rao', onClose: () => undefined }))
    await refused.k.tick(60)
    await refused.k.click(refused.k.withText('Switch off')!)
    await refused.k.click(refused.k.withText('Switch off')!)
    await refused.k.tick(60)

    const body = (refused.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
    assert.ok(body.includes('This person signs in with their own account.'))
    assert.ok(body.includes('The access is on.'), 'what was shown stays shown')
  })
})

describe('sending the e-mail', () => {
  it('says it was e-mailed when it was', async () => {
    const t = await accessDialog({ resend: { sent: true, reason: null } })
    await press(t, 'Send e-mail')

    assert.deepEqual(hrCalls(t).slice(1), [`POST ${INTERVIEW}/participants/${GUEST}/resend`])
    assert.ok(text(t).includes('The details were e-mailed to the guest.'))
    assert.equal((button(t, 'Send e-mail') as HTMLButtonElement).disabled, false)
  })

  it('prints the server\'s reason when it did not go and turns the button off, and Copy all still works (e-mail off is not a dead end)', async () => {
    const t = await accessDialog({ resend: { sent: false, reason: EMAIL_OFF } })
    await press(t, 'Send e-mail')

    assert.equal(t.k.one('[data-testid="mail-reason"]')?.textContent, `The e-mail was not sent. ${EMAIL_OFF}`)
    assert.equal((button(t, 'Send e-mail') as HTMLButtonElement).disabled, true)

    await press(t, 'Copy all')
    assert.equal(t.copied.length, 1)
    assert.ok(button(t, 'Copied') !== null)
  })
})

describe('adding a guest', () => {
  const addDialog = (server: Server = {}) =>
    mount(server, (t, dialogs, spy) => t.k.h(dialogs.AddGuestDialog, { interviewId: INTERVIEW, onClose: () => { spy.closed += 1 }, onAdded: () => { spy.added += 1 } }))

  const fill = async (t: Mounted, name: string, email: string) => {
    const box = (label: string) => t.k.all('input').find((input) => t.k.w.document.querySelector(`label[for="${input.id}"]`)?.textContent?.trim() === label)!
    await typeInto(t.k, box('Name'), name)
    await typeInto(t.k, box('E-mail'), email)
  }

  it('needs a name and an address before it can be pressed and sends exactly those two (and the e-mail wish)', async () => {
    const t = await addDialog()
    assert.equal((button(t, 'Add guest') as HTMLButtonElement).disabled, true)

    await fill(t, 'Dr. Asha Rao', 'not-an-address')
    assert.equal((button(t, 'Add guest') as HTMLButtonElement).disabled, true, 'an address with no domain is not sent')

    await fill(t, 'Dr. Asha Rao', 'asha@outside.example.test')
    assert.equal((button(t, 'Add guest') as HTMLButtonElement).disabled, false)
    await press(t, 'Add guest')

    const call = t.server.log.find((one) => one.path.endsWith('/guests'))!
    assert.equal(call.path, `/api/interview-schedules/${INTERVIEW}/guests`)
    assert.deepEqual(Object.keys(call.body!).sort(), ['email', 'name'])
    assert.equal(t.spy.added, 1, 'the list is asked again')
  })

  it('says whether the details were e-mailed and, when not, why and what to do, and never shows a passcode', async () => {
    const t = await addDialog()
    await fill(t, 'Dr. Asha Rao', 'asha@outside.example.test')
    await press(t, 'Add guest')

    const result = t.k.one('[data-testid="add-guest-result"]')!.textContent ?? ''
    assert.ok(result.includes('Dr. Asha Rao was added.'))
    assert.ok(result.includes('The details were not e-mailed.'))
    assert.ok(result.includes(EMAIL_OFF))
    assert.ok(result.includes('Open Access details to copy them and send them yourself.'))
    assert.ok(!/\b[A-Z2-9]{4}-[A-Z2-9]{4}\b/.test(text(t)), 'no passcode on this screen')
    assert.ok(button(t, 'Add another guest') !== null && button(t, 'Done') !== null)
  })

  it('says it was e-mailed when it was, and sends the wish not to e-mail when the box is cleared', async () => {
    const sent = await addDialog({ add: answer({ participant: { id: GUEST, name: 'Dr. Asha Rao', kind: 'guest', access_state: 'active', opened: false }, email_sent: true, email_reason: null }) })
    await fill(sent, 'Dr. Asha Rao', 'asha@outside.example.test')
    await press(sent, 'Add guest')
    assert.ok((sent.k.one('[data-testid="add-guest-result"]')!.textContent ?? '').includes('The details were e-mailed to them.'))
    await cleanup()

    const quiet = await addDialog()
    await fill(quiet, 'Dr. Asha Rao', 'asha@outside.example.test')
    await quiet.k.click(quiet.k.one('input[type="checkbox"]')!)
    await press(quiet, 'Add guest')
    assert.deepEqual(quiet.server.log.find((one) => one.path.endsWith('/guests'))!.body, { name: 'Dr. Asha Rao', email: 'asha@outside.example.test', send_email: false })
  })

  it('prints the plain refusal for a person who has an account and stays open with the typing kept', async () => {
    const t = await addDialog({ add: refuse(422, 'This person has an account. Add them as an employee.', 'has_account') })
    await fill(t, 'Asha Employee', 'asha@example.test')
    await press(t, 'Add guest')

    assert.equal(t.k.one('[role="alert"]')?.textContent, 'This person has an account. Add them as an employee.')
    assert.ok(t.k.one('[data-testid="add-guest-result"]') === null)
    assert.equal(t.spy.added, 0)
    assert.equal(t.spy.closed, 0, 'the dialog stays open')
  })
})
