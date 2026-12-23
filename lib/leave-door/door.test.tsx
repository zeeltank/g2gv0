import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { leaveDoorKit, SERVER_SENTENCE, textOf, typeInto, settle, type DoorKit } from './kit'
import { bannedIn } from '../master-setup/vocabulary'

/**
 * Leave Configuration gets a sixth tab, "Leave policy" (the Master setup screen of the same area, inside the module the person is already working in), and the old Leave Types
 * and Entitlements tabs stop editing what the policy decides while it is on. The page, the two tabs and the sixth tab run here in a fake browser against a fake server shaped like
 * the leave API (with `engine` beside `year`) and the Master setup API.
 */

let door: DoorKit | null = null

afterEach(async () => {
  await disposeAll()
  door?.restore()
  door = null
})

const PAGE = '../../components/domain/hrms/hrit/leave-management/leave-configuration/page'
const TYPES = '../../components/domain/hrms/hrit/leave-management/leave-configuration/components/LeaveTypesTab'
const ENTITLEMENTS = '../../components/domain/hrms/hrit/leave-management/leave-configuration/components/EntitlementsTab'

async function openPage(options: Parameters<typeof leaveDoorKit>[0] = {}) {
  door = await leaveDoorKit(options)
  const { default: Page } = await import(PAGE)
  await door.mount(door.k.h(Page, {}), 14)
  return door
}

async function openTypes(options: Parameters<typeof leaveDoorKit>[0] = {}, props: Record<string, unknown> = {}) {
  door = await leaveDoorKit(options)
  const { default: LeaveTypesTab } = await import(TYPES)
  await door.mount(door.k.h(LeaveTypesTab, { isLoading: false, ...props }), 12)
  return door
}

async function openEntitlements(options: Parameters<typeof leaveDoorKit>[0] = {}, props: Record<string, unknown> = {}) {
  door = await leaveDoorKit(options)
  const { default: EntitlementsTab } = await import(ENTITLEMENTS)
  await door.mount(door.k.h(EntitlementsTab, props), 12)
  return door
}

const ON = { on: true, from: '2027-04-01' }
const FIVE = ['Leave Types', 'Entitlements', 'Approval Workflow', 'Holiday Calendar', 'Roles & Access']

const byText = (d: DoorKit, text: string, selector = 'button') => d.k.all(selector).find((element) => textOf(element) === text) ?? null
const must = <T,>(value: T | null | undefined, what: string): T => {
  assert.ok(value, `could not find ${what}`)
  return value as T
}
const input = (d: DoorKit, id: string) => must(d.k.one(`#${id}`), `#${id}`) as HTMLInputElement
const grid = (d: DoorKit) => d.k.all('input[type="number"]') as HTMLInputElement[]

async function openAddDialog(d: DoorKit) {
  await d.k.click(must(byText(d, 'Add Leave Type'), 'the Add Leave Type button'))
  await settle(d.k, 6, 15)
}

describe('the sixth tab: only for a person the list names the area for', () => {
  it('adds "Leave policy" as the sixth tab when the Master setup list names the area', async () => {
    const d = await openPage()
    assert.deepEqual(d.tabNames(), [...FIVE, 'Leave policy'])
    assert.deepEqual(d.selected(), ['Leave Types'], 'the first tab is still the one that opens')
    assert.ok(d.to('/master-setup/areas').some((call) => call.query.get('module') === 'hrms'), 'the list is asked for the HR module')
  })

  it('shows the five tabs exactly as today when the list does not name it', async () => {
    const d = await openPage({ world: { areaListed: false } })
    assert.deepEqual(d.tabNames(), FIVE)
  })

  it('shows the five tabs exactly as today when the list cannot be read', async () => {
    const d = await openPage({ world: { areasFail: true } })
    assert.deepEqual(d.tabNames(), FIVE)
    assert.deepEqual(d.selected(), ['Leave Types'])
  })

  it('opens the first tab from the central page’s row "Leave types and holidays" (no tab in the address)', async () => {
    const d = await openPage()
    assert.deepEqual(d.selected(), ['Leave Types'])
    assert.ok(d.k.bodyText().includes('Add Leave Type'), 'the Leave Types tab is the one drawn')
  })

  it('opens the sixth tab from ?tab=leave-policy once the list says the person may', async () => {
    const d = await openPage({ search: 'tab=leave-policy' })
    assert.deepEqual(d.selected(), ['Leave policy'])
    assert.equal(d.k.one('[data-embedded-area="leave.policy"]')?.getAttribute('aria-label'), 'Leave policy')
    await settle(d.k, 60, 15) // the screen asks the server what the rules do 400 ms after they appear
    assert.match(d.k.bodyText(), /Everyone gets 21 days on 1 April each year\./, 'the real screen is on show, with the server’s sentence')
  })

  it('opens the first tab from ?tab=leave-policy for a person the list does not name it for', async () => {
    const d = await openPage({ search: 'tab=leave-policy', world: { areaListed: false } })
    assert.deepEqual(d.selected(), ['Leave Types'])
    assert.deepEqual(d.tabNames(), FIVE)
  })

  it('shows the same screen as the central page with no list and no way back, and no page header of its own', async () => {
    const d = await openPage({ search: 'tab=leave-policy' })
    assert.equal(textOf(d.k.one('[data-embedded-area] h2')), 'Leave policy', 'the screen’s own header is the only one')
    assert.equal(byText(d, 'All settings'), null, 'no way back to a list that is not here')
    assert.equal(d.k.all('[data-embedded-area] h1').length, 0)
  })

  it('opens the sixth tab when its tab is pressed', async () => {
    const d = await openPage()
    await d.k.click(must(d.tab('Leave policy'), 'the Leave policy tab'))
    await settle(d.k, 10, 15)
    assert.deepEqual(d.selected(), ['Leave policy'])
    assert.ok(d.to('/areas/leave.policy').length >= 1, 'the area is read')
  })
})

describe('the sixth tab reports unsaved changes through the host', () => {
  async function editedPolicyTab() {
    const d = await openPage({ search: 'tab=leave-policy' })
    const days = must(d.k.one('[data-field="leave_types.12.amount"]'), 'the days box')
    await typeInto(d.k, days, '24')
    await settle(d.k, 6, 15)
    return d
  }

  it('asks before leaving the tab with changes that are not saved, and stays on it', async () => {
    const d = await editedPolicyTab()
    await d.k.click(must(d.tab('Leave Types'), 'the Leave Types tab'))
    await settle(d.k, 6, 15)

    assert.match(d.k.bodyText(), /Leave without saving\?/)
    assert.deepEqual(d.selected(), ['Leave policy'], 'still on the tab with the changes')
  })

  it('leaves the tab once the person chooses to discard', async () => {
    const d = await editedPolicyTab()
    await d.k.click(must(d.tab('Leave Types'), 'the Leave Types tab'))
    await settle(d.k, 6, 15)
    await d.k.click(must(byText(d, 'Discard changes'), 'Discard changes'))
    await settle(d.k, 8, 15)

    assert.deepEqual(d.selected(), ['Leave Types'])
  })

  it('does not ask when nothing was changed', async () => {
    const d = await openPage({ search: 'tab=leave-policy' })
    await d.k.click(must(d.tab('Entitlements'), 'the Entitlements tab'))
    await settle(d.k, 8, 15)

    assert.doesNotMatch(d.k.bodyText(), /Leave without saving\?/)
    assert.deepEqual(d.selected(), ['Entitlements'])
  })
})

describe('Leave Types while the leave policy is off: as it always was', () => {
  it('draws the same editable controls and no line about the policy', async () => {
    const d = await openTypes()
    await openAddDialog(d)

    assert.equal(d.notes().length, 0, 'nothing about the leave policy')
    assert.equal(d.k.all('[role="status"]').length, 0, 'and no banner over the table')
    assert.equal(input(d, 'leaveTypeName').disabled, false)
    assert.equal(input(d, 'annualQuota').disabled, false)
    assert.equal(input(d, 'annualQuota').getAttribute('aria-describedby'), null)
    assert.equal(input(d, 'carryForward').disabled, false)
    assert.equal(input(d, 'carryForward').getAttribute('role'), 'switch')
    assert.match(d.k.bodyText(), /Saved as this leave year.s allocation\. Leave blank to keep the existing allocation\./)
    assert.match(d.k.bodyText(), /Apply Quota To/, 'the department the quota is for')
    assert.match(d.k.bodyText(), /Status/)
  })

  it('draws the same when the answer carries no engine (an older server)', async () => {
    const d = await openTypes({ world: { engine: undefined } })
    await openAddDialog(d)
    assert.equal(input(d, 'annualQuota').disabled, false)
    assert.equal(input(d, 'carryForward').disabled, false)
    assert.equal(d.notes().length, 0)
  })

  it('draws the same when the engine cannot be read (a failed read means "not on")', async () => {
    // The leave types list and the engine are one request, so a failed read leaves the list unable to draw: use the allocations tab for the proof that a read that fails changes nothing.
    const d = await openEntitlements({ world: { leaveReadFails: true } })
    assert.equal(grid(d).length, 4)
    assert.ok(grid(d).every((cell) => !cell.disabled))
    assert.ok(byText(d, 'Save'), 'Save is there')
    assert.equal(d.notes().length, 0)
  })

  it('sends the quota and the flag as typed', async () => {
    const d = await openTypes()
    await openAddDialog(d)
    await typeInto(d.k, input(d, 'leaveTypeName'), 'Study Leave')
    await typeInto(d.k, input(d, 'annualQuota'), '9')
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 6, 15)

    const saves = d.to('/leave/leave-types', 'POST')
    assert.equal(saves.length, 1)
    assert.equal((saves[0].body as Record<string, unknown>).annual_quota, 9)
  })
})

describe('Leave Types while the leave policy is on', () => {
  it('makes the quota and the carry-forward flag read-only, each with one quiet line, and leaves the rest working', async () => {
    const d = await openTypes({ world: { engine: ON } })
    await openAddDialog(d)

    assert.equal(input(d, 'annualQuota').disabled, true)
    assert.equal(input(d, 'carryForward').disabled, true)
    assert.equal(input(d, 'leaveTypeName').disabled, false, 'the name still works')
    assert.equal(byText(d, 'Save')?.hasAttribute('disabled'), false, 'saving still works')
    assert.deepEqual(d.notes().map(textOf), ['Set in Leave policy', 'Set in Leave policy'])
    assert.equal(input(d, 'annualQuota').getAttribute('aria-describedby'), 'annualQuotaManaged')
    assert.equal(input(d, 'carryForward').getAttribute('aria-describedby'), 'carryForwardManaged')
    assert.doesNotMatch(d.k.bodyText(), /Apply Quota To/, 'there is no quota to choose a department for')
    assert.match(d.k.bodyText(), /Status/, 'the active flag is still there')
  })

  it('says over the table, in one banner with a button, where the days are set (the table keeps the older yearly numbers)', async () => {
    const opened: string[] = []
    const d = await openTypes({ world: { engine: ON } }, { onOpenLeavePolicy: () => opened.push('leave-policy') })

    const banner = must(d.k.one('[role="status"]'), 'the banner')
    assert.match(textOf(banner), /^Leave days are set in Leave policy while it is on\./)
    assert.equal(d.k.all('[role="status"]').length, 1, 'one banner')
    const open = must(byText(d, 'Open Leave policy'), 'Open Leave policy')
    assert.ok(open.className.includes('h-10'), 'a 40 px target on a phone')
    await d.k.click(open)
    assert.deepEqual(opened, ['leave-policy'])
  })

  it('draws the banner as a sentence only when the person cannot open the Leave policy tab', async () => {
    const d = await openTypes({ world: { engine: ON } })
    assert.equal(d.k.all('[role="status"]').length, 1)
    assert.equal(byText(d, 'Open Leave policy'), null)
  })

  it('shows plain text, not a link, when the person cannot open the Leave policy tab', async () => {
    const d = await openTypes({ world: { engine: ON } })
    await openAddDialog(d)
    assert.equal(d.notes().length, 2)
    assert.equal(d.k.all('[data-managed-note] button').length, 0)
  })

  it('makes each line a link of at least 40 px that opens the Leave policy tab, and closes the dialog first', async () => {
    const opened: string[] = []
    const d = await openTypes({ world: { engine: ON } }, { onOpenLeavePolicy: () => opened.push('leave-policy') })
    await openAddDialog(d)
    const links = d.k.all('[data-managed-note] button')
    assert.equal(links.length, 2)
    assert.ok(links.every((link) => link.className.includes('min-h-10')), '40 px targets on a phone')
    assert.ok(links.every((link) => link.getAttribute('type') === 'button'))

    await d.k.click(links[0])
    await settle(d.k, 6, 15)
    assert.deepEqual(opened, ['leave-policy'])
    assert.equal(d.k.one('#annualQuota'), null, 'the dialog is closed')
  })

  it('sends no quota and the flag as it was stored, so the server has nothing to refuse', async () => {
    const d = await openTypes({ world: { engine: ON } })
    const trigger = must(d.k.all('button').find((element) => element.getAttribute('aria-label') === 'Actions for Casual Leave'), 'the row actions of Casual Leave')
    trigger.focus()
    await d.k.press('Enter', trigger)
    await settle(d.k, 4, 15)
    await d.k.click(must(d.k.all('[role="menuitem"]').find((element) => textOf(element) === 'Edit Leave Type'), 'Edit Leave Type'))
    await settle(d.k, 6, 15)

    assert.equal(input(d, 'annualQuota').value, '12', 'what is held now is shown')
    assert.equal(input(d, 'annualQuota').disabled, true)
    assert.equal(input(d, 'carryForward').checked, true)
    await typeInto(d.k, input(d, 'leaveTypeName'), 'Casual Leave (renamed)')
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 6, 15)

    const saves = d.to('/leave/leave-types/1', 'PUT')
    assert.equal(saves.length, 1)
    const body = saves[0].body as Record<string, unknown>
    assert.equal(body.leave_type, 'Casual Leave (renamed)')
    assert.ok(!('annual_quota' in body), 'no quota is sent')
    assert.equal(body.carry_forward, 1, 'the flag goes back as stored')
  })

  it('says the server’s own sentence in the dialog when it refuses a save (someone turned the policy on while the tab was open), then stops offering the two controls', async () => {
    const d = await openTypes()
    await openAddDialog(d)
    assert.equal(input(d, 'annualQuota').disabled, false, 'the policy was off when the tab opened')

    // Someone turns the policy on: the next save is refused with 409 and the answer to the next read says so.
    d.world.refuseSaves = true
    d.world.engine = ON
    await typeInto(d.k, input(d, 'leaveTypeName'), 'Study Leave')
    await typeInto(d.k, input(d, 'annualQuota'), '9')
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 10, 15)

    const alert = d.k.all('[role="dialog"] [role="alert"]').map(textOf)
    assert.ok(alert.includes(SERVER_SENTENCE), `the dialog says the server’s sentence (saw ${JSON.stringify(alert)})`)
    assert.doesNotMatch(d.k.bodyText(), /\b409\b|API Error/)
    assert.equal(input(d, 'annualQuota').disabled, true, 'the quota is read-only now')
    assert.equal(input(d, 'carryForward').disabled, true)
    assert.equal(d.notes().length, 2)
  })

  it('says our sentence, not a status, when the refusal has none of its own', async () => {
    const d = await openTypes()
    await openAddDialog(d)
    d.world.refuseSaves = true
    d.world.refuseWithoutSentence = true
    await typeInto(d.k, input(d, 'leaveTypeName'), 'Study Leave')
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 8, 15)

    assert.ok(d.k.all('[role="dialog"] [role="alert"]').map(textOf).includes('Leave days are set in Leave policy while it is on.'))
    assert.doesNotMatch(d.k.bodyText(), /\b409\b|API Error/)
  })
})

describe('Entitlements while the leave policy is off: as it always was', () => {
  it('draws an editable grid with Save, and no banner', async () => {
    const d = await openEntitlements()
    assert.equal(grid(d).length, 4)
    assert.ok(grid(d).every((cell) => !cell.disabled))
    assert.deepEqual(grid(d).map((cell) => cell.value), ['12', '7', '10', ''])
    assert.ok(byText(d, 'Save'), 'Save is drawn')
    assert.equal(d.notes().length, 0)
    assert.doesNotMatch(d.k.bodyText(), /Leave days are set in Leave policy/)
    assert.doesNotMatch(d.k.bodyText(), /Open Leave policy/)
  })

  it('saves what changed', async () => {
    const d = await openEntitlements()
    await typeInto(d.k, grid(d)[0], '15')
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 8, 15)

    const saves = d.to('/leave/allocations', 'PUT')
    assert.equal(saves.length, 1)
    assert.deepEqual((saves[0].body as { allocations: unknown }).allocations, [{ department_id: 5, leave_type_id: 1, value: 15 }])
  })

  it('reports unsaved changes to the host, so a tab switch asks first', async () => {
    const reports: boolean[] = []
    const d = await openEntitlements({}, { onDirtyChange: (dirty: boolean) => reports.push(dirty) })
    await typeInto(d.k, grid(d)[0], '15')
    assert.equal(reports.at(-1), true)
    assert.match(d.k.bodyText(), /Unsaved changes/)
  })
})

describe('Entitlements while the leave policy is on', () => {
  it('makes the grid read-only, hides Save, and says where the days are set in one line with a button', async () => {
    const opened: string[] = []
    const d = await openEntitlements({ world: { engine: ON } }, { onOpenLeavePolicy: () => opened.push('leave-policy') })

    assert.ok(grid(d).length === 4 && grid(d).every((cell) => cell.disabled), 'every box is disabled')
    assert.deepEqual(grid(d).map((cell) => cell.value), ['12', '7', '10', ''], 'what is held now stays on show')
    assert.equal(byText(d, 'Save'), null, 'Save is hidden')
    const banner = must(d.k.one('[role="status"]'), 'the banner')
    assert.match(textOf(banner), /^Leave days are set in Leave policy while it is on\./)
    assert.equal(d.k.all('[role="status"]').length, 1, 'one banner')
    assert.doesNotMatch(d.k.bodyText(), /No entitlements are set/, 'a warning that the policy makes untrue is not drawn')

    const open = must(byText(d, 'Open Leave policy'), 'Open Leave policy')
    assert.ok(open.className.includes('h-10'), 'a 40 px target on a phone')
    await d.k.click(open)
    assert.deepEqual(opened, ['leave-policy'])
  })

  it('offers no button when the person cannot open the Leave policy tab, only the sentence', async () => {
    const d = await openEntitlements({ world: { engine: ON } })
    assert.match(d.k.bodyText(), /Leave days are set in Leave policy while it is on\./)
    assert.equal(byText(d, 'Open Leave policy'), null)
  })

  it('says the server’s sentence in the tab’s own error line when it refuses a save, then turns the grid read-only', async () => {
    const reports: boolean[] = []
    const d = await openEntitlements({}, { onDirtyChange: (dirty: boolean) => reports.push(dirty) })
    await typeInto(d.k, grid(d)[0], '15')
    assert.equal(reports.at(-1), true)

    d.world.refuseSaves = true
    d.world.engine = ON
    await d.k.click(must(byText(d, 'Save'), 'Save'))
    await settle(d.k, 10, 15)

    const alerts = d.k.all('[role="alert"]').map(textOf)
    assert.ok(alerts.includes(SERVER_SENTENCE), `the error line says the server’s sentence (saw ${JSON.stringify(alerts)})`)
    assert.doesNotMatch(d.k.bodyText(), /\b409\b|API Error/)
    assert.ok(grid(d).every((cell) => cell.disabled), 'the grid is read-only now')
    assert.equal(byText(d, 'Save'), null)
    assert.equal(reports.at(-1), false, 'nothing is left to lose by leaving')
    assert.deepEqual(grid(d).map((cell) => cell.value), ['12', '7', '10', ''], 'the edit that could not be saved is not shown as if it had been')
  })
})

describe('the words of the door', () => {
  it('uses none of the maker’s vocabulary in the banner of Entitlements', async () => {
    const d = await openEntitlements({ world: { engine: ON } }, { onOpenLeavePolicy: () => undefined })
    const banner = textOf(must(d.k.one('[role="status"]'), 'the banner'))
    assert.ok(banner.length > 10)
    assert.deepEqual(bannedIn(banner), [])
    assert.deepEqual(bannedIn(textOf(must(byText(d, 'Open Leave policy'), 'the button'))), [])
  })

  it('uses none of the maker’s vocabulary in the lines of Leave Types', async () => {
    const d = await openTypes({ world: { engine: ON } }, { onOpenLeavePolicy: () => undefined })
    await openAddDialog(d)
    assert.equal(d.notes().length, 2)
    for (const note of d.notes()) assert.deepEqual(bannedIn(textOf(note)), [], textOf(note))
  })

  it('names the sixth tab in plain words', async () => {
    const d = await openPage()
    for (const name of d.tabNames()) assert.deepEqual(bannedIn(name), [], name)
  })
})
