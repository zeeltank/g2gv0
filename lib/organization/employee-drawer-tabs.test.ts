import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { choose, settle, typeInto } from '../fields/dom-helpers'
import { answering, buttonNamed, byLabel, DIRECTORY_PATH, LISTS, openPart, PERSON, press, profileHarness, sentenceBeside } from './employee-drawer-kit'
import type { CertificateState, EmployeeCertificate, HistoryItem } from '../../services/organization/employee-record'

/**
 * The drawer's tabs that read from the server, each as a person meets it: the real tab in a fake browser, only the network replaced. What is proved is what is said when the
 * server answers, refuses or does not know the route, and that nothing is shown that the server hid.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function open(respond: Responder) {
  const screen = await screenKit({ pathname: DIRECTORY_PATH, respond })
  active = screen
  return screen
}

const envelope = (data: unknown) => ({ status: 1, message: 'ok', data })
const refused = (code: number, message: string) => ({ status: 0, message, __status: code })
const is = (call: Call, suffix: string) => call.path.endsWith(suffix)

/* ── History ───────────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('History tab', () => {
  const item = (id: string, occurred_at: string, over: Partial<HistoryItem> = {}): HistoryItem => ({
    id, group: 'job', occurred_at, title: 'Department changed', changes: [{ label: 'Department', from: 'Science', to: 'Commerce', hidden: false }], note: null, actor: { id: 2, name: 'Asha Patel' }, ...over,
  })
  const SINCE = { profile: '2026-03-12 10:00:00', address: null, job: '2026-03-12 10:00:00', reporting: null, status: null, schedule: null, transfer: null, emergency: null, responsibility: null }
  const page = (items: HistoryItem[], next: string | null = null) => envelope({ items, next_cursor: next, recorded_since: SINCE })

  async function mount(respond: Responder) {
    const screen = await open(respond)
    const { HistoryTab } = await import('../../components/domain/organization/edit-employee/history-tab')
    await screen.mount(screen.k.h(HistoryTab, { employee: PERSON }), 60)
    await settle(screen.k, 6)
    return screen
  }

  it('says that a hidden personal detail changed, and never shows its values', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/history') ? page([
      item('a', '2026-12-23 14:05:00', {
        group: 'profile', title: 'Personal details changed',
        changes: [
          { label: 'Address line 1', from: '12 Example Street', to: '14 Example Street', hidden: true },
          { label: 'Mobile number', from: '9876543210', to: '9123456789', hidden: false },
        ],
      }),
    ]) : undefined))

    const text = screen.k.bodyText()
    assert.match(text, /Address line 1: changed/)
    assert.doesNotMatch(text, /Example Street/, 'a value the server hid is not printed, whatever arrived')
    assert.match(text, /Mobile number: 9876543210 → 9123456789/, 'a value that is shown is shown whole')
  })

  it('writes the date once for each day, the time on every row, who did it, the reason, and when recording began', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/history') ? page([
      item('a', '2026-12-23 14:05:00'),
      item('b', '2026-12-23 09:30:00', { group: 'transfer', title: 'Transferred', changes: [], note: 'Moved to the Surat campus' }),
      item('c', '2026-12-22 17:45:00', { actor: null }),
    ]) : undefined))

    const text = screen.k.bodyText()
    assert.equal((text.match(/23 Dec 2026/g) ?? []).length, 1, 'two rows on one day, one date')
    assert.equal((text.match(/22 Dec 2026/g) ?? []).length, 1)
    for (const time of ['14:05', '09:30', '17:45']) assert.ok(text.includes(time), time)
    assert.match(text, /by Asha Patel/)
    assert.match(text, /Reason: Moved to the Surat campus/)
    assert.match(text, /Department: Science → Commerce/)
    assert.match(text, /Recorded since 12 Mar 2026/)
  })

  it('reads the next page when asked, and stops offering more at the end', async () => {
    const screen = await mount((call) => {
      if (!is(call, '/employee-record/7/history')) return undefined
      return call.query.get('cursor') === 'c2' ? page([item('c', '2026-12-20 08:00:00', { title: 'Status changed', changes: [] })]) : page([item('a', '2026-12-23 14:05:00')], 'c2')
    })
    assert.ok(buttonNamed(screen.k, 'Show more'))
    assert.doesNotMatch(screen.k.bodyText(), /Status changed/)

    await press(screen.k, 'Show more')

    assert.match(screen.k.bodyText(), /Status changed/)
    assert.match(screen.k.bodyText(), /Department changed/, 'the first page stays')
    assert.equal(buttonNamed(screen.k, 'Show more'), undefined)
    assert.equal(screen.to('/history').length, 2)
    assert.equal(screen.to('/history')[1].query.get('cursor'), 'c2')
  })

  it('asks the server for one group when a group is chosen, and says so when a group has nothing', async () => {
    const screen = await mount((call) => {
      if (!is(call, '/employee-record/7/history')) return undefined
      return call.query.get('group') === 'transfer' ? page([]) : page([item('a', '2026-12-23 14:05:00')])
    })
    await press(screen.k, 'Transfers')

    assert.equal(screen.to('/history').at(-1)?.query.get('group'), 'transfer')
    assert.match(screen.k.bodyText(), /Nothing recorded under Transfers yet\./)
  })

  it('says it has nothing to show yet, in one sentence, for a person with no history', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/history') ? page([]) : undefined))
    assert.match(screen.k.bodyText(), /Nothing has been recorded for this person yet\./)
  })

  it('says the person has no access, in the words the product uses, and not the server’s', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/history') ? refused(403, 'This action is unauthorized.') : undefined))
    assert.match(screen.k.bodyText(), /You do not have access to this person's record\./)
    assert.doesNotMatch(screen.k.bodyText(), /unauthorized/)
    assert.ok(buttonNamed(screen.k, 'Try again'))
  })

  it('says a server without the route does not have it yet', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/history') ? refused(404, 'Not Found') : undefined))
    assert.match(screen.k.bodyText(), /This part is not available on this server yet\./)
  })
})

/* ── Certificates ──────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Certificates tab', () => {
  const certificate = (id: string, title: string, state: CertificateState, over: Partial<EmployeeCertificate> = {}): EmployeeCertificate => ({
    id, source: 'upload', title, issuer: null, number: null, issued_on: '2026-01-10', expires_on: '2027-01-10', state, days_to_expiry: null, library_document_id: null, download: null, ...over,
  })
  const ALL: EmployeeCertificate[] = [
    certificate('lms-1', 'Fire safety', 'valid', { source: 'lms', issuer: 'Example Academy', number: 'FS-1', download: { path: '/lms/certificates/1/download' } }),
    certificate('up-2', 'First aid', 'expiring', { days_to_expiry: 12, expires_on: '2027-01-04', library_document_id: 3, download: { path: '/documents/3/download' } }),
    certificate('up-3', 'Forklift licence', 'expired', { expires_on: '2026-02-01' }),
    certificate('up-4', 'Food hygiene', 'pending', { expires_on: null }),
    certificate('up-5', 'Old safety card', 'superseded'),
    certificate('up-6', 'Withdrawn card', 'revoked'),
  ]

  async function mount(respond: Responder, canEdit = true, libraryHref: string | null = null) {
    const screen = await open(respond)
    const { CertificatesTab } = await import('../../components/domain/organization/edit-employee/certificates-tab')
    await screen.mount(screen.k.h(CertificatesTab, { employee: PERSON, canEdit, libraryHref, onNotice: () => undefined }), 60)
    await settle(screen.k, 6)
    return screen
  }

  const list = (items: EmployeeCertificate[]) => (call: Call) => (is(call, '/employee-record/7/certificates')
    ? envelope({ items, counts: { total: items.length, valid: 1, expiring: 1, expired: 1 } })
    : undefined)

  it('shows the chip for each state in plain words', async () => {
    const screen = await mount(list(ALL))
    const text = screen.k.bodyText()
    for (const chip of ['Valid', 'Expires in 12 days', 'Expired', 'Pending', 'Replaced', 'Withdrawn']) assert.ok(text.includes(chip), chip)
    assert.match(text, /6 certificates · 1 expiring soon · 1 expired/)
    assert.match(text, /Expires soon means within 60 days\./, 'the window is explained once, while something is expiring')
    assert.match(text, /Example Academy · FS-1/)
    assert.match(text, /Issued 10 Jan 2026 · Expires 10 Jan 2027/)
  })

  it('offers the file only where there is one: View for a Library document, Download for a file the server serves', async () => {
    const screen = await mount(list(ALL))
    const viewers = screen.k.all('button[aria-label^="View "]').map((button) => button.getAttribute('aria-label'))
    const downloads = screen.k.all('button[aria-label^="Download "]').map((button) => button.getAttribute('aria-label'))
    assert.deepEqual(viewers, ['View First aid'])
    assert.deepEqual(downloads, ['Download Fire safety', 'Download First aid'])
  })

  it('links a certificate that is a Library document to that document, only where the menu grants the Library', async () => {
    const granted = await mount(list(ALL), true, '/documents')
    const links = granted.k.all('a').filter((link) => (link.textContent ?? '').trim() === 'Open in Library')
    assert.deepEqual(links.map((link) => link.getAttribute('href')), ['/documents?open=3'], 'one link, for the one certificate that has a Library document')
    assert.equal(links[0].getAttribute('aria-label'), 'Open First aid in Library')
    await disposeAll()
    active?.restore()

    const withheld = await mount(list(ALL), true, null)
    assert.equal(withheld.k.all('a').some((link) => (link.textContent ?? '').trim() === 'Open in Library'), false, 'no link to a screen the person cannot open')
  })

  it('says there are none yet, and does not print the legend, when nothing is expiring', async () => {
    const screen = await mount(list([]))
    assert.match(screen.k.bodyText(), /No certificates yet\./)
    assert.doesNotMatch(screen.k.bodyText(), /Expires soon means/)
  })

  it('offers Add certificate to HR and not to anybody else', async () => {
    const hr = await mount(list(ALL), true)
    assert.ok(buttonNamed(hr.k, 'Add certificate'))
    await disposeAll()
    active?.restore()

    const other = await mount(list(ALL), false)
    assert.equal(buttonNamed(other.k, 'Add certificate'), undefined)
  })

  it('says the person has no access to the certificates, in the product’s words', async () => {
    const screen = await mount((call) => (is(call, '/employee-record/7/certificates') ? refused(403, 'This action is unauthorized.') : undefined))
    assert.match(screen.k.bodyText(), /You do not have access to this person's certificates\./)
  })
})

/* ── Attendance ────────────────────────────────────────────────────────────────────────────────────────────────────────── */

// What the tab says about the person's schedule (and that a save never rewrites it) is proved in lib/hrms/shift-schedule-screens.test.tsx, next to the rest of the schedule.
describe('Attendance tab: who may see the month', () => {
  const WEEK = {
    monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0,
    monday_in_date: '09:00:00', monday_out_date: '18:00:00', tuesday_in_date: '09:00:00', tuesday_out_date: '18:00:00',
    wednesday_in_date: '09:00:00', wednesday_out_date: '18:00:00', thursday_in_date: '09:00:00', thursday_out_date: '18:00:00',
    friday_in_date: '09:00:00', friday_out_date: '18:00:00', saturday_in_date: '09:00:00', saturday_out_date: '14:00:00',
    sunday_in_date: null, sunday_out_date: null,
  }

  async function mount(month: unknown) {
    const screen = await open((call) => (is(call, '/employee-attendance-monthly-report') ? month : undefined))
    const { AttendanceTab } = await import('../../components/domain/organization/edit-employee/attendance-tab')
    await screen.mount(
      screen.k.h(AttendanceTab, { employee: { ...PERSON, ...WEEK }, canEdit: true, referenceData: null, detailsLoaded: true, onScheduleChanged: () => undefined, onRetry: () => undefined }),
      60,
    )
    await settle(screen.k, 8)
    return screen
  }

  it('says who may see the month when the server refuses it (403), in the product’s words and not the server’s', async () => {
    const screen = await mount(refused(403, 'You may only view your own attendance.'))
    assert.match(screen.k.bodyText(), /Only HR and the person themselves can see attendance\./)
    assert.doesNotMatch(screen.k.bodyText(), /You may only view your own attendance/)
    assert.equal(screen.to('/employee-attendance-monthly-report').length, 1, 'asked once, and no month was drawn behind the sentence')
  })

  it('says attendance is shown for active people when the server does not find the person (404)', async () => {
    const screen = await mount(refused(404, 'Employee not found'))
    assert.match(screen.k.bodyText(), /Attendance is shown for active people\./)
    assert.doesNotMatch(screen.k.bodyText(), /Employee not found/)
  })

  it('still shows the schedule above the sentence, so a refused month does not hide what the person is on', async () => {
    const screen = await mount(refused(403, 'You may only view your own attendance.'))
    assert.match(screen.k.bodyText(), /Mon–Fri 09:00–18:00 · Sat 09:00–14:00/)
  })
})

/* ── Emergency contacts ────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Emergency contacts', () => {
  const OPTIONS = {
    relationships: [{ code: 'spouse', label: 'Spouse' }, { code: 'other', label: 'Other' }],
    dial_codes: [{ country_code: 'IN', dial_code: '+91', name: 'India' }, { country_code: 'GB', dial_code: '+44', name: 'United Kingdom' }],
    reporting_methods: [],
    limits: { emergency_contacts: 5, responsibilities: 10 },
  }
  const contact = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    id, full_name: name, relationship: 'spouse', relationship_label: 'Spouse', relationship_other: null, phone_country_code: '+91', phone_number: '9876543210',
    alt_phone_country_code: null, alt_phone_number: null, email: null, is_primary: id === 1, ...over,
  })

  async function mount(items: ReturnType<typeof contact>[], canEdit = true) {
    const notes: string[] = []
    const screen = await open((call) => {
      if (is(call, '/employee-record/options')) return envelope(OPTIONS)
      if (is(call, '/employee-record/7/emergency-contacts')) {
        return call.method === 'GET' ? envelope({ items, can_edit: canEdit, max: 5 }) : envelope({ item: contact(9, 'Ravi Shah') })
      }
      return undefined
    })
    const { EmergencyContactsSection } = await import('../../components/domain/organization/edit-employee/profile/emergency-contacts-section')
    await screen.mount(screen.k.h(EmergencyContactsSection, { employeeId: 7, onNotice: (message: string) => { notes.push(message) } }), 60)
    await settle(screen.k, 6)
    return { ...screen, notes, posts: () => screen.calls.filter((call) => call.method === 'POST') }
  }

  it('refuses a nine-digit +91 number beside the box and sends nothing, then sends ten digits as digits only', async () => {
    const s = await mount([])
    await press(s.k, 'Add contact')
    await typeInto(s.k, byLabel(s.k, 'Full name') as Element, 'Ravi Shah')
    await choose(s.k, byLabel(s.k, 'Relationship') as Element, 'spouse')
    await typeInto(s.k, byLabel(s.k, 'Phone number') as Element, '987654321')
    await press(s.k, 'Save')

    assert.equal(s.posts().length, 0, 'nothing was sent')
    assert.equal(sentenceBeside(s.k, byLabel(s.k, 'Phone number')), 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.')

    await typeInto(s.k, byLabel(s.k, 'Phone number') as Element, '98765 43210')
    await press(s.k, 'Save')

    assert.equal(s.posts().length, 1)
    assert.deepEqual(s.posts()[0].body, {
      full_name: 'Ravi Shah', relationship: 'spouse', relationship_other: null, phone_country_code: '+91', phone_number: '9876543210',
      alt_phone_country_code: null, alt_phone_number: null, email: null, is_primary: false,
    })
    assert.deepEqual(s.notes, ['Contact added'])
  })

  it('lists each contact with the main one marked, and offers to add while there is room', async () => {
    const s = await mount([contact(1, 'Ravi Shah'), contact(2, 'Asha Patel', { phone_number: '9123456789' })])
    const text = s.k.bodyText()
    assert.match(text, /Ravi Shah\s*Main contact/)
    assert.match(text, /Spouse · \+91 9876543210/)
    assert.ok(buttonNamed(s.k, 'Add contact'))
    assert.ok(s.k.one('button[aria-label="Edit Asha Patel"]'))
    assert.ok(s.k.one('button[aria-label="Remove Asha Patel"]'))
  })

  it('says the limit instead of offering to add a sixth', async () => {
    const s = await mount([1, 2, 3, 4, 5].map((id) => contact(id, `Person ${id}`)))
    assert.equal(buttonNamed(s.k, 'Add contact'), undefined)
    assert.match(s.k.bodyText(), /You can keep up to 5 emergency contacts\./)
  })

  it('draws no way to change the list for somebody who may not change it', async () => {
    const s = await mount([contact(1, 'Ravi Shah')], false)
    assert.equal(buttonNamed(s.k, 'Add contact'), undefined)
    assert.equal(s.k.one('button[aria-label="Edit Ravi Shah"]'), null)
    assert.match(s.k.bodyText(), /Ravi Shah/)
  })
})

/* ── Reporting ─────────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Reporting', () => {
  const OPTIONS = {
    relationships: [], dial_codes: [{ country_code: 'IN', dial_code: '+91', name: 'India' }], reporting_methods: [{ value: 'direct', label: 'Direct' }],
    limits: { emergency_contacts: 5, responsibilities: 10 },
  }
  const person = (id: number, name: string, over: Record<string, unknown> = {}) => ({ id, name, employee_no: `E-${id}`, department: 'Science', ...over })
  const OVERVIEW = {
    manager: person(9, 'Ravi Shah'), method: null, chain: [person(4, 'Asha Patel')], direct_reports: [person(11, 'Kiran Joshi'), person(12, 'Dev Rao')], direct_report_count: 3,
    manager_receives: ['leave', 'expense claims', 'advances', 'travel'],
  }

  async function mount(overview: unknown, who: Record<string, unknown> = {}, lists = LISTS) {
    const screen = await open(answering([], false, (call) => {
      if (is(call, '/employee-record/options')) return envelope(OPTIONS)
      if (is(call, '/employee-record/7/reporting')) return envelope(overview)
      return undefined
    }))
    const Harness = await profileHarness()
    await screen.mount(screen.k.h(Harness, { employee: { ...PERSON, ...who }, lists }), 80)
    await openPart(screen.k, 'Reporting')
    await settle(screen.k, 6)
    return screen
  }

  const managerBox = (k: { one: (selector: string) => Element | null }) => k.one('[role="combobox"][aria-label="Reporting manager"]')

  it('names the manager the person has, even when the list of people to choose from does not carry them', async () => {
    const screen = await mount({ ...OVERVIEW, manager: person(12, 'Kiran Joshi') }, { reporting_manager_id: 12 })
    assert.equal((managerBox(screen.k)?.textContent ?? '').trim(), 'Kiran Joshi', 'the box says who it is, not "Choose a manager"')
  })

  it('does not offer the person as their own manager', async () => {
    const screen = await mount(OVERVIEW, {}, { ...LISTS, managers: [{ id: '7', name: 'Meera Shah', employee_no: 'E-7' }, { id: '9', name: 'Ravi Shah', employee_no: 'E-9' }] })
    await screen.k.click(managerBox(screen.k) as Element)
    const offered = screen.k.all('[role="option"]').map((option) => (option.textContent ?? '').trim())
    assert.ok(offered.some((entry) => entry.startsWith('Ravi Shah')))
    assert.ok(offered.some((entry) => entry.startsWith('No manager')))
    assert.equal(offered.some((entry) => entry.startsWith('Meera Shah')), false)
  })

  it('shows who is above them, who reports to them, and what their manager is asked to approve, as a few plain lines', async () => {
    const screen = await mount(OVERVIEW, { reporting_manager_id: 9 })
    const text = screen.k.bodyText()
    assert.match(text, /Reports to Ravi Shah · E-9 · Science/)
    assert.match(text, /Above them: Asha Patel/)
    assert.match(text, /3 people report to them/)
    assert.doesNotMatch(text, /Kiran Joshi/, 'names stay folded until asked for')
    assert.match(text, /Their manager is asked to approve: leave, expense claims, advances, travel/)

    await press(screen.k, 'Show names')
    assert.match(screen.k.bodyText(), /Kiran Joshi · E-11 · Science/)
    assert.match(screen.k.bodyText(), /and 1 more/)
  })

  it('keeps a way of reporting that is not on the list, and marks it as another way', async () => {
    const screen = await mount(OVERVIEW, { reporting_method: 'by letter' })
    const select = byLabel(screen.k, 'Reporting method') as HTMLSelectElement | null
    assert.equal(select?.value, 'by letter')
    assert.ok(screen.k.all('option').some((option) => (option.textContent ?? '').trim() === 'by letter (other)'))
  })
})
