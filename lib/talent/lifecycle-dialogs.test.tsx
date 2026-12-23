import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle } from '../fields/dom-helpers'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

/**
 * The two pieces every lifecycle screen shares: the sentence a refused screen shows, and the
 * "Start onboarding from an accepted offer" dialog. The real components; nothing is mocked.
 */

type Kit = Awaited<ReturnType<typeof makeKit>>

async function mount() {
  const { kit } = await import('../scaffolds/dom-test-kit')
  const k = await kit()
  const access = await import('../../components/domain/talent/onboarding/screen-access')
  const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
  return { k, access, sheets }
}

const OPTIONS = {
  journeys: [],
  departments: [{ value: '3', label: 'Science' }],
  owners: [],
  employees: [{ value: '9', label: 'Meera Shah', employee_no: 'E-9', department_id: '3' }],
  offers: [
    {
      value: '12',
      label: 'Asha Rao - Teacher',
      position: 'Teacher',
      start_date: '2027-01-04',
      candidate_name: 'Asha Rao',
      candidate_email: 'asha@example.invalid',
      candidate_phone: null,
      location: 'Surat Campus',
      department_id: '3',
      manager_id: '9',
      application_id: '55',
    },
  ],
  document_types: [],
  categories: [],
  task_statuses: [],
  journey_statuses: [],
  stages: [],
  document_statuses: [],
  confirmation_statuses: [],
}

const REFERENCE = {
  departments: [],
  locations: [{ value: '7', label: 'Surat Campus' }],
  jobRoles: [],
  managers: [],
  loaded: true,
  loading: false,
  error: null,
}

function buttonNamed(k: Kit, text: string) {
  return k.all('button').find((button) => button.textContent?.trim() === text) ?? null
}

describe('ScreenLoadError', () => {
  afterEach(disposeAll)

  it('says what a refusal is and offers nothing to press', async () => {
    const { k, access } = await mount()
    let retried = 0
    await k.render(
      k.h(access.ScreenLoadError, {
        screen: 'Onboarding',
        message: 'You do not have permission to perform this action.',
        onRetry: () => { retried += 1 },
      }),
    )
    assert.match(k.bodyText(), /You do not have access to Onboarding\. Ask an administrator for the permission\./)
    assert.equal(buttonNamed(k, 'Try again'), null, 'a refusal cannot be fixed by asking again')
    assert.equal(retried, 0)
  })

  it('keeps "Try again" for a fault, with the server\'s own words', async () => {
    const { k, access } = await mount()
    let retried = 0
    await k.render(
      k.h(access.ScreenLoadError, {
        screen: 'Onboarding',
        message: 'Server Error',
        onRetry: () => { retried += 1 },
      }),
    )
    assert.match(k.bodyText(), /Onboarding could not be loaded/)
    assert.match(k.bodyText(), /Server Error/)
    const retry = buttonNamed(k, 'Try again')
    assert.ok(retry, 'a fault can be retried')
    await k.click(retry!)
    assert.equal(retried, 1)
  })
})

describe('Start onboarding from an accepted offer', () => {
  afterEach(disposeAll)

  function dialog(k: Kit, sheets: Awaited<ReturnType<typeof mount>>['sheets'], over: Record<string, unknown> = {}) {
    return k.h(sheets.StartFromOfferDialog, {
      open: true,
      options: OPTIONS,
      orgReference: REFERENCE,
      initialOfferId: null,
      saving: false,
      onClose: () => {},
      onOpenRecruitment: () => {},
      onSubmit: async () => ({ ok: true, message: 'Onboarding started' }),
      ...over,
    })
  }

  it('says so, and links to Recruitment, when no accepted offer is waiting', async () => {
    const { k, sheets } = await mount()
    let opened = 0
    await k.render(dialog(k, sheets, { options: { ...OPTIONS, offers: [] }, onOpenRecruitment: () => { opened += 1 } }))
    assert.match(k.bodyText(), /Start onboarding from an accepted offer/)
    assert.match(k.bodyText(), /No accepted offers are waiting\. Accept an offer in Recruitment first\./)
    const open = buttonNamed(k, 'Open Recruitment')
    assert.ok(open)
    await k.click(open!)
    assert.equal(opened, 1)
  })

  it('shows the department and manager by NAME, the work location and the joining date', async () => {
    const { k, sheets } = await mount()
    await k.render(dialog(k, sheets, { initialOfferId: '12' }))
    const text = k.bodyText()
    assert.match(text, /Science/, 'department by name, not id 3')
    assert.match(text, /Meera Shah/, 'manager by name, not id 9')
    assert.match(text, /Surat Campus/, 'work location')
    assert.match(text, /Teacher/)
    assert.match(text, /4 Jan 2027/, 'joining date, readable')
    assert.equal(buttonNamed(k, 'Start onboarding')?.hasAttribute('disabled'), false)
  })

  it('does not preselect an offer nobody asked for (no stale ?offerId=)', async () => {
    const { k, sheets } = await mount()
    await k.render(dialog(k, sheets, { initialOfferId: null }))
    assert.equal(buttonNamed(k, 'Start onboarding')?.hasAttribute('disabled'), true, 'nothing chosen, nothing to start')
    assert.doesNotMatch(k.bodyText(), /Reporting manager/)
  })

  it('does not preselect an id that is no longer waiting (its journey has been made)', async () => {
    const { k, sheets } = await mount()
    await k.render(dialog(k, sheets, { initialOfferId: '99' }))
    assert.equal(buttonNamed(k, 'Start onboarding')?.hasAttribute('disabled'), true)
  })

  it('shows the 422 INSIDE the dialog, and stays open', async () => {
    const { k, sheets } = await mount()
    const sent: number[] = []
    await k.render(
      dialog(k, sheets, {
        initialOfferId: '12',
        onSubmit: async (offerId: number) => {
          sent.push(offerId)
          return { ok: false, message: 'This offer has not been accepted yet. Accept it first.' }
        },
      }),
    )
    await k.click(buttonNamed(k, 'Start onboarding')!)
    await settle(k)
    assert.deepEqual(sent, [12])
    const alert = k.one('[role="alert"]')
    assert.ok(alert, 'the refusal is announced in the dialog')
    assert.match(alert!.textContent ?? '', /This offer has not been accepted yet\. Accept it first\./)
    assert.match(k.bodyText(), /Start onboarding from an accepted offer/, 'the dialog is still there')
  })
})
