/**
 * EDITING A JOURNEY NEVER WRITES THE CENTRE INTO ITS OWN TEXT (24 Dec 2026, finish run, D16).
 *
 * The journey's `location` is what the screen SHOWS: the employee's work centre first, the journey's own free text second. The edit form used to seed its Location box from that shown
 * value, so a plain save (changing, say, the department) would have written the centre's name into the journey's own text. The back end now also sends the journey's own text as
 * `location_text`; the form seeds from it. Pinned with the real sheet in the fake browser:
 *   - the box holds `location_text` and a save sends it, whatever `location` (the centre) says;
 *   - a journey with no text of its own saves `null`, never the centre;
 *   - an older back end that sends no `location_text` still behaves as before (the box holds `location`).
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'

const OPTIONS = {
  journeys: [], departments: [{ value: '3', label: 'Science' }], owners: [], employees: [], offers: [],
  document_types: [], categories: [], task_statuses: [], journey_statuses: [], stages: [], document_statuses: [], confirmation_statuses: [],
}
const REFERENCE = { departments: [], locations: [], jobRoles: [], managers: [], loaded: true, loading: false, error: null }

afterEach(disposeAll)

/** The edit sheet over one journey; returns what a plain "Save changes" sends. */
async function savedPayload(journey: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { kit } = await import('../scaffolds/dom-test-kit')
  const k = await kit()
  const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
  const submitted: Array<Record<string, unknown>> = []
  const sheet = (open: boolean) => k.h(sheets.JourneySheet, {
    open, journey: { id: 5, candidate_name: 'Asha Rao', position: 'Teacher', employee_id: null, offer_id: null, ...journey }, options: OPTIONS, orgReference: REFERENCE, saving: false,
    onClose: () => undefined,
    onSubmit: async (payload: Record<string, unknown>) => { submitted.push(payload); return { ok: true, message: 'ok' } },
  } as never)
  // The screen keeps the sheet mounted and opens it, which is when it fills its form from the journey.
  await k.render(sheet(false))
  await settle(k, 2)
  await k.render(sheet(true))
  await settle(k, 4)
  await k.click(k.all('button').find((node) => textOf(node) === 'Save changes')!)
  await settle(k, 6)
  assert.equal(submitted.length, 1, 'one save was sent')
  return submitted[0]
}

describe('saving a journey that is shown at the employee\'s centre', () => {
  it('sends the journey\'s own text, not the centre that is shown', async () => {
    const payload = await savedPayload({ location: 'Adajan', location_text: 'Surat' })
    assert.equal(payload.location, 'Surat')
  })

  it('sends null when the journey has no text of its own: the centre is never written into it', async () => {
    const payload = await savedPayload({ location: 'Adajan', location_text: null })
    assert.equal(payload.location, null)
  })

  it('still sends what the box holds when an older back end sends no location_text', async () => {
    const payload = await savedPayload({ location: 'Surat' })
    assert.equal(payload.location, 'Surat')
  })
})
