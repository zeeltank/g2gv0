import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { listAnswer, opportunity, pipelineAnswer, REASONS } from './fixtures'
import { screenKit, type Call } from './screen-kit'

/**
 * The board and the form when an organisation chose its own lost stage (Master Setup > Won and lost stages): the pipeline answer says `lost: "Dropped"`, and the move INTO "Dropped" is the one that
 * asks why; "Closed Lost" is then just a stage. An organisation that chose nothing has no `lost` in the answer and everything is as it always was. The real board, dialog and service client, only
 * the network replaced (the helpers are the ones of opportunity-board.test.tsx and opportunity-form.test.tsx, cut down).
 */

const STAGES = ['Prospecting', 'Negotiation/Review', 'Closed Won', 'Closed Lost', 'Deal Won', 'Dropped']

/** What a stage move says about the deal: the stage and the reason (the request also carries the session's own fields). */
const sent = (call: Call): Record<string, unknown> => {
  const body = call.body as Record<string, unknown>

  return Object.fromEntries(['salesStage', 'lossReasonCode', 'closeReason'].filter((key) => key in body).map((key) => [key, body[key]]))
}

/** The pipeline answer of an organisation that chose "Deal Won" and "Dropped", or (with `own` false) of one that chose nothing. */
function answer(own: boolean) {
  const base = pipelineAnswer(REASONS, STAGES)

  return own ? { ...base, data: { ...base.data, won: 'Deal Won', lost: 'Dropped' } } : base
}

async function openBoard(own: boolean) {
  const items = [opportunity()]
  const moves: Call[] = []
  const screen = await screenKit({
    respond: async (call: Call) => {
      if (call.path.endsWith('/crm/opportunities/pipeline')) return answer(own)
      if (call.method === 'PUT' && call.path.endsWith('/stage')) {
        moves.push(call)
        const body = call.body as { salesStage: string }
        items[0].salesStage = body.salesStage

        return { status: 1, message: 'Stage updated.', data: { ...items[0], loss_reason: null } }
      }
      if (call.path.endsWith('/crm/opportunities')) return listAnswer(items)
      return undefined
    },
  })
  const { OpportunityKanbanView } = await import('../../components/domain/crm/opportunity-kanban-view')
  await screen.mount(screen.k.h(OpportunityKanbanView), 40)

  const { k } = screen
  const w = k.w
  const column = (label: string) => k.all('div').find((d) => d.className.includes('w-[220px]') && d.querySelector('span.text-sm')?.textContent === label) ?? null
  const dialog = () => k.one('[role="dialog"]')
  const select = () => dialog()?.querySelector('select') as HTMLSelectElement | null
  const submitButton = () => (dialog() ? (Array.from(dialog()!.querySelectorAll('button')).find((b) => /Mark as lost|Saving/.test(b.textContent ?? '')) ?? null) : null)
  const drop = async (id: string, label: string) => {
    const target = column(label)
    assert.ok(target, `a ${label} column`)
    const event = new w.Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { getData: (type: string) => (type === 'text/crm-opportunity-id' ? id : ''), setData: () => undefined, dropEffect: '', effectAllowed: '' } })
    await k.act(async () => { target.dispatchEvent(event) })
    await k.tick(30)
  }
  const setValue = async (el: HTMLElement, value: string) => {
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
      el.dispatchEvent(new w.Event('change', { bubbles: true }))
    })
    await k.tick(10)
  }
  const submit = async () => { await k.click(submitButton()!); await k.tick(30); await k.tick(30) }

  return { ...screen, column, dialog, select, drop, setValue, submit, moves }
}

describe('the board when the organisation chose its own lost stage', () => {
  afterEach(async () => { await disposeAll() })

  it('asks why when a card is dropped on that stage, and moves nothing until the person has answered', async () => {
    const s = await openBoard(true)
    await s.drop('31', 'Dropped')

    assert.ok(s.dialog(), 'a dialog is open')
    assert.equal(s.dialog()!.querySelector('h2')!.textContent, 'Why was this opportunity lost?')
    assert.equal(s.moves.length, 0, 'no request went out')
    s.restore()
  })

  it('sends the reason with the move into that stage', async () => {
    const s = await openBoard(true)
    await s.drop('31', 'Dropped')
    await s.setValue(s.select()!, 'price')
    await s.submit()

    assert.equal(s.moves.length, 1)
    assert.deepEqual(sent(s.moves[0]), { salesStage: 'Dropped', lossReasonCode: 'price' })
    absent(s.dialog(), 'the dialog closed')
    s.restore()
  })

  it('moves a card dropped on Closed Lost at once, with no reason, because it is just a stage now', async () => {
    const s = await openBoard(true)
    await s.drop('31', 'Closed Lost')

    assert.equal(s.dialog(), null)
    assert.equal(s.moves.length, 1)
    assert.deepEqual(sent(s.moves[0]), { salesStage: 'Closed Lost' })
    s.restore()
  })
})

describe('the board when the organisation chose nothing', () => {
  afterEach(async () => { await disposeAll() })

  it('asks why on Closed Lost and moves a card dropped on Dropped at once, exactly as before', async () => {
    const s = await openBoard(false)

    await s.drop('31', 'Dropped')
    assert.equal(s.dialog(), null)
    assert.deepEqual(s.moves.map(sent), [{ salesStage: 'Dropped' }])
    await s.drop('31', 'Closed Lost')
    assert.ok(s.dialog(), 'Closed Lost asks why')
    assert.equal(s.moves.length, 1, 'and nothing was sent for it yet')
    s.restore()
  })
})

// ── the form ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const PICKLIST = STAGES.map((value, index) => ({ value, label: value, sortOrder: index, isDefault: index === 0 }))
const picklists = { salesStage: PICKLIST, leadSource: [], potentialType: [], forecastCategory: [] }

async function openForm(own: boolean) {
  const screen = await screenKit({
    campaigns: false,
    respond: (call: Call) => {
      if (call.path.endsWith('/crm/opportunities/pipeline')) return answer(own)
      if (call.path.endsWith('/product-master/lines')) return { status: 1, data: [] }
      if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Asha', last_name: 'Menon' }]
      if (call.path.endsWith('/crm/organizations')) return listAnswer([])
      return undefined
    },
  })
  const { CreateOpportunityModal } = await import('../../components/domain/crm/create-opportunity-modal')
  await screen.mount(screen.k.h(CreateOpportunityModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, opportunity: null, picklists }), 60)
  await screen.k.tick(40)

  const { k } = screen
  const w = k.w
  const reasonBox = () => k.one('[data-loss-reason-field] select') as HTMLSelectElement | null
  const chooseStage = async (label: string) => {
    const trigger = k.all('[role="combobox"]').find((c) => PICKLIST.some((s) => c.textContent?.trim() === s.label) || c.textContent?.trim() === '—')
    assert.ok(trigger, 'the Sales Stage box')
    await k.click(trigger)
    await k.tick(10)
    const option = k.all('[role="option"]').find((o) => o.textContent?.trim() === label)
    assert.ok(option, `${label} is among the stages`)
    await k.act(async () => { option.dispatchEvent(new w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(10)
  }

  return { ...screen, reasonBox, chooseStage }
}

describe('the opportunity form when the organisation chose its own lost stage', () => {
  afterEach(async () => { await disposeAll() })

  it('shows the Reason box for that stage and not for Closed Lost', async () => {
    const s = await openForm(true)
    assert.equal(s.reasonBox(), null, 'not while the stage is something else')

    await s.chooseStage('Dropped')
    assert.ok(s.reasonBox(), 'the Reason box for Dropped')
    assert.deepEqual(Array.from(s.reasonBox()!.options).map((o) => o.value), ['', ...REASONS.map((r) => r.code)])

    await s.chooseStage('Closed Lost')
    assert.equal(s.reasonBox(), null, 'Closed Lost is just a stage now')
    s.restore()
  })
})

describe('the opportunity form when the organisation chose nothing', () => {
  afterEach(async () => { await disposeAll() })

  it('shows the Reason box for Closed Lost and not for Dropped, as it always did', async () => {
    const s = await openForm(false)

    await s.chooseStage('Dropped')
    assert.equal(s.reasonBox(), null)
    await s.chooseStage('Closed Lost')
    assert.ok(s.reasonBox())
    s.restore()
  })
})
