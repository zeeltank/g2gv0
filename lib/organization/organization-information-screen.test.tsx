import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { CITIES, STATES } from '../geo/geo-fixtures'

/**
 * The Organisation Profile tab as a person meets it: the real screen in a fake browser, the server as a small script that keeps its own state (the profile, the sister
 * companies) and records every request it is sent. Nothing here reads a database or sends anything anywhere.
 *
 * The company names, the address and the numbers are invented. The address is the one behind the screenshot that started this (no second line of its own).
 */

type Seen = { method: string; path: string; query: URLSearchParams; fields: Array<[string, string]>; files: Array<[string, string]>; json: unknown }
type Sister = { id: number; legal_name: string; cin: string | null; industry: string | null; registered_address: string | null; employee_count: string | null; logo: string | null; logo_url: string | null }

const SCREENSHOT = 'Shop 4, Sunrise Complex, Adajan Patiya, Surat, Gujarat'

const PROFILE = {
  id: 7,
  legal_name: 'Org A',
  cin: 'U00000GJ2014PTC000001',
  gstin: null,
  pan: null,
  organization_type: 'Private Limited',
  udyam_registration_no: null,
  registered_address: `${SCREENSHOT}, 395009, India`,
  registered_address_parts: { line1: 'Shop 4, Sunrise Complex', line2: 'Adajan Patiya', city: 'Surat', state: 'Gujarat', postal_code: '395009', country_code: 'IN', parsed: false },
  industry: 'Software',
  work_week: 'Mon,Tue,Wed,Thu,Fri',
  mobile_no: '9000012345',
  country_code: '+91',
  email: 'office@orga.example',
  website: 'https://orga.example',
}

const RK: Sister = { id: 301, legal_name: 'RK Infratel', cin: 'U00000GJ2010PTC000301', industry: 'Telecom', registered_address: 'Ring Road, Surat', employee_count: '40', logo: null, logo_url: null }
const MEERA: Sister = { id: 302, legal_name: 'Meera Textiles', cin: null, industry: 'Textiles', registered_address: null, employee_count: null, logo: null, logo_url: null }

type ServerState = {
  profile: Record<string, unknown> | null
  sisters: Sister[]
  nextId: number
  /** When set, removing a sister is refused with this sentence (409). */
  blockRemoval: string | null
  /** When set, saving a sister or the profile is refused with this sentence (422). */
  refuseSave: string | null
}

function fakeServer(over: Partial<ServerState> = {}) {
  const state: ServerState = { profile: { ...PROFILE }, sisters: [{ ...RK }, { ...MEERA }], nextId: 400, blockRemoval: null, refuseSave: null, ...over }
  const seen: Seen[] = []

  const ok = (body: unknown, status = 200) => ({ status, body })

  const handler = (call: Seen) => {
    const { path, method } = call
    const form = Object.fromEntries(call.fields)

    if (method === 'GET' && path.endsWith('/organization/profile')) {
      return ok({
        status: true,
        data: {
          profile: state.profile,
          sister_companies: state.sisters,
          identity: { name: 'Org A', short_code: 'ORGA', logo: null, logo_url: null, contact_person: null, mobile: null, email: null, institute_type: null, careers_slug: null, employee_count: 12 },
          organisation_types: ['Private Limited', 'LLP'],
        },
      })
    }
    if (method === 'POST' && path.endsWith('/organization/profile')) {
      if (state.refuseSave) return ok({ status: 0, message: state.refuseSave }, 422)
      // What the server does with the six keys: a key that is not there is a part that is empty.
      state.profile = {
        ...state.profile,
        legal_name: form.legal_name ?? null,
        mobile_no: form.mobile_no ?? null,
        country_code: form.country_code ?? '+91',
        registered_address: form.registered_address ?? null,
        registered_address_parts: {
          line1: form.registered_address_line1 ?? null,
          line2: form.registered_address_line2 ?? null,
          city: form.registered_city ?? null,
          state: form.registered_state ?? null,
          postal_code: form.registered_postal_code ?? null,
          country_code: form.registered_country_code ?? null,
          parsed: false,
        },
      }
      return ok({ status: true, message: 'saved' })
    }

    const sister = /\/organization\/sister-companies(?:\/(\d+))?$/.exec(path)
    if (sister) {
      const id = sister[1] ? Number(sister[1]) : null
      if (method === 'DELETE' && id !== null) {
        if (state.blockRemoval) return ok({ status: 0, message: state.blockRemoval }, 409)
        state.sisters = state.sisters.filter((row) => row.id !== id)
        return ok({ status: 1, message: 'Sister company removed.', data: { id } })
      }
      if (method === 'POST') {
        if (state.refuseSave) return ok({ status: 0, message: state.refuseSave }, 422)
        if (id === null) {
          const row: Sister = { id: state.nextId, legal_name: form.legal_name ?? '', cin: form.cin ?? null, industry: form.industry ?? null, registered_address: form.registered_address ?? null, employee_count: form.employee_count ?? null, logo: call.files.some(([key]) => key === 'logo') ? 'new.png' : null, logo_url: null }
          state.nextId += 1
          state.sisters.push(row)
          return ok({ status: 1, message: 'Sister company added.', data: { item: row } }, 201)
        }
        const row = state.sisters.find((candidate) => candidate.id === id)
        if (!row) return ok({ status: 0, message: 'That sister company was not found.' }, 404)
        for (const key of ['legal_name', 'cin', 'industry', 'registered_address', 'employee_count'] as const) if (key in form) row[key] = form[key]
        if ('remove_logo' in form) row.logo = null
        if (call.files.some(([key]) => key === 'logo')) row.logo = 'new.png'
        return ok({ status: 1, message: 'Sister company saved.', data: { item: row } })
      }
    }

    if (path.endsWith('/industries')) return ok({ status: 1, data: [{ industries: 'Software' }, { industries: 'Telecom' }] })
    if (path.endsWith('/employee-record/options')) {
      return ok({
        status: 1,
        data: {
          relationships: [],
          reporting_methods: [],
          limits: { emergency_contacts: 5, responsibilities: 5 },
          dial_codes: [{ country_code: 'IN', dial_code: '+91', name: 'India' }, { country_code: 'GB', dial_code: '+44', name: 'United Kingdom' }],
        },
      })
    }
    if (path.endsWith('/geo/states')) return ok({ status: 1, data: call.query.get('country') === 'IN' ? STATES : [], meta: { available: true, total: STATES.length, truncated: false } })
    if (path.endsWith('/geo/cities')) {
      const list = (CITIES[Number(call.query.get('state_id'))] ?? []).filter((city) => city.name.toLowerCase().includes((call.query.get('q') ?? '').toLowerCase()))
      return ok({ status: 1, data: list, meta: { available: true, total: list.length, truncated: false } })
    }
    if (path.includes('/field-settings/resolve/')) return ok({ success: true, message: 'ok', data: { entity: 'org_details', surface: 'edit', can_manage: false, fields: [] } })
    if (path.endsWith('/organization/structure')) return ok({ status: 1, data: { organization: { id: 1, name: 'Org A' }, is_group_admin: false, centers_installed: false, institutes: [] } })
    return undefined
  }

  /** `fetch` for the page: the multipart bodies the real client sends are read into fields and files, which the shared screen kit's own fetch cannot do. */
  const fetchLike = (async (input: unknown, init?: { method?: string; body?: unknown }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Seen = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, fields: [], files: [], json: undefined }
    const body = init?.body
    if (body instanceof FormData) {
      for (const [key, value] of body.entries()) {
        if (typeof value === 'string') call.fields.push([key, value])
        else call.files.push([key, value.name])
      }
    } else if (typeof body === 'string' && body !== '') {
      call.json = JSON.parse(body)
    }
    seen.push(call)
    const answer = handler(call)
    return new Response(JSON.stringify(answer?.body ?? { status: 1, message: 'ok', data: [] }), { status: answer?.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const to = (method: string, suffix: string) => seen.filter((call) => call.method === method && call.path.endsWith(suffix))
  return { state, seen, fetchLike, to }
}

async function open(over: Partial<ServerState> = {}, element: 'info' | 'tabs' = 'info', role: string = 'administrator') {
  const server = fakeServer(over)
  const screen = await screenKit({ pathname: '/module/organizational-management/organization-setup/organization-profile' })
  globalThis.fetch = server.fetchLike
  const { OrganizationInformation } = await import('../../components/domain/organization/organization-information')
  const { OrganizationProfileTabs } = await import('../../components/domain/organization/organization-profile-tabs')
  await screen.mount(screen.k.h(element === 'tabs' ? OrganizationProfileTabs : OrganizationInformation, { role: role as never }), 60)
  return { screen, server, k: screen.k }
}

type Kit = Awaited<ReturnType<typeof open>>['k']

async function waitFor(k: Kit, ok: () => boolean, what: string) {
  const stop = Date.now() + 5000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

const named = (k: Kit, name: string) => k.all('button').find((button) => button.getAttribute('aria-label') === name)
const plain = (k: Kit, text: string, scope = '') => k.all(`${scope} button`.trim()).find((button) => textOf(button) === text)
/** The text under a label in the read view: the `dd` that follows the `dt` which says it. */
const valueOf = (k: Kit, label: string) => textOf(k.all('dt').find((dt) => textOf(dt) === label)?.nextElementSibling)

async function shown(k: Kit, text: string) {
  await waitFor(k, () => k.bodyText().includes(text), `"${text}" on the page`)
}

describe('Organisation Profile: sister companies', () => {
  afterEach(async () => { await disposeAll() })

  it('gives every card an Edit and a Remove button named after the company', async () => {
    const { k } = await open()
    await shown(k, 'RK Infratel')

    for (const name of ['RK Infratel', 'Meera Textiles']) {
      assert.ok(named(k, `Edit ${name}`), `Edit ${name}`)
      assert.ok(named(k, `Remove ${name}`), `Remove ${name}`)
    }
    // Two companies, two of each: no button without the name in it.
    assert.equal(k.all('button').filter((button) => /^(Edit|Remove)\b/.test(button.getAttribute('aria-label') ?? '')).length, 4)
    // The icons are decoration.
    assert.ok(named(k, 'Edit RK Infratel')?.querySelector('svg[aria-hidden="true"]'))
  })

  it('draws a stored logo from the address the server gives, and the first letters for a company with none', async () => {
    const { k } = await open({ sisters: [{ ...RK, logo: 'rk.png', logo_url: 'https://files.example/rk.png' }, { ...MEERA }] })
    await shown(k, 'RK Infratel')

    const pictures = k.all('img').map((picture) => picture.getAttribute('src'))
    assert.deepEqual(pictures, ['https://files.example/rk.png'], 'one picture, for the one company that has a logo')
    assert.equal(k.all('img')[0]?.getAttribute('alt'), '', 'decoration: the name is printed beside it')
  })

  it('shows a person who can only read no way to change one', async () => {
    const { k } = await open({}, 'info', 'hr_manager')
    await shown(k, 'RK Infratel')

    assert.equal(k.all('button').filter((button) => /^(Edit|Remove)\b/.test(button.getAttribute('aria-label') ?? '')).length, 0)
    assert.equal(plain(k, 'Add sister company'), undefined)
    assert.equal(plain(k, 'Edit information'), undefined)
    assert.match(k.bodyText(), /View only/)
  })

  it('asks once, and sends nothing when the answer is Cancel', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')

    await k.click(named(k, 'Remove RK Infratel')!)
    await k.tick(40)
    const ask = k.one('[role="alertdialog"]')
    assert.ok(ask, 'a question is asked')
    assert.match(textOf(ask), /Remove RK Infratel\?/)

    await k.click(plain(k, 'Cancel', '[role="alertdialog"]')!)
    await k.tick(40)
    assert.equal(server.to('DELETE', '/organization/sister-companies/301').length, 0)
    assert.ok(named(k, 'Edit RK Infratel'), 'the card is still there')
  })

  it('removes the company through its own route, and the card goes without the profile being sent again', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')
    const profileReads = server.to('GET', '/organization/profile').length

    await k.click(named(k, 'Remove RK Infratel')!)
    await k.tick(40)
    await k.click(plain(k, 'Remove', '[role="alertdialog"]')!)
    await waitFor(k, () => !named(k, 'Remove RK Infratel'), 'the card to go')

    assert.equal(server.to('DELETE', '/organization/sister-companies/301').length, 1, 'one DELETE, on that company\'s own address')
    assert.equal(server.to('DELETE', '/organization/sister-companies/302').length, 0, 'and none for the other')
    assert.equal(server.to('POST', '/organization/profile').length, 0, 'no profile Save is sent: that is what used to erase the other sisters\' columns')
    assert.ok(server.to('GET', '/organization/profile').length > profileReads, 'the list is read again')
    assert.ok(named(k, 'Remove Meera Textiles'), 'the other card stays')
    assert.match(k.bodyText(), /RK Infratel removed\./)
  })

  it('shows the server\'s sentence, with the names, when it refuses to remove one, and keeps the card', async () => {
    const refusal = 'RK Infratel cannot be removed: it is still used by Payroll run March and Vendor list.'
    const { k, server } = await open({ blockRemoval: refusal })
    await shown(k, 'RK Infratel')

    await k.click(named(k, 'Remove RK Infratel')!)
    await k.tick(40)
    await k.click(plain(k, 'Remove', '[role="alertdialog"]')!)
    await waitFor(k, () => k.all('[role="alert"]').some((alert) => textOf(alert) === refusal), 'the refusal')

    assert.equal(server.to('DELETE', '/organization/sister-companies/301').length, 1)
    assert.ok(named(k, 'Edit RK Infratel'), 'the card is still there')
  })

  it('adds a company at once through its own route and lists it', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')

    await k.click(plain(k, 'Add sister company')!)
    await k.tick(40)
    const dialog = k.one('[role="dialog"]')
    assert.ok(dialog, 'the dialog opens')
    assert.match(textOf(dialog), /Add sister company/)

    // The name is the one thing a card cannot be drawn without.
    await k.click(plain(k, 'Add sister company', '[role="dialog"]')!)
    assert.match(textOf(k.one('[role="dialog"]')), /Enter the legal name\./)
    assert.equal(server.to('POST', '/organization/sister-companies').length, 0)

    await typeInto(k, k.one('[role="dialog"] input[aria-required="true"]')!, 'Vega Labs')

    // A logo can come with the company. The sentence names the button that really is on the screen.
    const input = k.one('[role="dialog"] input[type="file"]') as HTMLInputElement
    await k.act(async () => {
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'vega.png', { type: 'image/png' })], configurable: true })
      input.dispatchEvent(new k.w.Event('change', { bubbles: true }))
    })
    assert.match(textOf(k.one('[role="dialog"]')), /vega\.png is saved when you press Add sister company\./)

    await k.click(plain(k, 'Add sister company', '[role="dialog"]')!)
    await waitFor(k, () => named(k, 'Edit Vega Labs') !== undefined, 'the new card')

    const sent = server.to('POST', '/organization/sister-companies')
    assert.equal(sent.length, 1)
    assert.equal(Object.fromEntries(sent[0].fields).legal_name, 'Vega Labs')
    assert.deepEqual(sent[0].files, [['logo', 'vega.png']], 'the picture goes with the company, as the file called logo')
    assert.deepEqual(sent[0].fields.filter(([key]) => key.startsWith('sister_companies')), [])
    assert.equal(server.to('POST', '/organization/profile').length, 0, 'the profile is not sent')
    assert.equal(k.one('[role="dialog"]'), null, 'the dialog closes')
    assert.match(k.bodyText(), /Vega Labs added\./)
    assert.ok(named(k, 'Edit RK Infratel') && named(k, 'Edit Meera Textiles'), 'the others are as they were')
  })

  it('changes one company through the same dialog, sending only what the dialog holds and no logo', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')

    await k.click(named(k, 'Edit RK Infratel')!)
    await k.tick(40)
    const dialog = k.one('[role="dialog"]')
    assert.match(textOf(dialog), /Edit sister company/)
    const name = k.one('[role="dialog"] input[aria-required="true"]') as HTMLInputElement
    assert.equal(name.value, 'RK Infratel', 'the dialog starts from the company')

    await typeInto(k, name, 'RK Infratel Limited')
    await k.click(plain(k, 'Save', '[role="dialog"]')!)
    await waitFor(k, () => named(k, 'Edit RK Infratel Limited') !== undefined, 'the renamed card')

    const sent = server.to('POST', '/organization/sister-companies/301')
    assert.equal(sent.length, 1, 'on the company\'s own address')
    const form = Object.fromEntries(sent[0].fields)
    assert.equal(form.legal_name, 'RK Infratel Limited')
    assert.equal('remove_logo' in form, false, 'the logo is kept')
    assert.deepEqual(sent[0].files, [], 'and no new one is sent')
    for (const hidden of ['gstin', 'pan', 'mobile_no', 'email', 'website']) assert.equal(hidden in form, false, `${hidden} is not in the request, so it is not touched`)
    assert.equal(server.to('POST', '/organization/profile').length, 0)
    assert.match(k.bodyText(), /RK Infratel Limited saved\./)
  })

  it('takes a stored logo away only when asked, and sends a new one when one is picked', async () => {
    const withLogo: Sister = { ...RK, logo: 'rk.png', logo_url: 'https://files.example/rk.png' }
    const { k, server } = await open({ sisters: [withLogo, { ...MEERA }] })
    await shown(k, 'RK Infratel')

    await k.click(named(k, 'Edit RK Infratel')!)
    await k.tick(40)
    assert.ok(plain(k, 'Remove logo', '[role="dialog"]'), 'a stored logo can be taken away')
    assert.ok(k.all('[role="dialog"] label').some((label) => textOf(label) === 'Replace logo'), 'or replaced')
    // The picker is a label around the file box, not a button around it: one tab stop, and Enter or Space opens the picker.
    assert.equal(k.all('[role="dialog"] button input[type="file"]').length, 0, 'no file box sits inside a button')
    await k.click(plain(k, 'Remove logo', '[role="dialog"]')!)
    assert.match(textOf(k.one('[role="dialog"]')), /taken away when you press Save/)
    await k.click(plain(k, 'Save', '[role="dialog"]')!)
    await waitFor(k, () => server.to('POST', '/organization/sister-companies/301').length === 1, 'the change')
    assert.equal(Object.fromEntries(server.to('POST', '/organization/sister-companies/301')[0].fields).remove_logo, '1')

    // A card with no logo: pick a picture.
    await waitFor(k, () => k.one('[role="dialog"]') === null, 'the dialog to close')
    await k.click(named(k, 'Edit RK Infratel')!)
    await k.tick(40)
    assert.equal(plain(k, 'Remove logo', '[role="dialog"]'), undefined, 'nothing to take away now')
    const input = k.one('[role="dialog"] input[type="file"]') as HTMLInputElement
    await k.act(async () => {
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'rk-new.png', { type: 'image/png' })], configurable: true })
      input.dispatchEvent(new k.w.Event('change', { bubbles: true }))
    })
    assert.match(textOf(k.one('[role="dialog"]')), /rk-new\.png is saved when you press Save/)
    await k.click(plain(k, 'Save', '[role="dialog"]')!)
    await waitFor(k, () => server.to('POST', '/organization/sister-companies/301').length === 2, 'the second change')
    assert.deepEqual(server.to('POST', '/organization/sister-companies/301')[1].files, [['logo', 'rk-new.png']])
  })

  it('refuses a logo that is not a picture, without sending anything', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')
    await k.click(named(k, 'Edit RK Infratel')!)
    await k.tick(40)

    const input = k.one('[role="dialog"] input[type="file"]') as HTMLInputElement
    await k.act(async () => {
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })], configurable: true })
      input.dispatchEvent(new k.w.Event('change', { bubbles: true }))
    })
    assert.match(textOf(k.one('[role="dialog"]')), /JPG, PNG, WebP or GIF/)
    assert.equal(server.to('POST', '/organization/sister-companies/301').length, 0)
  })

  it('keeps the dialog open, with the server\'s reason, when a save is refused', async () => {
    const { k, server } = await open({ refuseSave: 'The registration number has already been used.' })
    await shown(k, 'RK Infratel')
    await k.click(named(k, 'Edit RK Infratel')!)
    await k.tick(40)
    await k.click(plain(k, 'Save', '[role="dialog"]')!)
    await waitFor(k, () => k.all('[role="dialog"] [role="alert"]').some((alert) => textOf(alert) === 'The registration number has already been used.'), 'the reason')

    assert.ok(k.one('[role="dialog"]'), 'the dialog is still open, with what was typed')
    assert.equal(server.to('POST', '/organization/sister-companies/301').length, 1)
  })

  it('offers no way to add one until the profile has been saved once', async () => {
    const { k } = await open({ profile: null, sisters: [] })
    await waitFor(k, () => k.bodyText().includes('Save the profile first'), 'the sentence')
    assert.equal(plain(k, 'Add sister company'), undefined)
  })
})

describe('Organisation Profile: the Save', () => {
  afterEach(async () => { await disposeAll() })

  async function openEditor(over: Partial<ServerState> = {}) {
    const opened = await open(over)
    await shown(opened.k, 'RK Infratel')
    await opened.k.click(plain(opened.k, 'Edit information')!)
    await waitFor(opened.k, () => plain(opened.k, 'Save') !== undefined, 'the form')
    return opened
  }

  it('sends the six address parts, the number and its code, and no list of sister companies', async () => {
    const { k, server } = await openEditor()

    await typeInto(k, k.one('#registered-line1')!, 'Shop 5, Sunrise Complex')
    await k.click(plain(k, 'Save')!)
    await waitFor(k, () => server.to('POST', '/organization/profile').length === 1, 'the Save')

    const sent = server.to('POST', '/organization/profile')[0]
    const form = Object.fromEntries(sent.fields)
    assert.equal(form.registered_address_line1, 'Shop 5, Sunrise Complex')
    assert.equal(form.registered_address_line2, 'Adajan Patiya')
    assert.equal(form.registered_city, 'Surat')
    assert.equal(form.registered_state, 'Gujarat')
    assert.equal(form.registered_postal_code, '395009')
    assert.equal(form.registered_country_code, 'IN')
    assert.equal(form.registered_address, 'Shop 5, Sunrise Complex, Adajan Patiya, Surat, Gujarat, 395009, India')
    assert.equal(form.mobile_no, '9000012345')
    assert.equal(form.country_code, '+91')
    assert.equal(form.legal_name, 'Org A')
    assert.deepEqual(sent.fields.filter(([key]) => key.startsWith('sister_companies')), [], 'no sister_companies in the profile Save')
    assert.equal(server.to('POST', '/organization/sister-companies').length, 0)
  })

  it('opens the address as it was saved, State and City as chosen from the lists, and the Save puts it back where it was', async () => {
    const { k, server } = await openEditor()
    assert.equal((k.one('#registered-line1') as HTMLInputElement).value, 'Shop 4, Sunrise Complex')
    assert.equal((k.one('#registered-line2') as HTMLInputElement).value, 'Adajan Patiya')
    assert.equal((k.one('#registered-postal') as HTMLInputElement).value, '395009')
    assert.match(textOf(k.one('button[aria-label="Country"]')), /India/)
    await waitFor(k, () => textOf(k.one('#registered-state')) === 'Gujarat' && textOf(k.one('#registered-city')) === 'Surat', 'State and City to be found in the lists')
    assert.equal(k.one('#registered-state-text'), null, 'not the "other" box: Gujarat is in the list')

    await k.click(plain(k, 'Save')!)
    await waitFor(k, () => plain(k, 'Edit information') !== undefined, 'the view')

    // The view shows each part in its own place: nothing moved.
    assert.equal(valueOf(k, 'Address line 1'), 'Shop 4, Sunrise Complex')
    assert.equal(valueOf(k, 'Address line 2'), 'Adajan Patiya')
    assert.equal(valueOf(k, 'City'), 'Surat')
    assert.equal(valueOf(k, 'State'), 'Gujarat')
    assert.equal(valueOf(k, 'Postal code'), '395009')
    assert.equal(valueOf(k, 'Country'), 'India')
    assert.equal(server.to('POST', '/organization/profile').length, 1)
  })

  it('blocks a postal code that is not six digits in India, and a number that is not a number, with the reasons beside the boxes', async () => {
    const { k, server } = await openEditor()

    await typeInto(k, k.one('#registered-postal')!, '39500')
    await typeInto(k, k.one('#ph')!, '12345')
    await k.click(plain(k, 'Save')!)
    assert.match(k.bodyText(), /Enter a six-digit postal code for India\./)
    assert.match(k.bodyText(), /Enter a phone number of 7 to 15 digits\./)
    assert.equal(server.to('POST', '/organization/profile').length, 0, 'nothing is sent')

    await typeInto(k, k.one('#registered-postal')!, '395009')
    await typeInto(k, k.one('#ph')!, '9000054321')
    await k.click(plain(k, 'Save')!)
    await waitFor(k, () => server.to('POST', '/organization/profile').length === 1, 'the Save')
    assert.equal(Object.fromEntries(server.to('POST', '/organization/profile')[0].fields).mobile_no, '9000054321')
  })

  it('splits a number pasted with its code, and offers the codes the server lists', async () => {
    const { k, server } = await openEditor()
    const box = k.one('#ph') as HTMLInputElement
    assert.equal(box.value, '9000012345', 'the number alone, no code in it')
    assert.match(textOf(k.one('button[aria-label="Country code"]')), /\+91/)

    await typeInto(k, box, '+44 7700 900123')
    assert.equal(box.value, '7700900123')
    assert.match(textOf(k.one('button[aria-label="Country code"]')), /\+44/)

    await k.click(plain(k, 'Save')!)
    await waitFor(k, () => server.to('POST', '/organization/profile').length === 1, 'the Save')
    const form = Object.fromEntries(server.to('POST', '/organization/profile')[0].fields)
    assert.equal(form.mobile_no, '7700900123')
    assert.equal(form.country_code, '+44')
  })

  it('shows the reason on the form when the server refuses the Save', async () => {
    const { k } = await openEditor({ refuseSave: 'The email must be a valid email address.' })
    await k.click(plain(k, 'Save')!)
    await waitFor(k, () => k.all('[role="alert"]').some((alert) => textOf(alert) === 'The email must be a valid email address.'), 'the reason')
    assert.ok(plain(k, 'Save'), 'the form stays open, with what was typed')
  })

  it('has one Save and a Cancel, and no box that nothing keeps', async () => {
    const { k } = await openEditor()
    assert.deepEqual(k.all('button').map((button) => textOf(button)).filter((text) => /^(Save|Cancel)/.test(text)), ['Cancel', 'Save'])
    const labels = k.all('label').map((label) => textOf(label))
    for (const gone of ['Company description', 'Alternate phone', 'Company code']) assert.equal(labels.some((label) => label.startsWith(gone)), false, `${gone} is not asked`)
  })

  it('draws the logo picker as a label around the file box, so there is one tab stop and nothing that does nothing', async () => {
    const { k } = await openEditor()
    assert.ok(k.all('label').some((label) => textOf(label) === 'Upload new logo' && label.querySelector('input[type="file"]')), 'the logo can be replaced')
    assert.equal(k.all('button input[type="file"]').length, 0, 'no file box sits inside a button')
  })
})

describe('Organisation Profile: what the view shows', () => {
  afterEach(async () => { await disposeAll() })

  it('shows the six parts in their own places, with the old text never cut by position', async () => {
    const { k } = await open({ profile: { ...PROFILE, registered_address: SCREENSHOT, registered_address_parts: undefined } })
    await shown(k, 'Org A')
    // A server that sends no parts: the whole text is the first line and nothing else is invented.
    assert.equal(valueOf(k, 'Address line 1'), SCREENSHOT)
    assert.equal(valueOf(k, 'City'), '—')
    assert.equal(valueOf(k, 'State'), '—')
    assert.equal(valueOf(k, 'Postal code'), '—')
  })

  it('shows the parts the server read from the old text, each where it belongs', async () => {
    const parsed = { line1: 'Shop 4, Sunrise Complex', line2: 'Adajan Patiya', city: 'Surat', state: 'Gujarat', postal_code: null, country_code: 'IN', parsed: true }
    const { k } = await open({ profile: { ...PROFILE, registered_address: SCREENSHOT, registered_address_parts: parsed } })
    await shown(k, 'Org A')
    assert.equal(valueOf(k, 'City'), 'Surat')
    assert.equal(valueOf(k, 'State'), 'Gujarat')
    assert.equal(valueOf(k, 'Postal code'), '—')
  })

  it('prints a phone number once, with its code, and nothing at all for a code with no number', async () => {
    const withNumber = await open({ profile: { ...PROFILE, mobile_no: '+91 90000 12345', country_code: '+91' } })
    await shown(withNumber.k, 'Org A')
    assert.equal(valueOf(withNumber.k, 'Phone number'), '+91 9000012345')
    await disposeAll()

    const codeOnly = await open({ profile: { ...PROFILE, mobile_no: '+91', country_code: '+91' } })
    await shown(codeOnly.k, 'Org A')
    assert.equal(valueOf(codeOnly.k, 'Phone number'), '—')
    assert.doesNotMatch(codeOnly.k.bodyText(), /\+91\s*\+91/)
    await disposeAll()

    const none = await open({ profile: { ...PROFILE, mobile_no: null, country_code: null, email: null } })
    await shown(none.k, 'Org A')
    assert.equal(valueOf(none.k, 'Phone number'), '—')
    assert.equal(valueOf(none.k, 'Email address'), '—', 'an empty e-mail is a dash, not an icon beside nothing')
  })

  it('has no structure preview and does not fetch the departments for one', async () => {
    const { k, server } = await open()
    await shown(k, 'RK Infratel')
    assert.doesNotMatch(k.bodyText(), /Structure Preview/i)
    assert.doesNotMatch(k.bodyText(), /Full interactive view/)
    assert.equal(server.seen.filter((call) => call.path.endsWith('/departments-management')).length, 0)
  })
})

describe('Organisation Profile: the tabs', () => {
  afterEach(async () => { await disposeAll() })

  it('still draws the Structure tab, which shows the real structure and not a preview', async () => {
    const { k, server } = await open({}, 'tabs')
    await shown(k, 'RK Infratel')

    const tabs = k.all('[role="tab"]').map((tab) => textOf(tab))
    assert.ok(tabs.includes('Profile') && tabs.includes('Centers') && tabs.includes('Structure'), tabs.join(' | '))

    await k.click(k.all('[role="tab"]').find((tab) => textOf(tab) === 'Structure')!)
    await waitFor(k, () => server.to('GET', '/organization/structure').length === 1, 'the Structure tab to ask for the structure')
    await waitFor(k, () => !k.bodyText().includes('Loading organization structure'), 'the structure to load')
    assert.match(k.bodyText(), /Org A/)
    assert.doesNotMatch(k.bodyText(), /RK Infratel/, 'the Profile tab is not drawn under it')
    assert.equal(server.seen.filter((call) => call.path.endsWith('/departments-management')).length, 0)
  })
})
