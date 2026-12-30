import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  FORMER_BADGE,
  FORMER_CHOICES,
  FORMER_DEFAULT,
  FORMER_LABEL,
  formerIsFiltering,
  formerParam,
  isFormer,
  isFormerChoice,
  leftOn,
} from './former-employees'
import type { LaravelContext } from '../laravel-context'

/**
 * The Employee Directory and people who have left (exit closes the doors): the three choices of "Show", what each one asks the server for, and what a row says about a person who left.
 * The request is checked through the real service with a fake fetch, so the address the list is asked at is the one the server reads.
 */

const CONTEXT: LaravelContext = { token: 'test-token', subInstituteId: '6', syear: '2026', userId: '7', organizationId: '6', orgType: 'corporate', profileId: '4' }

const original = globalThis.fetch
afterEach(() => {
  globalThis.fetch = original
})

async function askedAddress(filters: Parameters<(typeof import('../../services/organization/employee-directory'))['employeeDirectoryService']['list']>[1]) {
  const { employeeDirectoryService } = await import('../../services/organization/employee-directory')
  let address = ''
  globalThis.fetch = (async (input: unknown) => {
    address = String(input)
    return new Response(JSON.stringify({ status: 1, message: 'ok', data: [], meta: { total: 0, empty_is_expected: false, empty_reason: null } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  await employeeDirectoryService.list(CONTEXT, filters)

  return new URL(address, 'http://erp.invalid').searchParams
}

describe('the three choices of "Show"', () => {
  it('are in plain words, in this order, and the first is the default', () => {
    assert.equal(FORMER_LABEL, 'Show')
    assert.deepEqual(FORMER_CHOICES.map((choice) => [choice.value, choice.label]), [
      ['hide', 'Current employees'],
      ['show', 'Include former employees'],
      ['only', 'Former employees only'],
    ])
    assert.equal(FORMER_DEFAULT, 'hide')
  })

  it('know a choice from anything else (a stale saved value is not one)', () => {
    for (const yes of ['hide', 'show', 'only']) assert.equal(isFormerChoice(yes), true, yes)
    for (const no of ['', 'all', 'SHOW', null, undefined, 1, {}]) assert.equal(isFormerChoice(no), false, String(no))
  })

  it('ask the server for nothing extra by default, and for `show` or `only` otherwise', () => {
    assert.equal(formerParam('hide'), undefined)
    assert.equal(formerParam('show'), 'show')
    assert.equal(formerParam('only'), 'only')
  })

  it('say a filter is in force for the two that are not the default', () => {
    assert.equal(formerIsFiltering('hide'), false)
    assert.equal(formerIsFiltering('show'), true)
    assert.equal(formerIsFiltering('only'), true)
  })
})

describe('the request the list is made with', () => {
  it('is the one it always was when nothing is chosen: no `former` at all', async () => {
    const asked = await askedAddress({})

    assert.equal(asked.has('former'), false)
    assert.equal(asked.get('sub_institute_id'), '6')
  })

  it('sends `former=show` to include people who left', async () => {
    assert.equal((await askedAddress({ former: 'show' })).get('former'), 'show')
  })

  it('sends `former=only` to list only them', async () => {
    assert.equal((await askedAddress({ former: 'only' })).get('former'), 'only')
  })

  it('keeps every other filter beside it', async () => {
    const asked = await askedAddress({ q: 'asha', departmentId: '3', status: '0', former: 'only' })

    assert.equal(asked.get('q'), 'asha')
    assert.equal(asked.get('department_id'), '3')
    assert.equal(asked.get('status'), '0')
    assert.equal(asked.get('former'), 'only')
  })
})

describe('what a row says about leaving', () => {
  it('is a former employee only when the server says so', () => {
    assert.equal(isFormer({ is_former: true }), true)
    for (const row of [{}, { is_former: false }, { is_former: null }, { is_former: undefined, last_working_day: '2026-12-18' }]) assert.equal(isFormer(row), false, JSON.stringify(row))
  })

  it('says the day they left the way a person reads it', () => {
    assert.equal(leftOn({ is_former: true, last_working_day: '2026-12-18' }), 'Left on 18 Dec 2026')
    assert.equal(leftOn({ is_former: true, last_working_day: '2027-01-02 00:00:00' }), 'Left on 2 Jan 2027')
  })

  it('says nothing for a person who is still here, even when the server sends a day, and nothing when it sends none', () => {
    assert.equal(leftOn({ is_former: false, last_working_day: '2026-12-18' }), null)
    assert.equal(leftOn({}), null)
    assert.equal(leftOn({ is_former: true }), null)
    assert.equal(leftOn({ is_former: true, last_working_day: null }), null)
    assert.equal(leftOn({ is_former: true, last_working_day: 'soon' }), null)
  })

  it('has a badge word in plain words', () => {
    assert.equal(FORMER_BADGE, 'Former employee')
  })
})
