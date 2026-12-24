import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Master Setup B9, the SLA policies screen (Field settings > SLA policies): a priority that has a policy can also have a time to FINISH a ticket, its own row with its own Save. The REAL screen
 * and the REAL service, only the network replaced by a stand-in server that keeps what is saved the way the real one does: a request that does not name `resolutionHours` leaves the saved finish
 * hours alone, one that names it null clears it, and one that names a number saves it.
 */

interface Row { id: string; priority: string; responseHours: number; resolutionHours?: number | null; escalateToUserId: string | null; escalateToName: string | null; autoReassignOnBreach: boolean }
const row = (id: string, priority: string, responseHours: number, resolutionHours?: number | null): Row => ({
  id, priority, responseHours, ...(resolutionHours === undefined ? {} : { resolutionHours }), escalateToUserId: null, escalateToName: null, autoReassignOnBreach: false,
})

const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low']
/** Urgent has no policy; High has finish hours; Medium has a policy and no finish hours; Low is a row of a back end that is not updated yet (no `resolutionHours` key at all). */
const POLICIES = () => [row('1', 'High', 4, 24), row('2', 'Medium', 8, null), row('3', 'Low', 1)]

const REFUSED = 'Finish hours cannot be saved on this system yet. Ask your administrator to finish the update.'
const INTRO = 'How many hours staff have to post the first response on a ticket, by priority. A priority with no policy set shows no SLA at all - never a guessed number.'
const EXPLAIN = 'Finish time is counted the same way as the first reply time (working hours only, if the organisation chose that in Master Setup). It only shows a badge and a finish time on the ticket: nobody is told.'

async function open(opts: { policies?: Row[]; refuse?: { status: number; message: string } } = {}) {
  const policies = opts.policies ?? POLICIES()
  const screen = await screenKit({
    pathname: '/platform-services/fields-configuration',
    respond: (call: Call) => {
      if (!call.path.endsWith('/crm/sla-policies')) return undefined
      if (call.method === 'GET') return { status: 1, message: 'SLA policies.', data: { policies, priorities: PRIORITIES } }
      if (call.method === 'POST') {
        if (opts.refuse) return { __status: opts.refuse.status, status: 0, message: opts.refuse.message }
        const body = call.body as { priority: string; responseHours: number; resolutionHours?: number | null }
        const existing = policies.find((p) => p.priority === body.priority)
        const names = 'resolutionHours' in body
        if (existing) {
          existing.responseHours = body.responseHours
          if (names) existing.resolutionHours = body.resolutionHours
        } else {
          policies.push(row(String(policies.length + 10), body.priority, body.responseHours, names ? body.resolutionHours : null))
        }
        return { status: 1, message: 'SLA policy saved.', data: existing ?? policies[policies.length - 1] }
      }
      return undefined
    },
  })
  const { CrmSlaPolicyAdmin } = await import('../../components/domain/crm/crm-sla-policy-admin')
  await screen.mount(screen.k.h(CrmSlaPolicyAdmin), 60)
  return { ...screen, policies }
}

type Screen = Awaited<ReturnType<typeof open>>

const rowOf = (s: Screen, priority: string) => {
  const found = s.k.all('li').find((li) => li.querySelector('span')?.textContent === priority)
  assert.ok(found, `the row of ${priority} is on the screen`)
  return found
}
/** The first line of a row: the priority, what it says in words, and the Remove or Set controls. */
const lineOf = (s: Screen, priority: string) => rowOf(s, priority).firstElementChild!.textContent
const finishInput = (s: Screen, priority: string) => s.k.one(`input[aria-label="Finish hours for ${priority}"]`) as HTMLInputElement | null
const saveFinish = (s: Screen, priority: string) => rowOf(s, priority).querySelector(`button[aria-label="Save finish hours for ${priority}"]`) as HTMLButtonElement | null
const writes = (s: Screen) => s.calls.filter((c) => c.method !== 'GET')
const gets = (s: Screen) => s.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/crm/sla-policies'))
const bodyOf = (call: Call) => call.body as Record<string, unknown>
const type = (s: Screen, input: HTMLInputElement, value: string) => s.k.act(async () => {
  Object.getOwnPropertyDescriptor(s.k.w.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new s.k.w.Event('input', { bubbles: true }))
})
/** Waits (up to about 3 seconds, in short steps: a busy machine can be slow) until `ready` is true. A test never depends on one fixed pause. */
async function until(s: Screen, ready: () => boolean) {
  for (let i = 0; i < 120 && !ready(); i++) await s.k.tick(25)
}
/** The list was asked for again `n` times in all and is drawn (not "Loading"). */
const reloaded = (s: Screen, n: number) => () => gets(s).length >= n && s.k.all('li').length === PRIORITIES.length && !s.k.bodyText().includes('Loading SLA policies')

describe('the SLA policies screen: the finish hours of each priority', () => {
  afterEach(async () => { await disposeAll() })

  it('says the finish hours in the line of a priority that has them, beside the reply hours, and nothing new in the line of one that has none', async () => {
    const s = await open()
    assert.equal(lineOf(s, 'High'), 'High4 hours to first response · 24 hours to finishRemove')
    assert.equal(lineOf(s, 'Medium'), 'Medium8 hours to first responseRemove', 'no finish hours: the line is what it was')
    assert.equal(lineOf(s, 'Low'), 'Low1 hour to first responseRemove', 'a back end that sends no finish key: the line is what it was')
    assert.equal(lineOf(s, 'Urgent'), 'UrgentNot configured - no SLASet', 'no policy: the line is what it was')
    s.restore()
  })

  it('has a Finish row for every priority that has a policy and a finish key, with the saved hours in its box, and words beside the box', async () => {
    const s = await open()
    assert.equal(finishInput(s, 'High')!.value, '24')
    assert.equal(finishInput(s, 'Medium')!.value, '', 'empty = no finish time')
    assert.ok(finishInput(s, 'Low') === null, 'a row with no finish key at all (a back end that is not updated yet) has no Finish row: a Save there would look done and keep nothing')
    const box = finishInput(s, 'High')!
    assert.equal(box.getAttribute('type'), 'number')
    assert.equal(box.getAttribute('min'), '0.25')
    assert.equal(box.getAttribute('step'), '0.25')
    assert.equal(box.getAttribute('placeholder'), 'hours')
    const rowBox = box.parentElement!
    assert.equal(rowBox.textContent, 'Finish withinhours', 'visible words before and after the box, and no Save while nothing has changed')
    const label = rowBox.querySelector('label')!
    assert.ok(box.id !== '' && label.getAttribute('for') === box.id, 'the visible words are the label of the box')
    s.restore()
  })

  it('has no Finish row for a priority that has no policy: its row is the Set box and nothing else', async () => {
    const s = await open()
    assert.ok(finishInput(s, 'Urgent') === null, 'no finish box for Urgent')
    assert.equal(rowOf(s, 'Urgent').querySelectorAll('input').length, 1, 'one box: the Set box')
    assert.ok(!rowOf(s, 'Urgent').textContent!.includes('Finish within'))
    assert.deepEqual(s.k.all('input[aria-label^="Finish hours for"]').map((i) => i.getAttribute('aria-label')), ['Finish hours for High', 'Finish hours for Medium'])
    s.restore()
  })

  it('says in a sentence under the intro how the finish time is counted and that nobody is told', async () => {
    const s = await open()
    const lines = s.k.all('p').map((p) => p.textContent)
    assert.equal(lines[0], INTRO, 'the intro is as it was')
    assert.equal(lines[1], EXPLAIN, 'and the sentence follows it')
    s.restore()
  })

  it('on a back end that is not updated yet (no policy has the finish key) there is no Finish row and no sentence: the screen is exactly what it was', async () => {
    const s = await open({ policies: [row('1', 'High', 4), row('2', 'Medium', 8)] })
    assert.equal(s.k.all('input[aria-label^="Finish hours for"]').length, 0, 'no Finish box anywhere')
    assert.ok(!s.k.bodyText().includes('Finish within'))
    assert.ok(!s.k.bodyText().includes('Finish time is counted'), 'and no sentence about it')
    assert.deepEqual(s.k.all('p').map((p) => p.textContent), [INTRO], 'only the intro')
    assert.equal(lineOf(s, 'High'), 'High4 hours to first responseRemove')
    assert.equal(lineOf(s, 'Urgent'), 'UrgentNot configured - no SLASet')
    s.restore()
  })

  it('keeps Set, Remove and the escalation row of every policy where they were', async () => {
    const s = await open()
    for (const priority of ['High', 'Medium', 'Low']) {
      assert.ok(rowOf(s, priority).textContent!.includes('Remove'), `${priority} has Remove`)
      assert.ok(s.k.all('[role="combobox"],button').some((el) => el.getAttribute('aria-label') === `Escalation contact for ${priority}`), `${priority} has its escalation contact box`)
      assert.ok(rowOf(s, priority).textContent!.includes('Escalate to'))
    }
    assert.ok(rowOf(s, 'Urgent').textContent!.includes('Set'))
    s.restore()
  })

  it('offers Save only once the number differs from the saved one (compared as numbers), in its own row, and each row keeps its own box', async () => {
    const s = await open()
    assert.ok(saveFinish(s, 'High') === null, 'nothing changed: no Save')
    await type(s, finishInput(s, 'High')!, '8')
    assert.ok(saveFinish(s, 'High') !== null, 'changed: Save appears')
    assert.equal(saveFinish(s, 'High')!.textContent, 'Save')
    assert.equal(finishInput(s, 'Medium')!.value, '', 'another priority\'s box is not touched')
    assert.ok(saveFinish(s, 'Medium') === null)
    await type(s, finishInput(s, 'High')!, '24.0')
    assert.ok(saveFinish(s, 'High') === null, '24.0 is the saved 24: not a change')
    await type(s, finishInput(s, 'High')!, '')
    assert.ok(saveFinish(s, 'High') !== null, 'emptied: Save appears')
    await type(s, finishInput(s, 'High')!, '24')
    assert.ok(saveFinish(s, 'High') === null, 'back to the saved number: Save goes away')
    assert.equal(writes(s).length, 0, 'typing sends nothing')
    s.restore()
  })

  it('Save sends the priority, the reply hours already saved and the new finish hours, then the line shows them', async () => {
    const s = await open()
    await type(s, finishInput(s, 'High')!, '8')
    await s.k.click(saveFinish(s, 'High')!)
    await until(s, reloaded(s, 2))
    assert.equal(writes(s).length, 1, 'one request, and nothing else was written (no escalation, no removal)')
    const call = writes(s)[0]
    assert.equal(call.method, 'POST')
    assert.ok(call.path.endsWith('/crm/sla-policies'))
    assert.deepEqual({ priority: bodyOf(call).priority, responseHours: bodyOf(call).responseHours, resolutionHours: bodyOf(call).resolutionHours }, { priority: 'High', responseHours: 4, resolutionHours: 8 })
    assert.equal(lineOf(s, 'High'), 'High4 hours to first response · 8 hours to finishRemove')
    assert.equal(finishInput(s, 'High')!.value, '8')
    assert.ok(saveFinish(s, 'High') === null, 'saved: no Save')
    s.restore()
  })

  it('sets the finish hours of a priority that had none, keeping its reply hours, and says "1 hour" in the singular', async () => {
    const s = await open()
    await type(s, finishInput(s, 'Medium')!, '1')
    await s.k.click(saveFinish(s, 'Medium')!)
    await until(s, reloaded(s, 2))
    const call = writes(s)[0]
    assert.deepEqual({ priority: bodyOf(call).priority, responseHours: bodyOf(call).responseHours, resolutionHours: bodyOf(call).resolutionHours }, { priority: 'Medium', responseHours: 8, resolutionHours: 1 })
    assert.equal(lineOf(s, 'Medium'), 'Medium8 hours to first response · 1 hour to finishRemove')
    s.restore()
  })

  it('an emptied box and Save send resolutionHours null (the key present, not left out), and the line loses its finish hours', async () => {
    const s = await open()
    await type(s, finishInput(s, 'High')!, '')
    await s.k.click(saveFinish(s, 'High')!)
    await until(s, reloaded(s, 2))
    const body = bodyOf(writes(s)[0])
    assert.ok('resolutionHours' in body, 'the key is sent')
    assert.strictEqual(body.resolutionHours, null, 'null, not 0 and not an empty word')
    assert.equal(body.responseHours, 4)
    assert.equal(lineOf(s, 'High'), 'High4 hours to first responseRemove')
    assert.equal(finishInput(s, 'High')!.value, '')
    s.restore()
  })

  it('the first "Set" of a priority with no policy sends NO finish key at all, exactly as before, and then that priority gets its Finish row', async () => {
    const s = await open()
    const setBox = rowOf(s, 'Urgent').querySelector('input')!
    await type(s, setBox, '6')
    await s.k.click(s.k.withText('Set')!)
    await until(s, reloaded(s, 2))
    assert.equal(writes(s).length, 1)
    const body = bodyOf(writes(s)[0])
    assert.ok(!('resolutionHours' in body), 'no resolutionHours key')
    assert.deepEqual(Object.keys(body).sort(), ['priority', 'responseHours', 'sub_institute_id', 'token'])
    assert.deepEqual({ priority: body.priority, responseHours: body.responseHours }, { priority: 'Urgent', responseHours: 6 })
    assert.equal(lineOf(s, 'Urgent'), 'Urgent6 hours to first responseRemove')
    assert.equal(finishInput(s, 'Urgent')!.value, '', 'the new policy has a Finish row, empty')
    s.restore()
  })

  it('shows the words the server answers beside the Finish row, as they are, keeps what was typed, and leaves every other row quiet', async () => {
    const s = await open({ refuse: { status: 422, message: REFUSED } })
    await type(s, finishInput(s, 'High')!, '8')
    await s.k.click(saveFinish(s, 'High')!)
    await until(s, () => rowOf(s, 'High').querySelector('[role="alert"]') !== null)
    const alert = rowOf(s, 'High').querySelector('[role="alert"]')!
    assert.equal(alert.textContent, REFUSED)
    assert.ok(alert.className.includes('text-destructive'), 'in the red of the screen\'s other errors')
    assert.ok(finishInput(s, 'High')!.parentElement!.contains(alert), 'beside the box, in the same row')
    assert.equal(finishInput(s, 'High')!.value, '8', 'what was typed stays')
    assert.ok(saveFinish(s, 'High') !== null, 'and Save is still there to try again')
    assert.equal(s.k.all('[role="alert"]').length, 1, 'only that row says anything')
    assert.equal(gets(s).length, 1, 'a refusal does not reload the list')
    assert.ok(!s.k.bodyText().includes('Loading SLA policies'))
    s.restore()
  })

  it('shows a refusal of the number itself in the server\'s own words (not rewritten)', async () => {
    const words = 'The finish hours field must be at least 0.25.'
    const s = await open({ refuse: { status: 422, message: words } })
    await type(s, finishInput(s, 'Medium')!, '0')
    await s.k.click(saveFinish(s, 'Medium')!)
    await until(s, () => rowOf(s, 'Medium').querySelector('[role="alert"]') !== null)
    assert.equal(rowOf(s, 'Medium').querySelector('[role="alert"]')!.textContent, words)
    assert.equal(bodyOf(writes(s)[0]).resolutionHours, 0, 'the number is sent as typed: the server decides')
    s.restore()
  })

  it('Remove asks first and says what is lost: the SLA and the finish time; and a "yes" still removes the policy', async () => {
    const s = await open()
    const asked: string[] = []
    let answer = false
    ;(s.k.w as unknown as { confirm: (message: string) => boolean }).confirm = (message: string) => { asked.push(message); return answer }
    const remove = rowOf(s, 'High').querySelector('button')!
    assert.equal(remove.textContent, 'Remove')
    await s.k.click(remove)
    assert.deepEqual(asked, ['Remove the SLA for High? Tickets at that priority will show "No SLA" and no finish time until a new one is set.'])
    assert.equal(writes(s).length, 0, 'a "no" removes nothing')
    answer = true
    await s.k.click(remove)
    await until(s, () => writes(s).length === 1)
    assert.equal(writes(s)[0].method, 'DELETE')
    assert.ok(writes(s)[0].path.endsWith('/crm/sla-policies/1'))
    s.restore()
  })
})

describe('saveSlaPolicy: the request it makes', () => {
  afterEach(async () => { await disposeAll() })

  it('keeps the three-argument request exactly as it was, and puts the finish key in only when a fourth argument is given (null included)', async () => {
    const s = await screenKit({ respond: () => ({ status: 1, message: 'SLA policy saved.', data: {} }) })
    const { crmService } = await import('../../services/crm')
    const { getLaravelContext } = await import('../laravel-context')
    const context = getLaravelContext()

    await crmService.saveSlaPolicy(context, 'High', 4)
    await crmService.saveSlaPolicy(context, 'High', 4, undefined)
    await crmService.saveSlaPolicy(context, 'High', 4, 8)
    await crmService.saveSlaPolicy(context, 'High', 4, 0.25)
    await crmService.saveSlaPolicy(context, 'High', 4, null)
    const posts = s.calls.filter((c) => c.method === 'POST')
    assert.equal(posts.length, 5)
    for (const call of posts) assert.ok(call.path.endsWith('/crm/sla-policies'))

    const keys = (call: Call) => Object.keys(bodyOf(call)).sort()
    const base = ['priority', 'responseHours', 'sub_institute_id', 'token']
    assert.deepEqual(keys(posts[0]), base, 'three arguments: the same four keys as before')
    assert.deepEqual({ priority: bodyOf(posts[0]).priority, responseHours: bodyOf(posts[0]).responseHours }, { priority: 'High', responseHours: 4 })
    assert.deepEqual(keys(posts[1]), base, 'undefined is the same as not given: no key')
    assert.deepEqual(keys(posts[2]), [...base, 'resolutionHours'].sort())
    assert.equal(bodyOf(posts[2]).resolutionHours, 8)
    assert.equal(bodyOf(posts[3]).resolutionHours, 0.25)
    assert.deepEqual(keys(posts[4]), [...base, 'resolutionHours'].sort())
    assert.strictEqual(bodyOf(posts[4]).resolutionHours, null, 'null is sent as null: it clears the finish time')
    s.restore()
  })
})
