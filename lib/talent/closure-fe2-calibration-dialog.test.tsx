/**
 * THE CALIBRATION SESSION FORM CHECKS ITS SHARES (24 Dec 2026, closure track FE-2, T-B25; contract C2 with the back end).
 *
 * The real Calibration tab and its New Session / Edit Session dialog are mounted in the fake browser (only `fetch` is replaced, and the two save callbacks the Performance centre
 * passes are stand-ins that record what they are given). Pinned:
 *   - the running total of the five boxes is shown next to them and follows what is typed;
 *   - Save is refused, and nothing is sent, while the total is not 100 or a box is outside 0 to 100, in the server's own two sentences (the rule: closure-fe2-calibration-shares.test.ts);
 *   - the sentence goes when the person changes a box, so it never says something that is no longer true;
 *   - five shares that add up to 100 are sent as numbers, and the dialog closes only when the save worked;
 *   - when the server refuses (a 422), its own message is shown in the dialog and the dialog stays open, for a new session and for an edited one.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'

const ROOT = join(__dirname, '..', '..')

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SENTENCE_95 = 'The shares must add up to 100. They add up to 95.'
const SENTENCE_RANGE = 'Each share must be a number between 0 and 100.'

const SESSION = {
  id: 8, name: 'Engineering calibration', cycle_id: 3, cycle: 'Half 2026', department_id: null, department: null, facilitator_id: null, facilitator: null, facilitator_initials: null,
  scheduled_at: null, scheduled_label: null, status: 'scheduled', status_label: 'Scheduled', participant_count: 4, calibrated_count: 0, calibrated_pct: 0, average_rating: null,
  distribution_target: { '5': 10, '4': 20, '3': 50, '2': 15, '1': 5 }, notes: null, locked_at: null, locked_label: null, is_locked: false,
}

const OPTIONS = {
  cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], goal_categories: [], recommendations: [], decision_statuses: [],
  employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
}

type Outcome = { ok: boolean; message: string } | void

/** The Calibration tab as the Performance centre mounts it; `onCreate` and `onUpdate` are what the centre's save callbacks are, answering what a test says. */
async function openCalibration(answers: { create?: () => Outcome | Promise<Outcome>; update?: () => Outcome | Promise<Outcome> } = {}, sessions: unknown[] = []) {
  const screen = await screenKit({ pathname: '/module/talent-management/performance-reviews-and-appraisals' })
  active = screen
  const { CalibrationTab } = await import('../../components/domain/talent/performance/performance-tabs')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const created: Array<Record<string, unknown>> = []
  const updated: Array<{ id: number; payload: Record<string, unknown> }> = []

  function Harness() {
    return screen.k.h(CalibrationTab, {
      sessions, summary: null, pagination: { page: 1, per_page: 25, total: sessions.length, last_page: 1 }, loading: false, error: null, retry: () => undefined, options: OPTIONS,
      filters: { search: '', department_id: 'all', status: 'all', sort_by: 'scheduled_at', sort_dir: 'asc' as const, page: 1, per_page: 25 }, onFilterChange: () => undefined,
      onCreate: async (payload: Record<string, unknown>) => { created.push(payload); return answers.create ? answers.create() : { ok: true, message: 'Calibration session created' } },
      onUpdate: async (id: number, payload: Record<string, unknown>) => { updated.push({ id, payload }); return answers.update ? answers.update() : { ok: true, message: 'Calibration session updated' } },
      onLock: () => undefined, onDelete: () => undefined, onCalibrate: () => undefined, grid: null, gridLoading: false, gridError: null, openSessionId: null, onOpenSession: () => undefined, saving: false, cycleId: '3',
    } as never)
  }

  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(Harness)), 80)
  const { k } = screen

  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name)
  const dialog = () => k.one('[role="dialog"]')
  const dialogText = () => textOf(dialog())
  /** The five share boxes of the open dialog, band 5 first. */
  const boxes = () => k.all('[role="dialog"] input[type="number"]') as HTMLInputElement[]
  const setBox = async (index: number, value: string) => { await typeInto(k, boxes()[index], value); await settle(k, 2) }
  const nameBox = () => k.all('[role="dialog"] input').find((candidate) => (candidate.getAttribute('placeholder') ?? '').startsWith('e.g. Product')) as HTMLInputElement
  const openNew = async () => {
    const add = button('New Session')
    assert.ok(add, 'the New Session action is drawn')
    await k.click(add)
    await settle(k, 6)
    assert.ok(dialog(), 'the dialog is open')
    await typeInto(k, nameBox(), 'Q4 engineering')
  }
  const openEdit = async () => {
    await k.click(k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(k, 3)
    const edit = button('Edit session')
    assert.ok(edit, 'the Edit session action is drawn')
    await k.click(edit)
    await settle(k, 6)
    assert.ok(dialog(), 'the dialog is open')
  }
  const save = async (label: string) => {
    const submit = button(label)
    assert.ok(submit, `${label} is drawn`)
    await k.click(submit)
    await settle(k, 6)
  }

  return { ...screen, created, updated, button, dialog, dialogText, boxes, setBox, openNew, openEdit, save }
}

describe('the calibration session form: the running total', () => {
  it('is shown next to the five boxes and follows what is typed', async () => {
    const s = await openCalibration()
    await s.openNew()

    assert.deepEqual(s.boxes().map((box) => box.value), ['10', '20', '50', '15', '5'])
    assert.match(s.dialogText(), /Total 100 of 100/)
    await s.setBox(2, '45')
    assert.match(s.dialogText(), /Total 95 of 100/)
    await s.setBox(2, '60')
    assert.match(s.dialogText(), /Total 110 of 100/)
    await s.setBox(2, '')
    assert.match(s.dialogText(), /Total 50 of 100/, 'an empty box counts as 0')
  })

  it('names its five boxes, so a person who cannot see them knows which is which', async () => {
    const s = await openCalibration()
    await s.openNew()

    assert.deepEqual(s.boxes().map((box) => box.getAttribute('aria-label')), ['Band 5 share (%)', 'Band 4 share (%)', 'Band 3 share (%)', 'Band 2 share (%)', 'Band 1 share (%)'])
  })
})

describe('the calibration session form: Save is refused until the shares are right', () => {
  it('does not send a total that is not 100, and says what it adds up to', async () => {
    const s = await openCalibration()
    await s.openNew()
    await s.setBox(2, '45')
    await s.save('Create Session')

    assert.equal(s.created.length, 0, 'nothing was sent')
    assert.ok(s.dialog(), 'the dialog is still open')
    assert.ok(s.dialogText().includes(SENTENCE_95), s.dialogText())
  })

  it('does not send a share outside 0 to 100, even when the five still add up to 100', async () => {
    const s = await openCalibration()
    await s.openNew()
    await s.setBox(0, '-5')
    await s.setBox(1, '35')   // -5 + 35 + 50 + 15 + 5 = 100
    assert.match(s.dialogText(), /Total 100 of 100/)
    await s.save('Create Session')

    assert.equal(s.created.length, 0, 'nothing was sent')
    assert.ok(s.dialogText().includes(SENTENCE_RANGE), s.dialogText())
  })

  it('stops saying it when a box changes, so the sentence is never stale, and then saves', async () => {
    const s = await openCalibration()
    await s.openNew()
    await s.setBox(2, '45')
    await s.save('Create Session')
    assert.ok(s.dialogText().includes(SENTENCE_95))

    await s.setBox(2, '50')
    assert.ok(!s.dialogText().includes('The shares must add up'), 'the old sentence is gone once a box is changed')
    await s.save('Create Session')
    assert.equal(s.created.length, 1)
  })

  it('keeps the other checks as they were: a session with no name is still refused first', async () => {
    const s = await openCalibration()
    await s.openNew()
    await typeInto(s.k, s.k.all('[role="dialog"] input').find((candidate) => (candidate.getAttribute('placeholder') ?? '').startsWith('e.g. Product')) as HTMLInputElement, '')
    await s.setBox(2, '45')
    await s.save('Create Session')

    assert.equal(s.created.length, 0)
    assert.ok(s.dialogText().includes('A session name is required.'))
  })
})

describe('the calibration session form: what is sent, and what the server says', () => {
  it('sends five numbers that add up to 100, and closes when the save worked', async () => {
    const s = await openCalibration()
    await s.openNew()
    await s.setBox(0, '12.5')
    await s.setBox(1, '17.5')
    await s.save('Create Session')

    assert.equal(s.created.length, 1)
    assert.deepEqual(s.created[0].distribution_target, { '5': 12.5, '4': 17.5, '3': 50, '2': 15, '1': 5 })
    assert.equal(s.created[0].name, 'Q4 engineering')
    assert.equal(s.dialog(), null, 'the dialog closed')
  })

  it('shows the server\'s own message when it refuses a new session, and stays open', async () => {
    const refusal = 'The shares must add up to 100. They add up to 99.'
    const s = await openCalibration({ create: () => ({ ok: false, message: refusal }) })
    await s.openNew()
    await s.save('Create Session')

    assert.equal(s.created.length, 1, 'the request was made: the form had nothing to refuse')
    assert.ok(s.dialog(), 'the dialog is still open')
    assert.ok(s.dialogText().includes(refusal), s.dialogText())
  })

  it('does the same for an edited session: the shares it holds are checked, the server\'s message is shown, and it closes when the save worked', async () => {
    const refusal = 'That session is locked.'
    let answer: Outcome = { ok: false, message: refusal }
    const s = await openCalibration({ update: () => answer }, [SESSION])
    await s.openEdit()

    assert.deepEqual(s.boxes().map((box) => box.value), ['10', '20', '50', '15', '5'], 'the session\'s own shares')
    await s.setBox(4, '0')
    await s.save('Save Session')
    assert.equal(s.updated.length, 0, 'the edited shares add up to 95: nothing was sent')
    assert.ok(s.dialogText().includes(SENTENCE_95))

    await s.setBox(4, '5')
    await s.save('Save Session')
    assert.equal(s.updated.length, 1)
    assert.equal(s.updated[0].id, 8)
    assert.ok(!('cycle_id' in s.updated[0].payload) && !('attach_reviews' in s.updated[0].payload), 'an update never carries the cycle or the attach flag')
    assert.ok(s.dialog(), 'the server refused, so the dialog stays open')
    assert.ok(s.dialogText().includes(refusal), s.dialogText())

    answer = { ok: true, message: 'Calibration session updated' }
    await s.save('Save Session')
    assert.equal(s.updated.length, 2)
    assert.equal(s.dialog(), null, 'it closed when the save worked')
  })
})

describe('the calibration session form: the wiring', () => {
  it('waits for the answer of the create and of the update before it closes, and takes its sentences from the rule file', () => {
    const source = readFileSync(join(ROOT, 'components/domain/talent/performance/performance-tabs.tsx'), 'utf8').replace(/\r\n/g, '\n')
    const tab = source.slice(source.indexOf('<CalibrationSessionDialog'), source.indexOf('<CalibrationGridSheet'))
    assert.ok(/outcome = await onUpdate\(editing\.id, rest\)/.test(tab), 'the update is awaited')
    assert.ok(/outcome = await onCreate\(payload\)/.test(tab), 'the create is awaited')
    assert.ok(/outcome && outcome\.ok === false\) return outcome/.test(tab), 'a refusal is handed back to the dialog before it closes')
    assert.ok(source.includes("from '@/lib/talent/calibration-shares'"), 'the rule is the shared file\'s')
  })
})
