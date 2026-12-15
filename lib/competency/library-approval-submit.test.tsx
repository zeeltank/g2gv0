import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * SUBMITTING A COMPETENCY FOR APPROVAL, AND SAYING WHAT "NOT SUBMITTED" MEANS (10 Dec 2026).
 *
 * "Not submitted" is the status of most competencies, and the only way to send one for approval was to open it, find the "..." menu and choose it from there. The real screen is rendered here,
 * with only the HTTP client and the sidebar menu replaced, and every request counted:
 *   - a person who may write the library is offered "Submit for approval" on the rows that are Not submitted or Rejected, and on no other row (not Pending, not Approved, not archived);
 *   - a person who may not write the library is offered it nowhere and sees no help line - but the status badge itself still says what Not submitted means;
 *   - the row action and the drawer's menu item send the SAME request, once, and the row's own click (which opens the drawer) is not triggered;
 *   - "Open approvals" opens the Audit & Activity Center on its Approvals tab for a profile that can see it, and says so, instead of landing on the dashboard, for one that cannot - and does
 *     neither while the sidebar menu is still loading (every link resolves to the dashboard until it arrives);
 *   - only ONE answer is on screen after a submit (a refusal never sits beside an earlier success, and each names its competency); focus goes back to the competency's own name (or the table
 *     when its row is gone), and the success is said by an always-mounted live region rather than an inserted banner.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const row = (over: Record<string, unknown>) => ({
  id: 11, name: 'Never sent', code: null, description: 'A competency nobody has submitted.', framework_id: 1, category: 'Software Engineering Framework', competency_type: 'technical',
  proficiency_level: 'High', approve_status: null, owner: 'Scholar Clone', created_at: '2026-01-01 10:00:00', updated_at: '2026-02-01 10:00:00', taxonomy: null, ...over,
})
const ROWS = [
  row({}),
  row({ id: 12, name: 'Sent back', approve_status: 'Rejected' }),
  row({ id: 13, name: 'Waiting', approve_status: 'Pending' }),
  row({ id: 14, name: 'Signed off', approve_status: 'Approved' }),
  row({ id: 15, name: 'Put away', approve_status: 'Cancelled' }),
]
const DETAIL = {
  summary: { role_count: 0, framework_count: 0, rated_employees: 0, plan_count: 0, certification_count: 0, learning_count: 0 },
  associations: { roles: [], frameworks: [], role_count: 0 },
  top_roles: [], attachments: [], history: [], details: null,
}

const AUDIT_LINK = '/module/capability-intelligence/audit'
/** A menu in which the profile can see the Audit & Activity Center, in the shape the sidebar service answers. */
const MENU_WITH_AUDIT = [{
  id: 1, parent_id: null, label: 'Capability Intelligence', icon: null, access_link: null, page_type: null, sort_order: 1,
  menus: [{ id: 2, parent_id: 1, label: 'Audit & Activity Center', icon: null, access_link: AUDIT_LINK, page_type: null, sort_order: 1 }],
}]

type Sent = { method: string; url: string; body?: Record<string, unknown> }

interface MountOptions {
  menu?: unknown[]
  /** The submit request waits for this. */
  hold?: Promise<void>
  /** The submit request is refused with this message - for every competency, or only for these ids. */
  fail?: { message: string; ids?: number[] }
  /** The sidebar menu waits for this: until it is released the menu is loading. */
  menuHold?: Promise<void>
  /** After a successful submit the list no longer carries the row (as a status filter would). */
  vanish?: boolean
}

async function mount(role: string, opts: MountOptions = {}) {
  const { menu = MENU_WITH_AUDIT, hold, fail, menuHold, vanish = false } = opts
  const k = await kit()
  const router = await routerHarness('', '/module/capability-intelligence/competency-library')
  // `require`, not `import()`: the screen's own hooks load the CommonJS build of react-query, and a second copy would be a second context (as in certification-register-rights.test.tsx).
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { apiClient } = await import('../../services/core')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { CmCompetencyLibrary } = await import('../../components/domain/competency/cm-competency-library')

  const sent: Sent[] = []
  // The list the server holds: a submitted competency turns Pending (or, with `vanish`, leaves the list).
  let rows: Array<Record<string, unknown>> = ROWS.map((r) => ({ ...r }))
  mock.method(sidebarService, 'getMenu', (async () => { if (menuHold) await menuHold; return { status_code: 1, message: 'ok', data: menu } }) as never)
  mock.method(apiClient, 'get', (async (url: string) => {
    if (url === '/competency-library/competency-list') return { status: 1, data: rows, pagination: { page: 1, per_page: 10, total: rows.length, last_page: 1 } }
    if (/\/competency-library\/competency\/\d+\/detail$/.test(url)) return { status: 1, data: DETAIL }
    if (/\/competency-library\/competency\/\d+$/.test(url)) return { status: 1, data: ROWS[0] }
    return { status: 1, data: [], pagination: { page: 1, per_page: 10, total: 0, last_page: 1 } }
  }) as never)
  for (const method of ['post', 'put', 'delete'] as const) {
    mock.method(apiClient, method, (async (url: string, body?: Record<string, unknown>) => {
      sent.push({ method: method.toUpperCase(), url, body })
      if (hold && url === '/competency/approvals') await hold
      if (url === '/competency/approvals') {
        if (fail && (!fail.ids || fail.ids.includes(Number(body?.subject_id)))) throw new Error(fail.message)
        rows = vanish ? rows.filter((r) => r.id !== body?.subject_id) : rows.map((r) => (r.id === body?.subject_id ? { ...r, approve_status: 'Pending' } : r))
      }
      return { status: 1, message: 'Submitted for approval.', data: { subject_id: 11 } }
    }) as never)
  }

  // gcTime 0: a cached query keeps a five-minute timer alive, and the test process would wait for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmCompetencyLibrary, null)),
  )))
  await k.tick(150)
  return { k, sent, router }
}

type Kit = Awaited<ReturnType<typeof kit>>
const nameOf = (b: HTMLElement) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()
const rowSubmits = (k: Kit) => k.all('tbody button').filter((b) => nameOf(b).startsWith('Submit for approval'))
const submitFor = (k: Kit, name: string) => rowSubmits(k).find((b) => nameOf(b) === `Submit for approval: ${name}`)
const submissions = (sent: Sent[]) => sent.filter((c) => c.url === '/competency/approvals')
/** A banner always has a Dismiss button; the announcer and the help line do not. */
const banners = (k: Kit) => k.all('button').filter((b) => b.textContent?.trim() === 'Dismiss')
const announcer = (k: Kit) => k.one('[data-testid="competency-announcer"]')
const focused = (k: Kit) => k.w.document.activeElement as HTMLElement | null

const HELP = 'Not submitted: nobody has sent this for approval yet.'

describe('the row action "Submit for approval"', () => {
  for (const role of ['administrator', 'hr_manager', 'hr_executive']) {
    it(`is drawn for ${role} on the Not submitted row and the Rejected row, each named after its competency, and on no other row`, async () => {
      const { k } = await mount(role)
      assert.deepEqual(rowSubmits(k).map(nameOf), ['Submit for approval: Never sent', 'Submit for approval: Sent back'])
      for (const none of ['Waiting', 'Signed off', 'Put away']) assert.ok(!submitFor(k, none), `no action on the ${none} row`)
    })
  }

  it('is a real button of at least 24 px with a visible focus ring', async () => {
    const { k } = await mount('administrator')
    const button = submitFor(k, 'Never sent')!
    assert.equal(button.tagName, 'BUTTON')
    assert.equal(button.getAttribute('type'), 'button')
    assert.equal(button.textContent?.trim(), 'Submit for approval', 'the visible words are inside the accessible name')
    assert.match(button.className, /(^|\s)h-7(\s|$)/, 'the small button size: 28 px high, over the 24 px floor')
    assert.match(button.className, /focus-visible:ring-2/, 'a focus ring')
    assert.ok(!button.hasAttribute('disabled'))
  })

  for (const role of ['employee', 'executive', 'auditor', 'reporting_manager']) {
    it(`is drawn for ${role} nowhere, and so is the help line - the badge still says what Not submitted means`, async () => {
      const { k } = await mount(role)
      assert.match(k.bodyText(), /Never sent/, 'the list is there')
      assert.deepEqual(rowSubmits(k).map(nameOf), [])
      assert.ok(!k.one('[data-testid="not-submitted-help"]'), 'no help line')
      assert.ok(!k.all('button').some((b) => nameOf(b) === 'Open approvals'), 'no Open approvals')
      assert.ok(k.one('[aria-describedby="competency-not-submitted-help"]'), 'but the Not submitted badge is still described')
    })
  }

  it('sends one request, for that competency, and shows the banner - without opening the drawer', async () => {
    const { k, sent } = await mount('administrator')
    await k.click(submitFor(k, 'Sent back')!)
    await k.tick(100)
    assert.deepEqual(submissions(sent).map((c) => [c.method, c.url, c.body?.subject_type, c.body?.subject_id]), [['POST', '/competency/approvals', 'competency', 12]], 'exactly one submission, for row 12')
    assert.ok(!k.one('[role="dialog"]'), 'the row click did not also open the drawer')
    assert.match(k.bodyText(), /Submitted for approval: Sent back\./, 'a banner that names the competency')
    assert.equal(banners(k).length, 1)
  })

  it('leaves the drawer closed when the server refuses, and says what the server said', async () => {
    const { k, sent } = await mount('administrator', { fail: { message: 'Only an administrator can submit this.' } })
    await k.click(submitFor(k, 'Never sent')!)
    await k.tick(100)
    assert.equal(submissions(sent).length, 1)
    assert.ok(!k.one('[role="dialog"]'), 'a refused click on the row does not leave the drawer open behind it')
    assert.match(k.bodyText(), /Never sent: Only an administrator can submit this\./, 'the refusal names the competency')
    assert.match(k.one('[role="alert"]')?.textContent ?? '', /Never sent: Only an administrator can submit this\./, 'a refusal is announced as an error')
    assert.deepEqual(k.all('[role="status"]').filter((e) => e !== announcer(k)).map((e) => e.textContent), [], 'and is not drawn as a success banner')
    assert.equal(announcer(k)?.textContent, '', 'nor said by the success announcer')
  })

  it('shows exactly one banner after a success then a refusal, and after a refusal then a success', async () => {
    const first = await mount('administrator', { fail: { message: 'Not allowed.', ids: [12] } })
    await first.k.click(submitFor(first.k, 'Never sent')!)
    await first.k.tick(100)
    assert.equal(banners(first.k).length, 1)
    assert.match(first.k.bodyText(), /Submitted for approval: Never sent\./)
    await first.k.click(submitFor(first.k, 'Sent back')!)
    await first.k.tick(100)
    assert.equal(banners(first.k).length, 1, 'one banner, not a green one and a red one')
    assert.match(first.k.bodyText(), /Sent back: Not allowed\./)
    assert.doesNotMatch(first.k.bodyText(), /Submitted for approval: Never sent/, 'the earlier success is gone')
    await disposeAll()

    const second = await mount('administrator', { fail: { message: 'Not allowed.', ids: [11] } })
    await second.k.click(submitFor(second.k, 'Never sent')!)
    await second.k.tick(100)
    assert.equal(banners(second.k).length, 1)
    assert.match(second.k.bodyText(), /Never sent: Not allowed\./)
    await second.k.click(submitFor(second.k, 'Sent back')!)
    await second.k.tick(100)
    assert.equal(banners(second.k).length, 1)
    assert.match(second.k.bodyText(), /Submitted for approval: Sent back\./)
    assert.doesNotMatch(second.k.bodyText(), /Not allowed/, 'the earlier refusal is gone')
  })

  it('clears an older banner from another action too (a clone) when a submit answers', async () => {
    const { k } = await mount('administrator')
    await k.click(k.all('tbody button').find((b) => nameOf(b) === 'Never sent')!)
    await k.tick(80)
    const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === 'More actions')!
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    await k.click(k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Clone')!)
    await k.tick(100)
    assert.equal(banners(k).length, 1, 'the clone answered with a banner of its own')
    await k.click(submitFor(k, 'Sent back')!)
    await k.tick(100)
    assert.equal(banners(k).length, 1, 'now only the submit answers')
    assert.match(k.bodyText(), /Submitted for approval: Sent back\./)
  })

  it('sends exactly the request the drawer menu item sends', async () => {
    const fromRow = await mount('administrator')
    await fromRow.k.click(submitFor(fromRow.k, 'Never sent')!)
    await fromRow.k.tick(100)
    const rowRequest = submissions(fromRow.sent)
    await disposeAll()

    const fromDrawer = await mount('administrator')
    await fromDrawer.k.click(fromDrawer.k.all('tbody button').find((b) => nameOf(b) === 'Never sent')!)
    await fromDrawer.k.tick(80)
    const trigger = fromDrawer.k.all('button').find((b) => b.getAttribute('aria-label') === 'More actions')!
    await fromDrawer.k.act(async () => { trigger.dispatchEvent(new fromDrawer.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await fromDrawer.k.tick(20)
    await fromDrawer.k.click(fromDrawer.k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Submit for approval')!)
    await fromDrawer.k.tick(100)
    const drawerRequest = submissions(fromDrawer.sent)

    assert.equal(rowRequest.length, 1)
    assert.deepEqual(drawerRequest, rowRequest, 'one code path: the same method, address and body')
  })

  it('is switched off while a submission is on its way, so a second click cannot send a second request', async () => {
    let release!: () => void
    const hold = new Promise<void>((resolve) => { release = resolve })
    const { k, sent } = await mount('administrator', { hold })
    await k.click(submitFor(k, 'Never sent')!)
    await k.tick(30)
    assert.ok(rowSubmits(k).length > 0 && rowSubmits(k).every((b) => b.hasAttribute('disabled')), 'every row action is disabled meanwhile')
    assert.ok(!k.one('[role="dialog"]'), 'and the click did not reach the row, which would have opened the drawer')
    await k.click(submitFor(k, 'Sent back')!)
    await k.click(submitFor(k, 'Never sent')!)
    release()
    await k.tick(100)
    assert.equal(submissions(sent).length, 1, 'only the first click sent anything')
  })

  it('is drawn by the drawer menu for an Approved competency too (the wider rule stays there), though not on the row', async () => {
    const { k } = await mount('administrator')
    assert.ok(!submitFor(k, 'Signed off'))
    await k.click(k.all('tbody button').find((b) => nameOf(b) === 'Signed off')!)
    await k.tick(80)
    const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === 'More actions')!
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    assert.ok(k.all('[role="menuitem"]').some((i) => i.textContent?.trim() === 'Submit for approval'))
  })
})

describe('after a submit: where focus goes and what is announced', () => {
  it('puts focus on the competency\'s own name button once the list is back, not on the page', async () => {
    const { k } = await mount('administrator')
    const button = submitFor(k, 'Never sent')!
    button.focus()
    assert.equal(focused(k), button)
    await k.click(button)
    await k.tick(120)
    assert.ok(!submitFor(k, 'Never sent'), 'the row action is gone: the competency is Pending now')
    const now = focused(k)
    assert.notEqual(now, k.w.document.body, 'focus did not fall to the page')
    assert.equal(now?.getAttribute('data-competency-id'), '11')
    assert.equal(now?.textContent?.trim(), 'Never sent', 'it is on that competency\'s name')
  })

  it('puts focus on the table when the row is no longer listed', async () => {
    const { k } = await mount('administrator', { vanish: true })
    const button = submitFor(k, 'Never sent')!
    button.focus()
    await k.click(button)
    await k.tick(120)
    assert.ok(!k.all('tbody button').some((b) => nameOf(b) === 'Never sent'), 'the row left the list')
    const now = focused(k)
    assert.equal(now?.getAttribute('role'), 'region')
    assert.equal(now?.getAttribute('aria-label'), 'Competencies table')
  })

  it('moves focus only after a success: a refusal leaves it on the button', async () => {
    const { k } = await mount('administrator', { fail: { message: 'Not allowed.' } })
    const button = submitFor(k, 'Never sent')!
    button.focus()
    await k.click(button)
    await k.tick(120)
    assert.equal(focused(k), button)
  })

  it('says the success through a live region that is mounted from the start and only changes its text', async () => {
    const { k } = await mount('administrator')
    const region = announcer(k)
    assert.ok(region, 'it is there before anything happened')
    assert.equal(region.getAttribute('role'), 'status')
    assert.equal(region.getAttribute('aria-live'), 'polite')
    assert.equal(region.textContent, '', 'and says nothing yet')

    await k.click(submitFor(k, 'Never sent')!)
    await k.tick(120)
    assert.equal(announcer(k), region, 'the same element, not a new one inserted')
    assert.equal(region.textContent, 'Submitted for approval: Never sent.')
    assert.deepEqual(k.all('[role="status"]').filter((e) => e !== region).map((e) => e.textContent), [], 'the visible banner is not a second live region')
    assert.match(k.bodyText(), /Submitted for approval: Never sent\./, 'but it is still drawn')

    await k.click(banners(k)[0])
    await k.tick(30)
    assert.equal(region.textContent, '', 'dismissing the banner clears what the region holds')
  })

  it('does not announce a refusal through the live region: the alert banner says it', async () => {
    const { k } = await mount('administrator', { fail: { message: 'Not allowed.' } })
    await k.click(submitFor(k, 'Never sent')!)
    await k.tick(100)
    assert.equal(announcer(k)?.textContent, '')
    assert.match(k.one('[role="alert"]')?.textContent ?? '', /Never sent: Not allowed\./)
  })
})

describe('what "Not submitted" means, on the screen', () => {
  it('describes each Not submitted badge with the one sentence, and no other badge', async () => {
    const { k } = await mount('employee')
    const described = k.all('[aria-describedby="competency-not-submitted-help"]')
    assert.equal(described.length, 1, 'one Not submitted row in the list, one described badge')
    assert.equal(described[0].textContent?.trim(), 'Not submitted')
    assert.equal(k.one('#competency-not-submitted-help')?.textContent, HELP, 'the description is the sentence')
    assert.equal(described[0].getAttribute('title'), HELP, 'and a mouse sees it too')
    const others = k.all('tbody [class*="rounded-full"]').filter((b) => b.textContent?.trim() !== 'Not submitted')
    assert.deepEqual(others.map((b) => b.textContent?.trim()), ['Rejected', 'Pending', 'Approved', 'Archived'], 'the other four badges are there')
    for (const other of others) assert.ok(!other.hasAttribute('aria-describedby'), `${other.textContent} has no description`)
  })

  it('tells an administrator, in one quiet line, what it means, where to submit and where reviewers decide', async () => {
    const { k } = await mount('administrator')
    const line = k.one('[data-testid="not-submitted-help"]')
    assert.ok(line, 'the help line is drawn')
    const text = line.textContent ?? ''
    assert.match(text, /nobody has sent the competency for approval yet/)
    assert.match(text, /Submit for approval on its row/)
    assert.match(text, /Reviewers decide in Approvals & Audit Trail, on the Approvals tab/)
    assert.ok(!/!/.test(text), 'no exclamation mark')
  })
})

describe('"Open approvals"', () => {
  it('opens Approvals & Audit Trail for a profile that can see it', async () => {
    const { k, router } = await mount('administrator', { menu: MENU_WITH_AUDIT })
    const open = k.all('button').find((b) => nameOf(b) === 'Open approvals')
    assert.ok(open, 'drawn for an administrator')
    await k.click(open)
    await k.tick(40)
    assert.deepEqual(router.written, [`${AUDIT_LINK}?tab=approvals`], 'one navigation, to the screen, on its Approvals tab')
    assert.ok(!k.one('[role="alert"]'), 'and no refusal')
  })

  it('says so instead of landing on the dashboard when the profile cannot see that screen', async () => {
    const { k, router } = await mount('hr_executive', { menu: [] })
    await k.click(k.all('button').find((b) => nameOf(b) === 'Open approvals')!)
    await k.tick(40)
    assert.deepEqual(router.written, [], 'nobody was sent anywhere')
    assert.match(k.one('[role="alert"]')?.textContent ?? '', /You do not have access to Approvals & Audit Trail\. Ask an administrator to grant it under Role & Permissions\./)
  })

  it('waits for the sidebar menu: disabled and silent while it loads, then it opens the screen', async () => {
    let release!: () => void
    const menuHold = new Promise<void>((resolve) => { release = resolve })
    const { k, router } = await mount('administrator', { menuHold })
    const open = () => k.all('button').find((b) => nameOf(b) === 'Open approvals')!
    assert.ok(open().hasAttribute('disabled'), 'disabled while the menu loads')
    await k.click(open())
    await k.tick(30)
    assert.deepEqual(router.written, [], 'nobody was sent anywhere')
    assert.ok(!k.one('[role="alert"]'), 'and no "you do not have access" while the menu is only loading')

    release()
    await k.tick(120)
    assert.ok(!open().hasAttribute('disabled'), 'enabled once the menu has arrived')
    await k.click(open())
    await k.tick(30)
    assert.deepEqual(router.written, [`${AUDIT_LINK}?tab=approvals`])
  })

  it('still says "no access" once an empty menu has really loaded', async () => {
    let release!: () => void
    const menuHold = new Promise<void>((resolve) => { release = resolve })
    const { k, router } = await mount('hr_executive', { menu: [], menuHold })
    release()
    await k.tick(120)
    await k.click(k.all('button').find((b) => nameOf(b) === 'Open approvals')!)
    await k.tick(30)
    assert.deepEqual(router.written, [])
    assert.match(k.one('[role="alert"]')?.textContent ?? '', /You do not have access to Approvals & Audit Trail/)
  })

  it('builds the address with ?tab=approvals, or &tab=approvals when the address already has a query', async () => {
    await kit()
    const { approvalsAddress } = await import('../../components/domain/competency/cm-competency-library')
    assert.equal(approvalsAddress('/module/capability-intelligence/audit'), '/module/capability-intelligence/audit?tab=approvals')
    assert.equal(approvalsAddress('/module/capability-intelligence/audit?x=1'), '/module/capability-intelligence/audit?x=1&tab=approvals')
  })
})
