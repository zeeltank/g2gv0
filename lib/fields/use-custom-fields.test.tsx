import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { PlatformApiError } from './client'
import { settle } from './dom-helpers'
import { createFakeFieldsClient, employeeRowsFixture, EMPLOYEE, LEAD, rowFixture, type FakeFieldsClient } from './fake-client'
import type { UseCustomFields, UseCustomFieldsOptions } from './use-custom-fields'
import { REQUIRED_MESSAGE } from './validate'

/**
 * The hook a form uses, driven through a tiny component with a fake client: what it loads, what it seeds, what it sends and what it refuses.
 *
 * The fixture world (lib/fields/fake-client.ts) has five fields on the employee: 11 a phone number (not required), 12 a blood group (a required list), 13 languages
 * (pick several), 14 a date, and 22 a yes / no the platform offers and this organisation has switched on.
 */

const RECORD = 5
/** A fresh copy each time: the fake writes what is saved into it, and a test must not hand its answers to the next. */
const withAnswers = () => ({ [EMPLOYEE]: { [RECORD]: { 11: '+91 98765 43210', 12: 'b_positive', 13: '|english|' } as Record<number, string | null> } })

async function mount(initial: Partial<UseCustomFieldsOptions> & { client: FakeFieldsClient | UseCustomFieldsOptions['client'] }, waitForLoad = true) {
  const k = await kit()
  const { useCustomFields } = await import('./use-custom-fields')
  const box: { current: UseCustomFields | null } = { current: null }

  function Harness({ options }: { options: UseCustomFieldsOptions }) {
    const hook = useCustomFields(options)
    k.React.useEffect(() => {
      box.current = hook
    })
    return null
  }

  // The render and the first turn of the timers are one `act`: a refused request settles a promise later than an answered one, and that update must still be inside.
  const show = (next: Partial<UseCustomFieldsOptions>) =>
    k.act(async () => {
      k.root.render(k.h(Harness, { options: { entity: EMPLOYEE, surface: 'create', ...initial, ...next } }) as never)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  await show({})
  if (waitForLoad) await settle(k)

  const get = () => box.current as UseCustomFields
  const act = async (work: () => void | Promise<unknown>) => {
    await k.act(async () => {
      await work()
    })
    await settle(k)
  }

  return { k, get, show, act }
}

const ids = (hook: UseCustomFields) => hook.fields.map((field) => field.id)

describe('useCustomFields: loading', () => {
  afterEach(disposeAll)

  it('shows loading and no fields until the server answers, then the fields in order, for a form with no record yet', async () => {
    const client = createFakeFieldsClient()
    const release = client.hold('resolveFields')
    const { k, get } = await mount({ client }, false)

    assert.equal(get().loading, true)
    assert.deepEqual(get().fields, [])

    release()
    await settle(k)

    assert.equal(get().loading, false)
    assert.deepEqual(ids(get()), [11, 12, 13, 14, 22])
    assert.deepEqual(client.callsTo('resolveFields')[0].args, [EMPLOYEE, 'create', null])
  })

  it('asks for the record’s answers on an edit screen and starts with them, for the fields this person may fill', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client, surface: 'edit', recordId: RECORD })

    assert.deepEqual(client.callsTo('resolveFields')[0].args, [EMPLOYEE, 'edit', RECORD])
    assert.equal(get().values[11], '+91 98765 43210')
    assert.equal(get().values[12], 'b_positive')
    assert.equal(get().values[14], null)
    assert.equal(get().dirty, false)
  })

  it('says whether this person may change the fields of this kind of record, from the same reply that carries the fields, and no until it knows', async () => {
    const plain = createFakeFieldsClient()
    const yes = { ...plain, resolveFields: async (...args: Parameters<typeof plain.resolveFields>) => ({ ...(await plain.resolveFields(...args)), can_manage: true }) }

    const silent = await mount({ client: plain })
    assert.equal(silent.get().canManage, false, 'a reply that does not say is a no')

    const asked = await mount({ client: yes as never })
    assert.equal(asked.get().canManage, true)

    const failing = createFakeFieldsClient()
    failing.failNext('resolveFields', new PlatformApiError('The server is down.', 500))
    const down = await mount({ client: failing })
    assert.equal(down.get().canManage, false, 'and a form that could not load its fields offers nothing to change them')
  })

  it('loads nothing while disabled or with no record kind', async () => {
    const client = createFakeFieldsClient()
    const off = await mount({ client, enabled: false })
    assert.equal(off.get().loading, false)
    assert.deepEqual(off.get().fields, [])
    await disposeAll()

    const none = await mount({ client, entity: null })
    assert.equal(none.get().loading, false)
    assert.equal(client.callsTo('resolveFields').length, 0)
  })

  it('says why the fields could not be loaded and shows none, so the rest of the form still works', async () => {
    const client = createFakeFieldsClient()
    client.failNext('resolveFields', new PlatformApiError('The server is down.', 500))
    const { get, act } = await mount({ client })

    assert.equal(get().error, 'The server is down.')
    assert.deepEqual(get().fields, [])
    assert.equal(get().loading, false)
    await act(() => {
      assert.equal(get().validate(), true, 'no fields, nothing to refuse')
    })
  })

  it('never shows the last form’s fields for the next one: a late answer for the old screen is dropped', async () => {
    const lead = { ...rowFixture({ id: 31, label: 'Lead source', type: 'text', section: 'main' }), entity: LEAD }
    const client = createFakeFieldsClient({ rows: [...employeeRowsFixture(), lead] })
    const slow = client.hold('resolveFields')
    const { k, get, show } = await mount({ client }, false)

    await show({ entity: LEAD })
    await settle(k)
    assert.deepEqual(ids(get()), [31], 'the lead’s own fields')

    slow()
    await settle(k)
    assert.deepEqual(ids(get()), [31], 'the employee’s late answer changed nothing')
  })

  it('shows loading again at once when the record changes, and does not keep what was typed for the other record', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { k, get, show, act } = await mount({ client, surface: 'edit', recordId: RECORD })

    await act(() => get().setValue(11, '+91 11111 11111'))
    assert.equal(get().dirty, true)

    const release = client.hold('resolveFields')
    await show({ recordId: 6 })
    assert.equal(get().loading, true)
    assert.deepEqual(get().values, {})
    release()
    await settle(k)
    assert.equal(get().dirty, false)
    assert.equal(get().values[11], null)
  })

  it('does not fetch again when a screen builds a new client object on every render', async () => {
    const client = createFakeFieldsClient()
    const { k, show } = await mount({ client: { ...client } })
    for (let render = 0; render < 4; render += 1) {
      await show({ client: { ...client } })
      await settle(k, 2)
    }
    assert.equal(client.callsTo('resolveFields').length, 1)
  })
})

describe('useCustomFields: what is sent', () => {
  afterEach(disposeAll)

  it('on a create screen sends every answer that is not empty, as the server stores it, and nothing else', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    assert.deepEqual(get().payload, {})

    await act(() => {
      get().setValue(11, '  +91 98765 43210 ')
      get().setValue(12, 'a_positive')
      get().setValue(13, '|gujarati|english|')
      get().setValue(14, '   ')
    })

    assert.deepEqual(get().payload, { '11': '+91 98765 43210', '12': 'a_positive', '13': '|english|gujarati|' })
  })

  it('on an edit screen sends only what changed, and a cleared answer as null', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient({ answers: withAnswers() }), surface: 'edit', recordId: RECORD })
    assert.deepEqual(get().payload, {})

    await act(() => get().setValue(13, '|english|hindi|'))
    assert.deepEqual(get().payload, { '13': '|english|hindi|' })

    await act(() => get().setValue(13, '|english|'))
    assert.deepEqual(get().payload, {}, 'put back to what it was, nothing to send')
    assert.equal(get().dirty, false)

    await act(() => get().setValue(11, ''))
    assert.deepEqual(get().payload, { '11': null })
    assert.equal(get().dirty, true)
  })

  it('never sends, or asks for, a field this person may not fill: hidden from them or read-only', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.maskField(11)
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })

    const masked = get().fields.find((field) => field.id === 11)
    assert.equal(masked?.masked, true)
    assert.ok(!(11 in get().values), 'a hidden answer is not in the values, so it cannot be written back as nothing')

    await act(() => get().setValue(11, 'overwrite'))
    assert.deepEqual(get().payload, {}, 'even if a screen tried to')
    assert.equal(get().dirty, false)
  })

  it('replaces the whole map at once for a section that edits it that way', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    await act(() => get().setValues({ 11: '+91 98765 43210', 12: 'o_positive' }))
    assert.deepEqual(get().payload, { '11': '+91 98765 43210', '12': 'o_positive' })
  })
})

describe('useCustomFields: a form that is closed and opened again', () => {
  afterEach(disposeAll)

  it('starts clean: no answer and no sentence from the last time, and the fields are read again', async () => {
    const client = createFakeFieldsClient()
    const { k, get, show, act } = await mount({ client })

    await act(() => {
      assert.equal(get().validate(), false)
    })
    await act(() => get().setValue(11, '+91 98765 43210'))
    assert.deepEqual(get().errors, { 12: REQUIRED_MESSAGE })
    assert.equal(get().values[11], '+91 98765 43210')
    const reads = client.callsTo('resolveFields').length

    await show({ enabled: false })
    assert.deepEqual(get().fields, [], 'switched off: nothing to show')

    await show({ enabled: true })
    await settle(k)
    assert.equal(client.callsTo('resolveFields').length, reads + 1, 'read again, not remembered from the last opening')
    assert.deepEqual(get().errors, {}, 'the sentence of the last attempt is not under a box that has not been touched')
    assert.equal(get().values[11] ?? null, null, 'and what was typed is gone')
  })

  it('does not drop the sentences of a form that stays open', async () => {
    const { get, show, act } = await mount({ client: createFakeFieldsClient() })

    await act(() => {
      assert.equal(get().validate(), false)
    })
    await show({})
    assert.deepEqual(get().errors, { 12: REQUIRED_MESSAGE })
  })
})

describe('useCustomFields: typing in the whole-map way', () => {
  afterEach(disposeAll)

  it('takes away the sentence of the field whose answer changed and keeps the others', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })

    await act(() => get().setValues({ 11: '12', 12: null }))
    await act(() => {
      assert.equal(get().validate(), false)
    })
    assert.deepEqual(Object.keys(get().errors).sort(), ['11', '12'], 'a bad phone number and a missing required answer')

    await act(() => get().setValues({ ...get().values, 12: 'a_positive' }))
    assert.deepEqual(Object.keys(get().errors), ['11'], 'the blood group was answered: its sentence goes; the phone number is still wrong')

    await act(() => get().setValues({ ...get().values, 11: '+91 98765 43210' }))
    assert.deepEqual(get().errors, {})
  })

  it('leaves a sentence alone when the map is handed back with the same answers', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })

    await act(() => {
      assert.equal(get().validate(), false)
    })
    await act(() => get().setValues({ ...get().values }))
    assert.deepEqual(get().errors, { 12: REQUIRED_MESSAGE })
  })
})

describe('useCustomFields: checking before sending', () => {
  afterEach(disposeAll)

  it('refuses a create form whose required field has no answer, says so on that field, and lets it through once answered', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })

    await act(() => {
      assert.equal(get().validate(), false)
    })
    assert.deepEqual(get().errors, { 12: REQUIRED_MESSAGE })

    await act(() => get().setValue(12, 'a_positive'))
    assert.deepEqual(get().errors, {}, 'typing clears that field’s message')
    await act(() => {
      assert.equal(get().validate(), true)
    })
  })

  it('names the problem with an answer in a sentence, on the field', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    await act(() => {
      get().setValue(12, 'a_positive')
      get().setValue(11, '12')
    })
    await act(() => {
      assert.equal(get().validate(), false)
    })
    assert.equal(get().errors[11], 'Enter a phone number such as +91 98765 43210.')
    assert.ok(!(12 in get().errors))
  })

  it('on an edit screen does not demand a required field the person never touched, but does when they emptied it', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient({ answers: { [EMPLOYEE]: { [RECORD]: {} } } }), surface: 'edit', recordId: RECORD })
    await act(() => {
      assert.equal(get().validate(), true)
    })

    await act(() => get().setValue(12, 'a_positive'))
    await act(() => get().setValue(12, null))
    await act(() => {
      assert.equal(get().validate(), true, 'back to what it was (nothing): not a change, so not demanded')
    })
  })
})

describe('useCustomFields: the server’s answer', () => {
  afterEach(disposeAll)

  it('puts custom_fields.<id> messages next to their fields, and says which sections they are in so a wizard can jump there', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    let applied = null as ReturnType<UseCustomFields['applyServerErrors']> | null

    await act(() => {
      applied = get().applyServerErrors({
        'custom_fields.14': ['Enter a date such as 2026-04-01.'],
        'custom_fields.11': ['That number is not allowed.', 'Second sentence.'],
        'custom_fields.999': ['This field is gone.'],
        name: ['A host message, not ours.'],
      })
    })

    assert.deepEqual(applied, { ids: [11, 14], sections: ['personal', 'employment'], first: 11, unplaced: ['This field is gone.'] })
    assert.deepEqual(get().errors, { 11: 'That number is not allowed.', 14: 'Enter a date such as 2026-04-01.' })
  })

  it('reads one sentence as well as a list, and the failure that carries the messages', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    await act(() => {
      get().applyServerErrors({ 'custom_fields.11': 'A single sentence.' })
    })
    assert.equal(get().errors[11], 'A single sentence.')

    await act(() => {
      get().applyServerErrors(new PlatformApiError('Invalid', 422, { 'custom_fields.12': ['From an error.'] }))
    })
    assert.equal(get().errors[12], 'From an error.')
    assert.equal(get().errors[11], 'A single sentence.', 'earlier messages stay until the field is touched')

    await act(() => {
      const nothing = get().applyServerErrors(null)
      assert.deepEqual(nothing, { ids: [], sections: [], first: null, unplaced: [] })
    })
  })

  it('saves what changed through the generic route and treats it as the new starting point', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })
    let outcome: Awaited<ReturnType<UseCustomFields['save']>> | null = null

    await act(() => get().setValue(11, '+91 99999 99999'))
    await act(async () => {
      outcome = await get().save()
    })

    assert.equal(outcome!.ok, true)
    assert.deepEqual(client.callsTo('saveValues')[0].args, [EMPLOYEE, RECORD, { '11': '+91 99999 99999' }])
    assert.equal(client.answers[EMPLOYEE][RECORD][11], '+91 99999 99999')
    assert.equal(get().dirty, false)
    assert.deepEqual(get().payload, {})
    assert.equal(get().values[11], '+91 99999 99999')
  })

  it('sends nothing, and says it went well, when nothing changed', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })
    let outcome: Awaited<ReturnType<UseCustomFields['save']>> | null = null
    await act(async () => {
      outcome = await get().save()
    })
    assert.equal(outcome!.ok, true)
    assert.equal(client.callsTo('saveValues').length, 0)
  })

  it('does not ask the server when the form is not valid, and says what is wrong', async () => {
    const client = createFakeFieldsClient()
    const { get, act } = await mount({ client })
    let outcome: Awaited<ReturnType<UseCustomFields['save']>> | null = null
    await act(async () => {
      outcome = await get().save(77)
    })
    assert.equal(outcome!.ok, false)
    assert.equal(outcome!.message, 'Some answers need fixing before this can be saved.')
    assert.deepEqual(get().errors, { 12: REQUIRED_MESSAGE })
    assert.equal(client.callsTo('saveValues').length, 0)
  })

  it('saves for a record the host has just made, when given its id', async () => {
    const client = createFakeFieldsClient()
    const { get, act } = await mount({ client })
    await act(() => get().setValue(12, 'o_positive'))
    await act(async () => {
      const outcome = await get().save(77)
      assert.equal(outcome.ok, true)
    })
    assert.deepEqual(client.callsTo('saveValues')[0].args, [EMPLOYEE, 77, { '12': 'o_positive' }])
  })

  it('has nowhere to save to without a record, and says so', async () => {
    const { get, act } = await mount({ client: createFakeFieldsClient() })
    await act(async () => {
      const outcome = await get().save()
      assert.equal(outcome.ok, false)
      assert.equal(outcome.message, 'There is no saved record to put these answers on yet.')
    })
  })

  it('keeps an answer the server refused as a change, with its sentence, and clears the ones it kept', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.refuse(11, 'That number is not one we can call.')
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })
    await act(() => {
      get().setValue(11, '+91 99999 99999')
      get().setValue(13, '|english|hindi|')
    })
    await act(async () => {
      const outcome = await get().save()
      assert.equal(outcome.ok, false)
      assert.equal(outcome.message, 'One answer could not be saved.')
      assert.equal(outcome.result?.saved, 1)
    })

    assert.deepEqual(get().errors, { 11: 'That number is not one we can call.' })
    assert.deepEqual(get().payload, { '11': '+91 99999 99999' }, 'the refused answer is still waiting to be fixed')
    assert.equal(get().dirty, true)
  })

  it('when every answer is refused (a 422), shows the sentences on their fields and says it did not save', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.refuse(11, 'That number is not one we can call.')
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })
    await act(() => get().setValue(11, '+91 99999 99999'))
    await act(async () => {
      const outcome = await get().save()
      assert.equal(outcome.ok, false)
      assert.equal(outcome.result, null)
      // The sentence the server gave for the field comes ahead of its generic "Nothing was saved.": it is the half that says what to do.
      assert.equal(outcome.message, 'That number is not one we can call.')
    })
    assert.equal(get().errors[11], 'That number is not one we can call.')
  })

  it('says it could not save, in a sentence, when the connection fails', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get, act } = await mount({ client, surface: 'edit', recordId: RECORD })
    await act(() => get().setValue(11, '+91 99999 99999'))
    client.failNext('saveValues', new Error('Failed to fetch'))
    await act(async () => {
      const outcome = await get().save()
      assert.equal(outcome.ok, false)
      assert.equal(outcome.message, 'Failed to fetch')
    })
    assert.equal(get().dirty, true, 'nothing was lost')
  })
})
