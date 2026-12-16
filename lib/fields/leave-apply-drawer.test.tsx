import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto, type Kit } from './dom-helpers'
import type { ResolvedField } from './types'

/**
 * Apply Leave: the form where the applicant fills in what the organisation asks of every leave request. The guard makes a REQUIRED question mandatory on the server, so a form that
 * does not draw it would lock everybody out of applying; this drawer draws it, waits for it, checks it before sending, sends it WITH the request and shows what the server says
 * beside it. The real drawer, hook and section; the submit is a recording stand-in for the page's own (the page's route to the server is tested in leave-apply-request.test.tsx).
 */

const EMERGENCY: ResolvedField = {
  id: 31, key: 'emergency_contact', label: 'Emergency contact', type: 'phone', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const OPTIONS = { status: 1, message: 'ok', data: { employees: [], leave_types: [{ value: '5', label: 'Casual leave' }], departments: [] } }

const resolved = (fields: ResolvedField[], canManage = false) => ({ success: true, message: 'ok', data: { entity: 'hrms_emp_leaves', surface: 'create', can_manage: canManage, fields } })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

type Result = { ok: boolean; message: string; errors?: Record<string, readonly string[] | string> }

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  hold?: boolean
  /** What the page's submit answers. */
  answer?: (payload: unknown, attempt: number) => Result
}

async function openDrawer(opts: OpenOptions = {}) {
  let release: () => void = () => {}
  const gate = opts.hold ? new Promise<void>((resolve) => { release = resolve }) : null

  const screen = await screenKit({
    pathname: '/module/hrms/hrit/leave-management/leave-requests',
    respond: async (call: Call) => {
      if (call.path.endsWith('/leave/options')) return OPTIONS
      if (call.path.endsWith('/field-settings/resolve/hrms_emp_leaves/create')) {
        if (gate) await gate
        return resolved(opts.fields ?? [], opts.canManage)
      }
      return undefined
    },
  })
  active = screen

  const { ApplyLeaveDrawer } = await import('../../components/domain/hrms/hrit/leave-management/leave-requests/components/LeaveApplyDrawer')
  const submitted: Array<Record<string, unknown>> = []
  const openChanges: boolean[] = []
  await screen.mount(
    screen.k.h(ApplyLeaveDrawer, {
      open: true,
      onOpenChange: (open: boolean) => { openChanges.push(open) },
      onSubmit: async (payload: Record<string, unknown>) => {
        submitted.push(payload)
        return opts.answer ? opts.answer(payload, submitted.length) : { ok: true, message: 'Leave request submitted.' }
      },
    }),
    80,
  )

  const { k } = screen
  const dialog = () => k.one('[role="dialog"]') as HTMLElement
  const button = (name: string) => k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const press = async (name: string) => {
    const found = button(name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 8)
  }

  return { ...screen, dialog, button, press, submitted, openChanges, release }
}

type Drawer = Awaited<ReturnType<typeof openDrawer>>

function question(k: Kit, label: string) {
  const tag = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\*$/, '').trim() === label)
  const id = tag?.getAttribute('for')
  return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
}

function sentenceBeside(k: Kit, element: HTMLElement | null) {
  return (element?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => textOf(k.one(`[id="${id}"]`))).join(' ').trim()
}

/** Chooses Casual leave in the House Select and types a start and end date through the pickers' own boxes is not possible here: the drawer's own fields are filled by the helpers below. */
async function fillLeave(s: Drawer) {
  const combo = s.k.all('[role="dialog"] button[role="combobox"]').find((candidate) => /Select leave type/.test(candidate.textContent ?? ''))
  assert.ok(combo, 'the leave type box is drawn')
  await s.k.click(combo)
  await settle(s.k, 4)
  const option = s.k.all('[role="option"]').find((candidate) => textOf(candidate) === 'Casual leave')
  assert.ok(option, 'Casual leave is offered')
  await s.k.act(async () => { option.dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(s.k, 4)

  // Half day: one date is enough, and the date picker's own button is the only way to set it.
  const half = s.k.one('#halfDay') as HTMLElement
  await s.k.click(half)
  await settle(s.k, 4)
  const start = s.k.one('#fromDate') as HTMLElement
  await s.k.click(start)
  await settle(s.k, 6)
  const day = s.k.all('[role="gridcell"] button, button[name="day"]').find((candidate) => /^\d+$/.test(textOf(candidate)))
  assert.ok(day, 'a day of the month is offered')
  await s.k.click(day)
  await settle(s.k, 6)

  await typeInto(s.k, s.k.one('#reason') as Element, 'Family function')
  await settle(s.k, 2)
}

describe('Apply Leave with the organisation’s own questions', () => {
  it('draws the question after the Reason, under its own heading, and does not let the request go before it knows what to ask', async () => {
    const s = await openDrawer({ fields: [EMERGENCY], hold: true })

    assert.equal(s.button('Submit Request')?.disabled, true, 'while the questions load, Submit is not available')
    assert.equal(question(s.k, 'Emergency contact'), null, 'and the question is not drawn yet')

    s.release()
    await settle(s.k, 10)

    assert.equal(s.button('Submit Request')?.disabled, false)
    const box = question(s.k, 'Emergency contact')
    assert.ok(box, 'the question is drawn')
    assert.equal(box.getAttribute('aria-required'), 'true')
    const text = textOf(s.dialog())
    assert.ok(text.indexOf('Reason') < text.indexOf('Additional details') && text.indexOf('Additional details') < text.indexOf('Emergency contact'), 'after Reason, under its own heading')
  })

  it('stops a request with the required question empty, with the sentence beside it, and sends nothing', async () => {
    const s = await openDrawer({ fields: [EMERGENCY] })
    await fillLeave(s)

    await s.press('Submit Request')

    assert.equal(s.submitted.length, 0, 'nothing was sent')
    const box = question(s.k, 'Emergency contact')
    assert.ok(box)
    assert.equal(box.getAttribute('aria-invalid'), 'true')
    assert.equal(sentenceBeside(s.k, box), 'This field is required.')
    assert.deepEqual(s.openChanges.filter((open) => open === false), [], 'the drawer stays open')
  })

  it('sends the answer with the request, next to what the drawer always sends', async () => {
    const s = await openDrawer({ fields: [EMERGENCY] })
    await fillLeave(s)
    await typeInto(s.k, question(s.k, 'Emergency contact') as Element, '+91 98200 11111')

    await s.press('Submit Request')

    assert.equal(s.submitted.length, 1)
    const payload = s.submitted[0]
    assert.deepEqual(payload.customFields, { '31': '+91 98200 11111' })
    assert.equal(payload.leaveTypeId, '5')
    assert.equal(payload.comment, 'Family function')
    assert.equal(payload.dayType, 'half')
    assert.deepEqual(s.openChanges.slice(-1), [false], 'and the drawer closes')
  })

  it('puts the server’s sentence beside the question when the server refuses the answer, and keeps what was typed', async () => {
    const s = await openDrawer({
      fields: [EMERGENCY],
      answer: () => ({ ok: false, message: 'The given data was invalid.', errors: { 'custom_fields.31': ['This number is already used by another employee.'] } }),
    })
    await fillLeave(s)
    await typeInto(s.k, question(s.k, 'Emergency contact') as Element, '+91 98200 11111')

    await s.press('Submit Request')

    assert.equal(s.submitted.length, 1)
    const box = question(s.k, 'Emergency contact')
    assert.ok(box)
    assert.equal(sentenceBeside(s.k, box), 'This number is already used by another employee.')
    assert.equal(box.value, '+91 98200 11111')
    assert.ok(textOf(s.dialog()).includes('The given data was invalid.'), 'with the server’s message in the banner as before')
    assert.deepEqual(s.openChanges.filter((open) => open === false), [])
  })

  it('is the drawer it always was when the organisation has no questions of its own', async () => {
    const s = await openDrawer({ fields: [] })
    assert.equal(textOf(s.dialog()).includes('Additional details'), false)
    await fillLeave(s)

    await s.press('Submit Request')

    assert.equal(s.submitted.length, 1)
    assert.equal(s.submitted[0].customFields, undefined, 'no custom fields in the payload')
  })

  it('offers “Add or change custom fields” only to a person who may change them', async () => {
    const who = await openDrawer({ fields: [], canManage: true })
    const link = who.k.all('[role="dialog"] a').find((candidate) => textOf(candidate) === 'Add or change custom fields')
    assert.ok(link, 'the link is there')
    assert.ok((link.getAttribute('href') ?? '').includes('/platform-services/fields-configuration?entity=hrms_emp_leaves&surface=create'))
    await disposeAll()
    active?.restore()

    const other = await openDrawer({ fields: [], canManage: false })
    assert.equal(other.k.all('[role="dialog"] a').some((candidate) => textOf(candidate) === 'Add or change custom fields'), false)
  })
})
