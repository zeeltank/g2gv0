import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { PlatformApiError } from './client'
import { settle } from './dom-helpers'
import { createFakeFieldsClient, employeeRowsFixture, EMPLOYEE, type FakeFieldsClient } from './fake-client'
import type { ResolvedField } from './types'
import type { ListFields, UseListFieldsOptions } from './use-list-fields'
import { IDS_PER_CALL } from './use-list-fields'

/**
 * The hook a LIST screen uses for custom columns, filters and download columns, driven through a tiny component with a fake client.
 *
 * The fixture world (lib/fields/fake-client.ts) has these fields on the employee for a list: 11 a phone number, 12 a blood group (pick one), 13 languages (pick
 * several), 14 a date, 22 a yes / no the platform offers and this organisation switched on. (15 is hidden and 21 is offered but off, so neither is in a list.)
 */

const withAnswers = () => ({
  [EMPLOYEE]: {
    5: { 11: '+91 98765 43210', 12: 'b_positive', 13: '|english|hindi|', 14: '2026-04-01', 22: 'yes' } as Record<number, string | null>,
    6: { 11: null, 12: null } as Record<number, string | null>,
  },
})

async function mount(initial: Partial<UseListFieldsOptions> & { client: FakeFieldsClient | UseListFieldsOptions['client'] }) {
  const k = await kit()
  const { useListFields } = await import('./use-list-fields')
  const box: { current: ListFields | null } = { current: null }

  function Harness({ options }: { options: UseListFieldsOptions }) {
    const hook = useListFields(options)
    k.React.useEffect(() => {
      box.current = hook
    })
    return null
  }

  const show = (next: Partial<UseListFieldsOptions>) =>
    k.act(async () => {
      k.root.render(k.h(Harness, { options: { entity: EMPLOYEE, recordIds: [5, 6], ...initial, ...next } }) as never)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  await show({})
  await settle(k)

  return { k, get: () => box.current as ListFields, show }
}

const ids = (fields: ResolvedField[]) => fields.map((field) => field.id)

describe('useListFields', () => {
  afterEach(disposeAll)

  it('gives a person who may see everyone the columns and the filters, and one answer call for the people on screen', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client })

    assert.deepEqual(ids(get().columns), [11, 12, 13, 14, 22])
    assert.deepEqual(ids(get().filters), [11, 12, 13, 14, 22])
    assert.equal(get().error, null)
    assert.equal(client.callsTo('getValues').length, 1)
    assert.deepEqual(client.callsTo('getValues')[0].args, [EMPLOYEE, [5, 6], [11, 12, 13, 14, 22]], 'the people on screen, and the fields the table shows (here all five)')
    assert.deepEqual(client.callsTo('resolveFields').map((call) => call.args[1]).sort(), ['filter', 'list'])
  })

  it('reads an answer as a person would: a choice by its label, yes / no as words, several picks in a line, a date as a day', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client })
    const field = (id: number) => get().columns.find((column) => column.id === id) as ResolvedField

    assert.equal(get().textOf(5, field(11)), '+91 98765 43210')
    assert.equal(get().textOf(5, field(12)), 'B positive')
    assert.equal(get().textOf(5, field(13)), 'English, Hindi')
    assert.equal(get().textOf(5, field(22)), 'Yes')
    assert.equal(get().textOf(5, field(14)), '1 Apr 2026')
    assert.equal(get().textOf('5', field(12)), 'B positive', 'an id as text reads the same')
  })

  it('asks only for the answers of the fields the table shows, and offers every field to a download', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client, shown: 2 })

    assert.deepEqual(ids(get().shownColumns), [11, 12])
    assert.deepEqual(ids(get().columns), [11, 12, 13, 14, 22], 'a download carries all five')
    assert.deepEqual(client.callsTo('getValues')[0].args, [EMPLOYEE, [5, 6], [11, 12]], 'the page load asks for two fields, not five')
    assert.equal(get().textOf(5, get().columns[0]), '+91 98765 43210')
    assert.equal(get().textOf(5, get().columns[2]), null, 'a field the table does not show was not asked for')
  })

  it('reads every field for a download, for exactly the people downloaded, when it is asked to', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client, shown: 1 })
    const before = client.callsTo('getValues').length

    const read = await get().answersFor([5, 6])

    assert.equal(client.callsTo('getValues').length, before + 1, 'one more call, made when asked')
    assert.deepEqual(client.callsTo('getValues')[before].args, [EMPLOYEE, [5, 6], [11, 12, 13, 14, 22]])
    const field = (id: number) => get().columns.find((column) => column.id === id) as ResolvedField
    assert.equal(read(5, field(13), 'file'), 'English, Hindi')
    assert.equal(read(5, field(14), 'file'), '2026-04-01', 'a date as stored')
    assert.equal(read(5, field(22), 'file'), 'Yes')
    assert.equal(read(6, field(12), 'file'), null, 'nothing answered is nothing')
    assert.equal(get().textOf(5, field(13)), null, 'what a download read does not leak into the table')
  })

  it('reads a download of more than 500 people 500 at a time', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client })
    const before = client.callsTo('getValues').length

    const read = await get().answersFor(Array.from({ length: IDS_PER_CALL + 201 }, (_, index) => index + 1))

    assert.deepEqual(client.callsTo('getValues').slice(before).map((call) => (call.args[1] as number[]).length), [IDS_PER_CALL, 201])
    assert.equal(read(5, get().columns[1], 'file'), 'B positive')
  })

  it('refuses to make a download with columns that would be silently empty', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client })
    client.failNext('getValues', new PlatformApiError('The answers could not be read.', 500))

    await assert.rejects(() => get().answersFor([5, 6]), /could not be read/)
  })

  it('has nothing to read for a download when the person has no custom columns', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers(), canViewAll: false })
    const { get } = await mount({ client })
    const read = await get().answersFor([5, 6])

    assert.equal(client.callsTo('getValues').length, 0)
    assert.equal(read(5, { id: 11 } as ResolvedField), null)
  })

  it('keeps a date as it is stored for a download, so a spreadsheet can sort it', async () => {
    const { get } = await mount({ client: createFakeFieldsClient({ answers: withAnswers() }) })
    const date = get().columns.find((column) => column.id === 14) as ResolvedField

    assert.equal(get().textOf(5, date, 'file'), '2026-04-01')
    assert.equal(get().textOf(5, date, 'screen'), '1 Apr 2026')
  })

  it('says nothing for a person with no answer, an empty answer, or a person it was not asked about', async () => {
    const { get } = await mount({ client: createFakeFieldsClient({ answers: withAnswers() }) })
    const field = get().columns[1]

    assert.equal(get().textOf(6, field), null)
    assert.equal(get().textOf(99, field), null)
  })

  it('shows "Hidden" for an answer this person may not read, and offers no filter on it', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.maskField(14)
    const { get } = await mount({ client })
    const date = get().columns.find((column) => column.id === 14) as ResolvedField

    assert.equal(get().textOf(5, date), 'Hidden')
    assert.equal(get().textOf(5, date, 'file'), 'Hidden')
    assert.equal(get().textOf(6, date), null, 'nothing answered is still nothing, not "Hidden"')
    assert.ok(!ids(get().filters).includes(14), 'filtering by the real value would read it out a guess at a time')
  })

  it('gives a person who may see only their own record nothing, and never asks for answers', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers(), canViewAll: false })
    const { get } = await mount({ client })

    assert.deepEqual(get().columns, [])
    assert.deepEqual(get().filters, [])
    assert.equal(client.callsTo('getValues').length, 0)
    assert.equal(get().error, null)
  })

  it('asks again only when the list was read again, not when the same people are passed in a new array', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { show } = await mount({ client })

    await show({ recordIds: [5, 6] })
    assert.equal(client.callsTo('getValues').length, 1, 'the same people: nothing new to ask')

    await show({ recordIds: [5, 6], version: 1 })
    assert.equal(client.callsTo('getValues').length, 2, 'the list was read again: the answers may have changed')

    await show({ recordIds: [6, 5], version: 1 })
    assert.equal(client.callsTo('getValues').length, 3, 'other people on screen')
  })

  it('asks for at most 500 people in one call, and puts the answers together', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const many = Array.from({ length: IDS_PER_CALL * 2 + 201 }, (_, index) => index + 1)
    const { get } = await mount({ client, recordIds: many })

    assert.deepEqual(client.callsTo('getValues').map((call) => (call.args[1] as number[]).length), [IDS_PER_CALL, IDS_PER_CALL, 201])
    assert.equal(get().textOf(5, get().columns[1]), 'B positive', 'an answer from the first call')
  })

  it('keeps the answers on screen while the next page is read, so a refresh does not blank a column', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get, show, k } = await mount({ client })
    const field = get().columns[1]
    const release = client.hold('getValues')

    await show({ recordIds: [5, 6, 7], version: 1 })
    assert.equal(get().textOf(5, field), 'B positive', 'still there while the new answers are on their way')

    release()
    await settle(k)
    assert.equal(get().textOf(5, field), 'B positive')
  })

  it('loads nothing while it is off, or has no kind of record, or nobody is listed', async () => {
    for (const options of [{ enabled: false }, { entity: '' }, { entity: null }]) {
      const client = createFakeFieldsClient({ answers: withAnswers() })
      const { get } = await mount({ client, ...options })

      assert.deepEqual(client.calls, [], JSON.stringify(options))
      assert.deepEqual(get().columns, [])
    }

    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get } = await mount({ client, recordIds: [] })
    assert.equal(client.callsTo('getValues').length, 0, 'no people, no answers to ask for')
    assert.equal(get().columns.length, 5, 'but the columns are known')
  })

  it('says why custom fields are missing and leaves the list alone when the server cannot be reached', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.failNext('resolveFields', new PlatformApiError('The server is not answering.', 503))
    const { get } = await mount({ client })

    assert.deepEqual(get().columns, [])
    assert.deepEqual(get().filters, [])
    assert.match(get().error ?? '', /not answering/)
    assert.equal(client.callsTo('getValues').length, 0)
  })

  it('says why when the answers cannot be read, and keeps the columns', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    client.failNext('getValues', new PlatformApiError('The answers could not be read.', 500))
    const { get } = await mount({ client })

    assert.equal(get().columns.length, 5)
    assert.match(get().error ?? '', /could not be read/)
    assert.equal(get().textOf(5, get().columns[1]), null)
  })

  it('does not show the answers of one kind of record on another', async () => {
    const client = createFakeFieldsClient({ answers: withAnswers() })
    const { get, show } = await mount({ client })
    const field = get().columns[1]

    await show({ entity: 'crm_leads' })
    assert.equal(get().textOf(5, field), null)
  })
})
