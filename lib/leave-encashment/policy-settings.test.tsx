import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, textOf, type Opened } from '../master-setup/kit'
import { detailFixture, levelFixture, refusal, rulesFixture } from '../master-setup/fake-client'
import { bannedIn, readableParts } from '../master-setup/vocabulary'
import type { AreaDetail, AreaSetting } from '@/types/master-setup'

/**
 * "Cash in days" in the Leave policy form: three settings of a paid leave type (a switch, the days a person must keep, the most days to cash in at a time).
 *
 * They are on screen only when the server lists the setting `encash` (it does so once the whole of cashing in is built) and only for a leave type that is paid. Switched off, the
 * three are not sent at all. A refused box shows the server's sentence next to it. The preview and Save carry what `cleanPayload` sends.
 */

const flag = (key: string, label: string): AreaSetting => ({ key, label, type: 'flag', unit: null, min: null, max: null, default: false, options: [], help: null })
const days = (key: string, label: string, dflt: unknown): AreaSetting => ({ key, label, type: 'days', unit: 'days', min: 0, max: 366, default: dflt, options: [], help: null })

const ENCASH_SETTINGS: AreaSetting[] = [flag('encash', 'Days can be cashed in'), days('encash_keep_days', 'Days a person must keep', 0), days('encash_max_days', 'Most days to cash in at a time', null)]

/** The area as a server that has all of cashing in built sends it: the three settings are listed. */
function listed(over: Partial<AreaDetail> = {}): AreaDetail {
  const base = detailFixture()

  return detailFixture({ settings: [...base.settings, ...ENCASH_SETTINGS], ...over })
}

/** The same, with the organisation's rule saved with days that can be cashed in. */
function savedWith(rules: Record<string, unknown>): AreaDetail {
  const level = levelFixture({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' })

  return listed({ levels: [{ ...level, in_force: { ...level.in_force!, payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture(rules) } } } }] })
}

const PATH = (key: string) => `leave_types.12.${key}`
const has = (e: Opened, key: string) => Array.from(e.doc().querySelectorAll('[data-field]')).some((element) => element.getAttribute('data-field') === PATH(key))
const input = (e: Opened, key: string) => e.field(PATH(key)) as HTMLInputElement
const sent = (e: Opened, index = 0) => (e.fake.callsTo('saveChange')[index].args[1] as { payload: { leave_types: Record<string, Record<string, unknown>> } }).payload.leave_types['12']
const blockOf = (e: Opened, key: string) => input(e, key).closest('div.space-y-1') as HTMLElement

async function save(e: Opened) {
  await e.quiet(100)
  await e.press('Save')
}

describe('cash in days: when it is on the screen', () => {
  afterEach(disposeAll)

  it('is not there while the server does not list the setting', async () => {
    const e = await openArea()
    assert.equal(has(e, 'encash'), false)
    assert.doesNotMatch(e.text(), /Cash in days/)
    assert.doesNotMatch(e.text(), /Days can be cashed in/)
  })

  it('is one quiet row of its own once the server lists it, off, with a sentence that says what it is for', async () => {
    const e = await openArea({ detail: listed() })
    assert.match(e.text(), /Cash in days/)
    assert.match(e.text(), /Days can be cashed in/)
    assert.match(e.text(), /People can ask to be paid for days they have not used\./)
    assert.equal((e.field(PATH('encash')) as HTMLInputElement).checked, false)
    assert.equal(has(e, 'encash_keep_days'), false, 'the two boxes wait for the switch')
    assert.equal(has(e, 'encash_max_days'), false)
    assert.match(e.text(), /More rules none set/, 'it does not count as one of the rare rules')
  })

  it('is not there for a leave type that is not paid, and comes back with its answer when the leave is paid again', async () => {
    const e = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    assert.equal((e.field(PATH('encash')) as HTMLInputElement).checked, true)

    await e.k.click(e.field(PATH('paid')))
    await e.quiet()
    assert.equal(has(e, 'encash'), false)
    assert.equal(has(e, 'encash_keep_days'), false)
    assert.doesNotMatch(e.text(), /Cash in days/)

    await e.k.click(e.field(PATH('paid')))
    await e.quiet()
    assert.equal((e.field(PATH('encash')) as HTMLInputElement).checked, true)
    assert.equal(input(e, 'encash_keep_days').value, '5', 'what was typed is still there')
    assert.equal(input(e, 'encash_max_days').value, '10')
  })

  it('shows what a saved rule says', async () => {
    const e = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    assert.equal(input(e, 'encash_keep_days').value, '5')
    assert.equal(input(e, 'encash_max_days').value, '10')

    await e.k.unmount()
    const unlimited = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 0, encash_max_days: null }) })
    assert.equal(input(unlimited, 'encash_keep_days').value, '0')
    assert.equal(input(unlimited, 'encash_max_days').value, '')
    assert.equal(input(unlimited, 'encash_max_days').getAttribute('placeholder'), 'No limit')
  })

  it('is read-only for a person who may only look', async () => {
    const looking = await openArea({ detail: { ...savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }), can_edit: false } })
    assert.equal((looking.field(PATH('encash')) as HTMLInputElement).disabled, true)
    assert.equal(input(looking, 'encash_keep_days').disabled, true)
    assert.equal(input(looking, 'encash_max_days').disabled, true)
  })
})

describe('cash in days: the two boxes', () => {
  afterEach(disposeAll)

  it('appear with the switch: days to keep starts at 0, the most at a time starts empty with its helper', async () => {
    const e = await openArea({ detail: listed() })
    await e.k.click(e.field(PATH('encash')))
    await e.quiet()

    assert.equal((e.field(PATH('encash')) as HTMLInputElement).checked, true)
    assert.equal(input(e, 'encash_keep_days').value, '0')
    assert.equal(input(e, 'encash_keep_days').getAttribute('aria-label'), 'Days a person must keep')
    assert.equal(input(e, 'encash_max_days').value, '')
    assert.equal(input(e, 'encash_max_days').getAttribute('aria-label'), 'Most days to cash in at a time')
    assert.equal(input(e, 'encash_max_days').getAttribute('placeholder'), 'No limit')
    assert.match(textOf(blockOf(e, 'encash_max_days')), /Leave empty for no limit/)
    assert.match(e.text(), /Days a person must keep/)
    assert.match(e.text(), /Most days to cash in at a time/)
  })

  it('start from the server’s own defaults when it gives them', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ settings: [...base.settings, flag('encash', 'Days can be cashed in'), days('encash_keep_days', 'Days a person must keep', 3), days('encash_max_days', 'Most days to cash in at a time', 8)] }) })
    await e.press('Sick leave · not set')
    await e.choosing('Once a year')
    await e.k.click(e.field('leave_types.13.encash'))
    await e.quiet()
    assert.equal((e.field('leave_types.13.encash_keep_days') as HTMLInputElement).value, '3')
    assert.equal((e.field('leave_types.13.encash_max_days') as HTMLInputElement).value, '8')
  })

  it('keep at least a 40 pixel target for the switch and the boxes', async () => {
    const e = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    assert.match((e.field(PATH('encash')).closest('label') as HTMLElement).className, /min-h-10/)
    assert.match(input(e, 'encash_keep_days').className, /(^|\s)h-10(\s|$)/)
    assert.match(input(e, 'encash_max_days').className, /(^|\s)h-10(\s|$)/)
  })
})

describe('cash in days: what is sent', () => {
  afterEach(disposeAll)

  it('leaves all three out while it is off', async () => {
    const e = await openArea({ detail: listed() })
    await e.typeDays(PATH('amount'), '24')
    await save(e)

    const rules = sent(e)
    assert.equal(rules.amount, 24)
    for (const key of ['encash', 'encash_keep_days', 'encash_max_days']) assert.equal(key in rules, false, `${key} is not sent`)
  })

  it('sends the switch and both numbers once it is on, with no limit as null', async () => {
    const e = await openArea({ detail: listed() })
    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    await save(e)

    const rules = sent(e)
    assert.equal(rules.encash, true)
    assert.equal(rules.encash_keep_days, 0)
    assert.equal(rules.encash_max_days, null, 'empty is no limit')
  })

  it('sends what was typed', async () => {
    const e = await openArea({ detail: listed() })
    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    await e.typeDays(PATH('encash_keep_days'), '5')
    await e.typeDays(PATH('encash_max_days'), '7.5')
    await save(e)

    const rules = sent(e)
    assert.deepEqual({ on: rules.encash, keep: rules.encash_keep_days, most: rules.encash_max_days }, { on: true, keep: 5, most: 7.5 })
  })

  it('takes the numbers back out of what is sent when it is switched off again, and when the leave is not paid', async () => {
    const e = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    await e.k.click(e.field(PATH('encash')))
    await e.typeDays(PATH('amount'), '22')
    await e.quiet()
    await save(e)
    for (const key of ['encash', 'encash_keep_days', 'encash_max_days']) assert.equal(key in sent(e), false, `${key} is not sent once it is off`)

    await e.k.unmount()
    const unpaid = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    await unpaid.k.click(unpaid.field(PATH('paid')))
    await unpaid.quiet()
    await save(unpaid)
    for (const key of ['encash', 'encash_keep_days', 'encash_max_days']) assert.equal(key in sent(unpaid), false, `${key} is not sent for leave that is not paid`)
  })

  it('asks what the rule does with the same three, so the sentence the server writes carries them', async () => {
    const e = await openArea({ detail: listed() })
    await e.k.click(e.field(PATH('encash')))
    await e.typeDays(PATH('encash_keep_days'), '2')
    await e.quiet(120)

    const body = e.fake.callsTo('previewPolicy').at(-1)!.args[1] as { payload: { leave_types: Record<string, Record<string, unknown>> } }
    assert.deepEqual({ on: body.payload.leave_types['12'].encash, keep: body.payload.leave_types['12'].encash_keep_days }, { on: true, keep: 2 })
  })
})

describe('cash in days: unsaved changes', () => {
  afterEach(disposeAll)

  it('counts the switch as a change, and counts it away when it is put back', async () => {
    const e = await openArea({ detail: listed() })
    assert.notEqual(e.dirty.at(-1), true, 'nothing yet')

    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    assert.equal(e.dirty.at(-1), true)
    assert.equal(e.save().disabled, false)

    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    assert.equal(e.dirty.at(-1), false, 'back to what was saved')
    assert.equal(e.save().disabled, true)
  })

  it('counts a number as a change while it is on, and a number typed while it was on as nothing once it is off', async () => {
    const e = await openArea({ detail: listed() })
    await e.k.click(e.field(PATH('encash')))
    await e.typeDays(PATH('encash_keep_days'), '3')
    await e.quiet()
    assert.equal(e.dirty.at(-1), true)

    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    assert.equal(e.dirty.at(-1), false, 'a number in a box that is hidden is not a change')
  })

  it('counts a change of a saved number', async () => {
    const e = await openArea({ detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) })
    await e.typeDays(PATH('encash_max_days'), '')
    await e.quiet()
    assert.equal(e.dirty.at(-1), true, 'no limit instead of 10')
  })
})

describe('cash in days: what the server refuses', () => {
  afterEach(disposeAll)

  const refuseWith = (errors: Record<string, string>) => ({
    saveChange: () => {
      throw refusal(errors)
    },
  })

  it('puts the server’s sentence next to the box it is about, marks the box, and moves focus to the first', async () => {
    const e = await openArea({
      detail: savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }),
      handlers: refuseWith({ 'leave_types.12.encash_keep_days': 'Days to keep cannot be more than the days a person gets.', 'leave_types.12.encash_max_days': 'The most at a time cannot be below 1 day.' }),
    })
    await e.typeDays(PATH('amount'), '24')
    await save(e)

    assert.match(textOf(blockOf(e, 'encash_keep_days')), /Days to keep cannot be more than the days a person gets\./)
    assert.doesNotMatch(textOf(blockOf(e, 'encash_keep_days')), /The most at a time/, 'each sentence is under its own box')
    assert.match(textOf(blockOf(e, 'encash_max_days')), /The most at a time cannot be below 1 day\./)
    assert.equal(input(e, 'encash_keep_days').getAttribute('aria-invalid'), 'true')
    assert.equal(input(e, 'encash_max_days').getAttribute('aria-invalid'), 'true')

    const described = input(e, 'encash_keep_days').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Days to keep cannot be more than/, 'a screen reader reads it with the box')
    assert.ok(e.doc().activeElement === input(e, 'encash_keep_days'), 'focus is on the first box the server named')
  })

  it('puts a sentence about the switch next to the switch', async () => {
    const e = await openArea({ detail: listed(), handlers: refuseWith({ 'leave_types.12.encash': 'Days can only be cashed in for leave that is paid.' }) })
    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    await save(e)

    assert.match(textOf(e.field(PATH('encash')).closest('.grid') as HTMLElement), /Days can only be cashed in for leave that is paid\./)
    assert.ok(e.doc().activeElement === e.field(PATH('encash')))
  })

  it('shows a sentence the server gives while the rule is written, and keeps Save from sending what it would refuse', async () => {
    const e = await openArea({
      detail: listed(),
      handlers: {
        previewPolicy: (key, body) => {
          const rules = (body.payload as { leave_types: Record<string, { encash?: boolean; encash_keep_days?: number }> }).leave_types['12']
          if (rules.encash && (rules.encash_keep_days ?? 0) > 100) throw refusal({ 'leave_types.12.encash_keep_days': 'Enter days from 0 to 100.' })
          return Promise.resolve({ payload: body.payload, sentences: [], person: { as_of: '2026-12-21', typical: true, person: null, leave_types: [] } })
        },
      },
    })
    await e.k.click(e.field(PATH('encash')))
    await e.typeDays(PATH('encash_keep_days'), '150')
    await e.quiet(150)
    assert.match(textOf(blockOf(e, 'encash_keep_days')), /Enter days from 0 to 100\./)
    assert.equal(e.save().disabled, true)

    await e.typeDays(PATH('encash_keep_days'), '15')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Enter days from 0 to 100\./)
  })
})

describe('cash in days: the words', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  it('holds none of the maker’s vocabulary and none of the database’s, off, on, refused and read-only', async () => {
    const check = (e: Opened, where: string) => {
      for (const part of readableParts(e.doc().body)) {
        assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
        assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
      }
    }

    const e = await openArea({ detail: listed(), handlers: { saveChange: () => { throw refusal({ 'leave_types.12.encash_keep_days': 'Days to keep cannot be more than the days a person gets.' }) } } })
    check(e, 'off')
    await e.k.click(e.field(PATH('encash')))
    await e.quiet()
    check(e, 'on')
    await save(e)
    check(e, 'refused')
    await disposeAll()

    check(await openArea({ detail: { ...savedWith({ encash: true, encash_keep_days: 5, encash_max_days: 10 }), can_edit: false } }), 'read-only')
  })
})
