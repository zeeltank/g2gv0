import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Holiday dialog of Leave management > Leave configuration. The real tab, the real hook and section,
 * the real leave service; only the network is replaced. The server's own checks are not run here.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const FIELD = {
  id: 52,
  key: 'holiday_note',
  label: 'Holiday note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
} as const

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

async function openHolidayDialog(opts: { canManage?: boolean; postReply?: unknown; postStatus?: number } = {}) {
  const posts: Record<string, unknown>[] = []
  const screen = await screenKit({
    pathname: '/module/hrit-solutions/leave-management/leave-configuration',
    respond: (call) => {
      if (call.path.endsWith('/leave/holidays')) {
        if (call.method === 'POST') {
          posts.push(call.body as Record<string, unknown>)
          return opts.postReply ?? { status: 1, message: 'Holiday added successfully', data: { id: 31 } }
        }
        return { status: 1, message: 'ok', data: [] }
      }
      if (call.path.endsWith('/leave/weekdays')) return { status: 1, message: 'ok', data: [] }
      if (call.path.endsWith('/field-settings/resolve/hrms_holidays/create')) {
        return { success: true, message: 'ok', data: { entity: 'hrms_holidays', surface: 'create', can_manage: opts.canManage ?? false, fields: [FIELD] } }
      }
      return { status: 1, message: 'ok', data: [] }
    },
  })
  active = screen
  const { default: HolidayCalendarTab } = await import('../../components/domain/hrms/hrit/leave-management/leave-configuration/components/HolidayCalendarTab')

  await screen.mount(screen.k.h(HolidayCalendarTab, { isLoading: false }))
  await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Add Holiday'), 'Add Holiday')
  await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Add Holiday')!)
  await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the custom field')

  return { screen, posts }
}

/** Types a name and picks a day in the calendar, the way a person does. */
async function fillHoliday(screen: Awaited<ReturnType<typeof screenKit>>) {
  const { k } = screen
  const name = k.all('input').find((input) => input.getAttribute('id') === 'holidayName')
  assert.ok(name, 'the holiday name is drawn')
  await typeInto(k, name!, 'Founders day')

  const trigger = k.all('button').find((button) => button.getAttribute('id') === 'holidayDate')
  assert.ok(trigger, 'the date box is drawn')
  await k.click(trigger!)
  await waitFor(k, () => k.all('[role="gridcell"] button, [role="grid"] button').length > 0, 'the calendar')
  const day = k.all('[role="gridcell"] button, [role="grid"] button').find((button) => textOf(button) === '15')
  assert.ok(day, 'the 15th is drawn')
  await k.click(day!)
  await k.tick(40)
}

const save = (screen: Awaited<ReturnType<typeof screenKit>>) => screen.k.all('button').find((button) => textOf(button) === 'Save')

describe('holiday custom fields', () => {
  it('draws the shared section in the existing Holiday dialog, blocks an empty required answer and sends a filled one with the holiday', async () => {
    const { screen, posts } = await openHolidayDialog()
    await fillHoliday(screen)

    assert.ok(save(screen), 'Save is drawn')
    await screen.k.click(save(screen)!)
    await screen.k.tick(40)
    assert.equal(posts.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const label = screen.k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
    const control = label?.getAttribute('for') ? screen.k.w.document.getElementById(label.getAttribute('for')!) : null
    assert.ok(control, 'the custom answer box is drawn')
    await typeInto(screen.k, control!, 'Office closed')
    await screen.k.click(save(screen)!)
    await waitFor(screen.k, () => posts.length === 1, 'the holiday request')

    assert.equal(posts[0].holiday_name, 'Founders day')
    assert.deepEqual((posts[0] as { custom_fields?: unknown }).custom_fields, { '52': 'Office closed' })
  })

  it('shows the Add or change custom fields link only to a person who may manage fields', async () => {
    const { screen } = await openHolidayDialog({ canManage: true })
    assert.match(screen.k.bodyText(), /Add or change custom fields/)
  })

  it('does not show that link to a person who may not manage fields', async () => {
    const { screen } = await openHolidayDialog({ canManage: false })
    assert.doesNotMatch(screen.k.bodyText(), /Add or change custom fields/)
  })

  it('says so when the holiday was made but its custom fields were not saved', async () => {
    const { screen, posts } = await openHolidayDialog({
      postReply: { status: 1, message: 'Holiday added successfully', data: { id: 31 }, custom_fields: { error: 'The answers could not be written.' } },
    })
    await fillHoliday(screen)
    const label = screen.k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
    const control = screen.k.w.document.getElementById(label!.getAttribute('for')!)
    await typeInto(screen.k, control!, 'Office closed')
    await screen.k.click(save(screen)!)
    await waitFor(screen.k, () => posts.length === 1, 'the holiday request')
    await waitFor(screen.k, () => screen.k.bodyText().includes('Its custom fields were NOT saved'), 'the notice')
    assert.match(screen.k.bodyText(), /The answers could not be written\./)
  })
})
