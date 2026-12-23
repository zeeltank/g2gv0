import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Add / Edit Category dialog of Expense management > Expense Categories. The real page, the real hook and
 * section, the real expense service; only the network is replaced. The server's own checks are not run here.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const FIELD = {
  id: 63,
  key: 'category_note',
  label: 'Category note',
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

const EXISTING = { id: 8, name: 'Meals', code: 'MEL', description: null, max_amount: null, requires_receipt: false, status: 1, item_count: 0 }

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

async function open(opts: { canManage?: boolean; postReply?: unknown; edit?: boolean } = {}) {
  const writes: { method: string; path: string; body: Record<string, unknown> }[] = []
  const surface = opts.edit ? 'edit' : 'create'
  const screen = await screenKit({
    pathname: '/module/hrit-solutions/expense-management/expense-categories',
    respond: (call) => {
      if (call.path.endsWith('/expenses/categories') && call.method === 'GET') return { status: 1, data: opts.edit ? [EXISTING] : [] }
      if (call.path.includes('/expenses/categories') && (call.method === 'POST' || call.method === 'PUT')) {
        writes.push({ method: call.method, path: call.path, body: call.body as Record<string, unknown> })
        return opts.postReply ?? { status: 1, message: 'Category created.', data: { ...EXISTING, id: 9, name: 'Travel' } }
      }
      if (call.path.includes(`/field-settings/resolve/hrms_expense_categories/${surface}`)) {
        return { success: true, message: 'ok', data: { entity: 'hrms_expense_categories', surface, can_manage: opts.canManage ?? false, fields: [FIELD] } }
      }
      return { status: 1, message: 'ok', data: [] }
    },
  })
  active = screen
  const { default: ExpenseCategoriesPage } = await import('../../components/domain/hrms/hrit/expense-management/expense-categories/page')

  await screen.mount(screen.k.h(ExpenseCategoriesPage, {}))
  const opener = opts.edit ? 'Edit Meals' : 'Add Category'
  await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === opener || button.getAttribute('aria-label') === opener), opener)
  await screen.k.click(screen.k.all('button').find((button) => textOf(button) === opener || button.getAttribute('aria-label') === opener)!)
  await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the custom field')

  return { screen, writes }
}

const nameBox = (screen: Awaited<ReturnType<typeof screenKit>>) => screen.k.all('input').find((input) => input.getAttribute('placeholder') === 'e.g. Travel')
const answerBox = (screen: Awaited<ReturnType<typeof screenKit>>) => {
  const label = screen.k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
  return label?.getAttribute('for') ? screen.k.w.document.getElementById(label.getAttribute('for')!) : null
}
const submit = (screen: Awaited<ReturnType<typeof screenKit>>) => screen.k.all('button').find((button) => button.getAttribute('type') === 'submit')

describe('expense category custom fields', () => {
  it('draws the shared section in the existing Add Category dialog, blocks an empty required answer and sends a filled one with the category', async () => {
    const { screen, writes } = await open()
    await typeInto(screen.k, nameBox(screen)!, 'Travel')

    assert.ok(submit(screen), 'the Add Category button is drawn')
    await screen.k.click(submit(screen)!)
    await screen.k.tick(40)
    assert.equal(writes.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const box = answerBox(screen)
    assert.ok(box, 'the custom answer box is drawn')
    await typeInto(screen.k, box!, 'Economy only')
    await screen.k.click(submit(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the category request')

    assert.equal(writes[0].method, 'POST')
    assert.equal(writes[0].body.name, 'Travel')
    assert.deepEqual(writes[0].body.custom_fields, { '63': 'Economy only' })
  })

  it('sends only a changed answer when an existing category is edited, with the edit surface and the record', async () => {
    const { screen, writes } = await open({ edit: true })
    const box = answerBox(screen)
    assert.ok(box, 'the custom answer box is drawn')
    await typeInto(screen.k, box!, 'Per diem')
    await screen.k.click(submit(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the category request')

    assert.equal(writes[0].method, 'PUT')
    assert.ok(writes[0].path.endsWith('/expenses/categories/8'))
    assert.deepEqual(writes[0].body.custom_fields, { '63': 'Per diem' })
  })

  it('shows the Add or change custom fields link only to a person who may manage fields', async () => {
    const yes = await open({ canManage: true })
    assert.match(yes.screen.k.bodyText(), /Add or change custom fields/)
    active?.restore()
    await disposeAll()

    const no = await open({ canManage: false })
    assert.doesNotMatch(no.screen.k.bodyText(), /Add or change custom fields/)
  })

  it('says so when the category was made but its custom fields were not saved', async () => {
    const { screen, writes } = await open({
      postReply: { status: 1, message: 'Category created.', data: { ...EXISTING, id: 9 }, custom_fields: { error: 'The answers could not be written.' } },
    })
    await typeInto(screen.k, nameBox(screen)!, 'Travel')
    await typeInto(screen.k, answerBox(screen)!, 'Economy only')
    await screen.k.click(submit(screen)!)
    await waitFor(screen.k, () => writes.length === 1, 'the category request')
    await waitFor(screen.k, () => screen.k.bodyText().includes('Its custom fields were NOT saved'), 'the notice')
    assert.match(screen.k.bodyText(), /The answers could not be written\./)
  })
})
