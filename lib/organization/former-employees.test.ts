import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  DEFAULT_TAB,
  DIRECTORY_TABS,
  EX_EMPTY_FILTERED,
  EX_EMPTY_LINE,
  EX_EMPTY_TITLE,
  LOGIN_OFF,
  NOT_RECORDED,
  TAB_PARAM,
  UNKNOWN,
  accessCell,
  accessText,
  bannerText,
  countsAfter,
  deactivateQuestion,
  deactivatedNotice,
  directorySubtitle,
  exLines,
  exitText,
  exitWord,
  formerParam,
  isFormer,
  leftOnDay,
  leftOnText,
  restoreQuestion,
  restoredNotice,
  tabCounts,
  tabFromAddress,
  tabName,
} from './former-employees'
import type { LaravelContext } from '../laravel-context'

/**
 * The Employee Directory's two tabs, as plain functions: which tab an address names, what each tab asks the server for, the numbers on the tabs, and the words an ex-employee's row says
 * (when they left, what the exit was, what access they still have). The request is checked through the real service with a fake fetch, so the address the list is asked at is the one the
 * server reads. Every member the server may not send is absent in some of these rows, and an absent member is a dash or no number, never a default.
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

describe('the two tabs', () => {
  it('are "Employees" and "Ex-employees", in this order, and the first is the default', () => {
    assert.deepEqual(DIRECTORY_TABS.map((tab) => [tab.id, tab.label]), [['employees', 'Employees'], ['ex', 'Ex-employees']])
    assert.equal(DEFAULT_TAB, 'employees')
    assert.equal(TAB_PARAM, 'tab')
  })

  it('are told apart from the address: `ex` is the Ex-employees tab, and a stale or mistyped value falls back to Employees', () => {
    assert.equal(tabFromAddress('ex'), 'ex')
    for (const stale of ['employees', '', 'EX', 'Ex', ' ex', 'all', 'former', 'only', 'hide', null, undefined, 1, {}, ['ex']]) assert.equal(tabFromAddress(stale), 'employees', String(stale))
  })

  it('ask the server for `former=only` on the Ex-employees tab and for nothing extra on Employees', () => {
    assert.equal(formerParam('ex'), 'only')
    assert.equal(formerParam('employees'), undefined)
  })
})

describe('the request the list is made with', () => {
  it('on the Employees tab has no `former` and no `status` at all', async () => {
    const asked = await askedAddress({ former: formerParam('employees') })

    assert.equal(asked.has('former'), false)
    assert.equal(asked.has('status'), false)
    assert.equal(asked.get('sub_institute_id'), '6')
  })

  it('on the Ex-employees tab sends `former=only`, and still no `status`', async () => {
    const asked = await askedAddress({ former: formerParam('ex') })

    assert.equal(asked.get('former'), 'only')
    assert.equal(asked.has('status'), false)
  })

  it('keeps every other filter beside it', async () => {
    const asked = await askedAddress({ q: 'asha', departmentId: '3', jobroleId: '5', locationId: '2', former: formerParam('ex') })

    assert.equal(asked.get('q'), 'asha')
    assert.equal(asked.get('department_id'), '3')
    assert.equal(asked.get('jobrole_id'), '5')
    assert.equal(asked.get('location_id'), '2')
    assert.equal(asked.get('former'), 'only')
  })
})

describe('the numbers on the tabs', () => {
  it('are the two numbers `meta.counts` carries: current people on Employees, former on Ex-employees', () => {
    assert.deepEqual(tabCounts({ counts: { current: 12, former: 3 } }), { employees: 12, ex: 3 })
    assert.deepEqual(tabCounts({ counts: { current: 0, former: 0 } }), { employees: 0, ex: 0 }, 'zero is a number')
  })

  it('are absent on an older server: no `counts`, no `meta`, nothing usable, and the tabs are then drawn without numbers', () => {
    for (const meta of [undefined, null, {}, { counts: null }, { counts: undefined }, { counts: {} }, { counts: 'twelve' }, { counts: { current: 'many', former: -1 } }, { counts: { current: 1.5, former: NaN } }]) {
      assert.equal(tabCounts(meta as never), null, JSON.stringify(meta))
    }
  })

  it('keep a number the server sent when the other is missing, and read a whole number sent as text', () => {
    assert.deepEqual(tabCounts({ counts: { current: 12 } }), { employees: 12, ex: null })
    assert.deepEqual(tabCounts({ counts: { former: 3 } }), { employees: null, ex: 3 })
    assert.deepEqual(tabCounts({ counts: { current: '12', former: '3' } }), { employees: 12, ex: 3 })
  })

  it('move by one person when somebody is deactivated (one fewer employee, one more ex-employee) or restored (the other way)', () => {
    assert.deepEqual(countsAfter({ employees: 12, ex: 3 }, 'deactivated'), { employees: 11, ex: 4 })
    assert.deepEqual(countsAfter({ employees: 11, ex: 4 }, 'restored'), { employees: 12, ex: 3 })
  })

  it('never go below zero, never invent a number, and stay unknown when they were unknown', () => {
    assert.deepEqual(countsAfter({ employees: 0, ex: 0 }, 'deactivated'), { employees: 0, ex: 1 })
    assert.deepEqual(countsAfter({ employees: 0, ex: 0 }, 'restored'), { employees: 1, ex: 0 })
    assert.deepEqual(countsAfter({ employees: 12, ex: null }, 'deactivated'), { employees: 11, ex: null })
    assert.equal(countsAfter(null, 'deactivated'), null)
    assert.equal(countsAfter(null, 'restored'), null)
  })

  it('are said to a screen reader after the name, and not at all when they are not known', () => {
    assert.equal(tabName('Ex-employees', 3), 'Ex-employees 3')
    assert.equal(tabName('Employees', 0), 'Employees 0')
    assert.equal(tabName('Employees', null), 'Employees')
  })
})

describe('what a row says about leaving', () => {
  it('is an ex-employee only when the server says so', () => {
    assert.equal(isFormer({ is_former: true }), true)
    for (const row of [{}, { is_former: false }, { is_former: null }, { is_former: undefined, last_working_day: '2026-12-18' }]) assert.equal(isFormer(row), false, JSON.stringify(row))
  })

  it('says the day they left the way a person reads it, and "Not recorded" when there is none', () => {
    assert.equal(leftOnDay({ last_working_day: '2026-08-30' }), '30 Aug 2026')
    assert.equal(leftOnText({ last_working_day: '2026-08-30' }), '30 Aug 2026')
    assert.equal(leftOnText({ last_working_day: '2027-01-02 00:00:00' }), '2 Jan 2027')
    for (const row of [{}, { last_working_day: null }, { last_working_day: '' }, { last_working_day: 'soon' }]) {
      assert.equal(leftOnDay(row), null, JSON.stringify(row))
      assert.equal(leftOnText(row), 'Not recorded', JSON.stringify(row))
    }
    assert.equal(NOT_RECORDED, 'Not recorded')
  })
})

describe('the words for the exit', () => {
  it('say "Resigned" for voluntary and resignation, whatever the case or spelling', () => {
    for (const stored of ['voluntary', 'resignation', 'Voluntary', 'RESIGNATION', ' resignation ']) assert.equal(exitWord(stored), 'Resigned', stored)
  })

  it('say "Ended by the company" for involuntary and termination', () => {
    for (const stored of ['involuntary', 'termination', 'Involuntary', 'TERMINATION']) assert.equal(exitWord(stored), 'Ended by the company', stored)
  })

  it('give any other stored word in sentence case, with underscores and hyphens read as spaces', () => {
    assert.equal(exitWord('retirement'), 'Retirement')
    assert.equal(exitWord('RETIREMENT'), 'Retirement')
    assert.equal(exitWord('end_of_contract'), 'End of contract')
    assert.equal(exitWord('mutual-separation'), 'Mutual separation')
    assert.equal(exitWord('absconded'), 'Absconded')
  })

  it('give no word for no word, and the cell then says a dash', () => {
    for (const stored of [null, undefined, '', '   ', '__', '-']) assert.equal(exitWord(stored), null, String(stored))
    assert.equal(exitText({ exit_type: null }), '—')
    assert.equal(exitText({}), '—')
    assert.equal(exitText({ exit_type: 'resignation' }), 'Resigned')
    assert.equal(UNKNOWN, '—')
  })
})

describe('the words for access', () => {
  it('say "Login off" for login_off', () => {
    assert.equal(accessText({ access: 'login_off' }), 'Login off')
    assert.equal(accessText({ access: 'login_off', access_until: '2027-01-30' }), 'Login off', 'a day beside it means nothing')
    assert.equal(LOGIN_OFF, 'Login off')
  })

  it('say "Payslips only until 30 Jan 2027" for payslips_only with its last day', () => {
    assert.equal(accessText({ access: 'payslips_only', access_until: '2027-01-30' }), 'Payslips only until 30 Jan 2027')
    assert.equal(accessText({ access: 'payslips_only', access_until: '2027-01-30 00:00:00' }), 'Payslips only until 30 Jan 2027')
  })

  it('say "Payslips only" when the last day is not sent, and never invent a day', () => {
    for (const row of [{ access: 'payslips_only' }, { access: 'payslips_only', access_until: null }, { access: 'payslips_only', access_until: 'later' }]) assert.equal(accessText(row), 'Payslips only', JSON.stringify(row))
  })

  it('are not known when the server did not say, or said a word this screen has no sentence for: the cell is a dash, not "Login off"', () => {
    for (const row of [{}, { access: null }, { access: undefined }, { access: 'full' }, { access: 'LOGIN_OFF' }, { access: '' }]) {
      assert.equal(accessText(row), null, JSON.stringify(row))
      assert.equal(accessCell(row), '—', JSON.stringify(row))
    }
    assert.equal(accessCell({ access: 'login_off' }), 'Login off')
  })
})

describe('the three lines of a person\'s card in the grid', () => {
  it('are "Left on", "Exit" and "Access", one muted line each', () => {
    assert.deepEqual(exLines({ last_working_day: '2026-08-30', exit_type: 'resignation', access: 'payslips_only', access_until: '2027-01-30' }), [
      'Left on: 30 Aug 2026',
      'Exit: Resigned',
      'Access: Payslips only until 30 Jan 2027',
    ])
  })

  it('say "Not recorded" and dashes for what the server did not send, and there are still three', () => {
    assert.deepEqual(exLines({}), ['Left on: Not recorded', 'Exit: —', 'Access: —'])
    assert.deepEqual(exLines({ access: 'login_off' }), ['Left on: Not recorded', 'Exit: —', 'Access: Login off'])
  })
})

describe('the banner at the top of an ex-employee\'s record', () => {
  it('says when they left and that the login is off', () => {
    assert.equal(bannerText({ last_working_day: '2026-08-30', access: 'login_off' }), 'Ex-employee: left on 30 Aug 2026. Login off.')
  })

  it('says "Deactivated" when there is no leaving date', () => {
    assert.equal(bannerText({ last_working_day: null, access: 'login_off' }), 'Deactivated. Login off.')
    assert.equal(bannerText({ access: 'login_off' }), 'Deactivated. Login off.')
  })

  it('says what access is left when it is payslips only', () => {
    assert.equal(bannerText({ last_working_day: '2026-12-18', access: 'payslips_only', access_until: '2027-01-30' }), 'Ex-employee: left on 18 Dec 2026. Payslips only until 30 Jan 2027.')
  })

  it('leaves the access sentence out when it is not known, rather than saying the login is off', () => {
    assert.equal(bannerText({ last_working_day: '2026-08-30' }), 'Ex-employee: left on 30 Aug 2026.')
    assert.equal(bannerText({}), 'Deactivated.')
  })
})

describe('the questions and notices', () => {
  it('ask before deactivating, in plain words, with "Deactivate" and "Keep"', () => {
    assert.deepEqual(deactivateQuestion('Anil Shah'), {
      title: 'Deactivate Anil Shah?',
      body: 'Their login switches off now and they move to Ex-employees. Nothing is deleted, and you can restore their access later.',
      confirm: 'Deactivate',
      keep: 'Keep',
    })
  })

  it('ask before restoring, and say where the person goes', () => {
    assert.deepEqual(restoreQuestion('Bina Rao'), {
      title: 'Restore access for Bina Rao?',
      body: 'Their login switches back on and they return to Employees.',
      confirm: 'Restore access',
      keep: 'Cancel',
    })
  })

  it('say "this person" for a person with no name, and the notices name who and where', () => {
    assert.equal(deactivateQuestion('').title, 'Deactivate this person?')
    assert.equal(restoreQuestion(null).title, 'Restore access for this person?')
    assert.equal(deactivatedNotice('Anil Shah'), 'Anil Shah is deactivated and moved to Ex-employees.')
    assert.equal(restoredNotice('Bina Rao'), 'Bina Rao has access again and is back in Employees.')
  })

  it('use no system word', () => {
    const said = [deactivateQuestion('A B'), restoreQuestion('A B')].flatMap((question) => Object.values(question)).concat([deactivatedNotice('A B'), restoredNotice('A B'), EX_EMPTY_TITLE, EX_EMPTY_LINE, EX_EMPTY_FILTERED]).join(' ')

    assert.doesNotMatch(said, /\b(status|token|terminated_date|door|doors|flag|null|api|server)\b/i)
  })
})

describe('the words of the list', () => {
  it('says how many people, singular for one, and "matching" while a search or filter narrows it', () => {
    assert.equal(directorySubtitle('employees', 12, false), '12 employees')
    assert.equal(directorySubtitle('employees', 1, false), '1 employee')
    assert.equal(directorySubtitle('employees', 0, false), '0 employees')
    assert.equal(directorySubtitle('employees', 3, true), '3 matching employees')
    assert.equal(directorySubtitle('ex', 4, false), '4 ex-employees')
    assert.equal(directorySubtitle('ex', 1, false), '1 ex-employee')
    assert.equal(directorySubtitle('ex', 1, true), '1 matching ex-employee')
  })

  it('has an empty state for Ex-employees that says when somebody appears here', () => {
    assert.equal(EX_EMPTY_TITLE, 'No ex-employees yet')
    assert.equal(EX_EMPTY_LINE, 'Somebody appears here when they are deactivated or their exit closes their access.')
    assert.equal(EX_EMPTY_FILTERED, 'No ex-employees match these filters.')
  })
})
