/**
 * The launcher panel (the navbar's last button): three sections in one row, and the Agent Management dropdown.
 *
 * jsdom has no layout, so "one row, no scroll" is read off the classes that make it so (the same way lib/ask/mobile-width.test.tsx does it); the real
 * thing was measured in a browser. What jsdom CAN check is the behaviour: the seven agent screens cost one row until it is opened, the dropdown is placed
 * from the button's rectangle, and Esc / an outside click / a scroll close it without closing the panel.
 *
 * Elements are compared with assert.ok(a === b), never assert.equal(a, b): a failing equal on two jsdom nodes tries to print both object graphs and takes
 * the whole test process down with it (out of memory) instead of reporting the failure.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'

afterEach(disposeAll)

const link = (id: string, label: string, href: string) => ({ id, label, icon: undefined, href })
const slug = (label: string) => label.toLowerCase().replace(/\W+/g, '-')

const AGENT_SCREENS = ['Agent Dashboard', 'Agentic Library', 'Create Agent', 'Run Log', 'Analytics', 'Multi-Agent', 'Reflection']
const AI_SCREENS = [
  'AI Providers', 'Model Management', 'Template Management', 'AI Policies', 'Conversational AI', 'Knowledge & RAG',
  'Recommendation Engine', 'Knowledge Graph', 'Context Graph', 'AI Evaluation', 'Usage & Cost', 'AI Audit',
]
const SIGNAL_SCREENS = ['Market Signals', 'Ingestion Engine', 'Product Portfolio']

const AGENT_GROUP = {
  id: 'agentic',
  label: 'Agent Management',
  icon: undefined,
  items: AGENT_SCREENS.map((label) => link(`agentic.${slug(label)}`, label, `/agentic/${slug(label)}`)),
}

/**
 * The tiles of the Platform services section for a person holding every right, read from the REAL registry and the launcher's own visibility rule. The fixture used to be a typed-in
 * list that still offered Integrations and the Activity feed, so it described a menu the launcher no longer draws and could not notice the next change to the registry.
 */
type Access = Parameters<typeof import('../../components/shell/gtg-platform-services-launcher').isPlatformServiceVisible>[1]
// Cast, not spelled out: another session adds a flag here whenever it adds a tile, and a flag this fixture does not name is read as false.
const ALL_RIGHTS = { anyModule: true, processBuilder: true, documentLibrary: true, eventBus: true, audit: true, platformAdministration: true, whatsComing: true, helpGuide: true } as Access

async function platformColumns(access: Access = ALL_RIGHTS, screensInMenu = true) {
  const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
  const { PLATFORM_MENU_SECTION } = await import('../../packages/platform-services-core/src/sections')
  const everyScreenIsInTheMenu = () => ({ isRealScreen: screensInMenu })

  return PLATFORM_MENU_SECTION.columns
    .map((column) => ({ label: column.label, labels: column.items.filter((service) => isPlatformServiceVisible(service, access, everyScreenIsInTheMenu)).map((service) => service.name) }))
    .filter((column) => column.labels.length > 0)
}

/** The sections an administrator sees, built the way the launcher builds them. */
async function adminSections() {
  const { splitIntoColumns, MAX_ROWS_PER_COLUMN } = await import('../../components/shell/platform-launcher-panel')
  const columns = (await platformColumns()).map((column) => ({
    label: column.label,
    items: column.labels.map((label) => link(`p.${slug(label)}`, label, `/platform/${slug(label)}`)),
  }))
  const aiRows = [AGENT_GROUP, ...AI_SCREENS.map((label) => link(`ai.${slug(label)}`, label, `/ai/${slug(label)}`))]
  return [
    {
      id: 'platform-services', label: 'Platform services', href: '/platform-services',
      columns,
    },
    {
      id: 'ai-intelligence', label: 'AI and insights', href: '/ai',
      columns: splitIntoColumns(aiRows, MAX_ROWS_PER_COLUMN).map((items) => ({ items })),
    },
    {
      id: 'signal-engine', label: 'Signal engine', href: '/signals',
      columns: [{ items: SIGNAL_SCREENS.map((label) => link(`signals.${slug(label)}`, label, `/signals/${slug(label)}`)) }],
    },
  ]
}

/** jsdom has no media queries: say whether the window is `sm` wide or more, which is what decides floating or inline. */
const screen = (wide: boolean) => {
  w.matchMedia = (query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList
}

async function mount(sections?: unknown) {
  screen(true)
  const k = await kit()
  const { PlatformLauncherPanel } = await import('../../components/shell/platform-launcher-panel')
  const visited: string[] = []
  await k.render(k.h(PlatformLauncherPanel, { sections: sections ?? (await adminSections()), onNavigate: (href: string) => visited.push(href) }))

  // A row's text includes its glyph's initial ("A" + "Run Log"), so rows are found by the title they carry, headings by their own text.
  const row = (label: string) => k.one(`button[title="${label}"]`)
  const toggle = () => row('Agent Management')!
  const list = () => k.one('ul[aria-label="Agent Management"]')
  const agentLabels = () => Array.from(list()?.querySelectorAll('button') ?? []).map((button) => button.getAttribute('title'))
  /** Gives the button a rectangle (jsdom has no layout), then opens the dropdown. */
  const open = async (rect = { top: 100, bottom: 140, left: 500, width: 220 }) => {
    toggle().getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, height: rect.bottom - rect.top, x: rect.left, y: rect.top, toJSON() {} }) as DOMRect
    await k.click(toggle())
  }
  return { k, visited, row, toggle, list, agentLabels, open }
}

describe('splitIntoColumns', () => {
  it('cuts a list into the fewest columns of at most seven, as even as it can, in reading order', async () => {
    const { splitIntoColumns } = await import('../../components/shell/platform-launcher-panel')
    const rows = (n: number) => Array.from({ length: n }, (_, i) => i)

    assert.deepEqual(splitIntoColumns([], 7), [])
    assert.deepEqual(splitIntoColumns(rows(7), 7).map((c) => c.length), [7])
    assert.deepEqual(splitIntoColumns(rows(13), 7).map((c) => c.length), [7, 6], 'the administrator\'s AI list: Agent Management plus twelve screens')
    assert.deepEqual(splitIntoColumns(rows(14), 7).map((c) => c.length), [7, 7])
    assert.deepEqual(splitIntoColumns(rows(8), 7).map((c) => c.length), [4, 4], 'not a column of seven with one row left over')
    assert.deepEqual(splitIntoColumns(rows(15), 7).map((c) => c.length), [5, 5, 5])
    assert.deepEqual(splitIntoColumns(rows(13), 7)[0], [0, 1, 2, 3, 4, 5, 6])
  })

  it('never makes a column taller than the limit and never loses or reorders a row', async () => {
    const { splitIntoColumns, MAX_ROWS_PER_COLUMN } = await import('../../components/shell/platform-launcher-panel')
    for (let n = 1; n <= 40; n += 1) {
      const rows = Array.from({ length: n }, (_, i) => i)
      const columns = splitIntoColumns(rows, MAX_ROWS_PER_COLUMN)
      assert.ok(columns.every((c) => c.length >= 1 && c.length <= MAX_ROWS_PER_COLUMN), `${n} rows`)
      assert.deepEqual(columns.flat(), rows, `${n} rows`)
    }
  })
})

describe('the panel layout', () => {
  it('draws Platform services, AI and insights and Signal engine side by side, in one wrapping row', async () => {
    const { k } = await mount()
    const navs = k.all('nav')
    assert.deepEqual(navs.map((nav) => k.w.document.getElementById(nav.getAttribute('aria-labelledby')!)?.textContent), ['Platform services', 'AI and insights', 'Signal engine'])

    const rowBox = navs[0].parentElement!
    assert.ok(navs.every((nav) => nav.parentElement === rowBox), 'the three are siblings of one row, not nested in each other')
    assert.match(rowBox.className, /\bsm:flex-row\b/)
    assert.match(rowBox.className, /\bsm:flex-wrap\b/, 'a narrow window wraps the sections instead of clipping them')
    assert.match(rowBox.className, /\bflex-col\b/, 'and a phone still gets one stacked column')
  })

  it('gives every section the columns its rows need, 228px each, and no section a scroll box of its own', async () => {
    const { k } = await mount()
    const tracks = k.all('nav').map((nav) => nav.children[1].className.match(/sm:grid-cols-\[[^\]]+\]/)?.[0])
    assert.deepEqual(tracks, ['sm:grid-cols-[repeat(2,228px)]', 'sm:grid-cols-[repeat(2,228px)]', 'sm:grid-cols-[228px]'])
    assert.equal(k.all('[class*="overflow-"]').length, 0, 'the panel never scrolls on its own; the launcher box around it does, on a window too short for it')
  })

  it('is no taller than Platform services: the AI list is cut into 7 + 6, not drawn as thirteen rows', async () => {
    const { k } = await mount()
    const [platform, ai, signals] = k.all('nav')
    const heights = (nav: Element) => Array.from(nav.children[1].children).map((column) => column.querySelectorAll(':scope > ul > li').length)

    const expected = (await platformColumns()).map((column) => column.labels.length)
    assert.deepEqual(heights(platform), expected, 'one row per tile the registry gives an administrator, in its two columns')
    // Nine, not eight, since Releases joined the Setup column (Releases effort, 23 Dec 2026); it was eight, not seven, when Master setup joined it (Master Setup plan, decision D8). The AI list beside it is still cut 7 + 6 and the panel is still two columns.
    assert.ok(expected.length === 2 && expected.every((n) => n >= 1 && n <= 9), `${expected} rows: no column of the platform section is taller than nine`)
    assert.deepEqual(heights(ai), [7, 6])
    assert.deepEqual(heights(signals), [3])
    assert.ok(Math.max(...heights(ai)) <= Math.max(...heights(platform)))
  })

  it('gives a person with no Platform Services right two tiles, Onboarding and Releases, and the panel draws them', async () => {
    const NO_RIGHTS = { anyModule: false, processBuilder: false, documentLibrary: false, eventBus: false, audit: false, platformAdministration: false, whatsComing: false, helpGuide: false } as Access
    const columns = await platformColumns(NO_RIGHTS, false)
    assert.deepEqual(columns.map((column) => column.labels), [['Onboarding', 'Releases']])

    const { k } = await mount([{
      id: 'platform-services', label: 'Platform services', href: '/platform-services',
      columns: columns.map((column) => ({ label: column.label, items: column.labels.map((label) => link(`p.${slug(label)}`, label, `/platform-services/${slug(label)}`)) })),
    }])
    assert.deepEqual(k.all('nav').map((nav) => k.w.document.getElementById(nav.getAttribute('aria-labelledby')!)?.textContent), ['Platform services'])
    assert.ok(k.one('button[title="Onboarding"]'), 'the Onboarding tile is on the page')
    assert.ok(k.one('button[title="Releases"]'), 'and so is the Releases tile')
    assert.equal(k.all('button[title]').length, 2, 'and they are the only two')
  })

  it('says so when there is nothing to show', async () => {
    const { k } = await mount([])
    assert.equal(k.all('nav').length, 0)
    assert.match(k.bodyText(), /No platform services available\./)
  })
})

describe('the Agent Management dropdown', () => {
  it('costs one row until it is opened: the first row of AI and insights, with the seven screens not in the page', async () => {
    const { k, row, toggle, list } = await mount()
    const [, ai] = k.all('nav')
    assert.ok(toggle() === ai.querySelector('ul > li > button'), 'it is the first row of the section')
    assert.equal(toggle().getAttribute('aria-haspopup'), 'true')
    assert.equal(toggle().getAttribute('aria-expanded'), 'false')
    assert.ok(!list(), 'no list while closed')
    for (const label of AGENT_SCREENS) assert.ok(!row(label), `${label} is not drawn while closed`)
  })

  it('opens on a click with the seven screens in order, and closes on the next click', async () => {
    const { k, toggle, list, agentLabels, open } = await mount()
    await open()
    assert.equal(toggle().getAttribute('aria-expanded'), 'true')
    assert.deepEqual(agentLabels(), AGENT_SCREENS)
    assert.equal(toggle().getAttribute('aria-controls'), list()!.id)

    await k.click(toggle())
    assert.equal(toggle().getAttribute('aria-expanded'), 'false')
    assert.ok(!list(), 'closed again')
  })

  it('is placed from the button\'s rectangle, fixed to the screen so the panel\'s own scroll box cannot clip it', async () => {
    const { list, open } = await mount()
    w.innerHeight = 768
    await open({ top: 100, bottom: 140, left: 500, width: 220 })
    const box = list()!
    assert.match(box.className, /\bfixed\b/)
    assert.equal(box.style.top, '144px')
    assert.equal(box.style.left, '500px')
    assert.equal(box.style.width, '220px')
    assert.equal(box.style.maxHeight, '620px', 'the room left below it')
  })

  it('scrolls inside itself, rather than running off the screen, when the window is very short', async () => {
    const { list, open } = await mount()
    w.innerHeight = 200
    await open({ top: 100, bottom: 140, left: 500, width: 220 })
    assert.equal(list()!.style.maxHeight, '52px')
    assert.match(list()!.className, /\boverflow-y-auto\b/)
  })

  it('opens in the flow below `sm`, like an accordion under its button, and a scroll does not close it', async () => {
    const { k, toggle, list, agentLabels } = await mount()
    screen(false)
    await k.click(toggle())
    assert.deepEqual(agentLabels(), AGENT_SCREENS)
    assert.ok(list()!.parentElement === toggle().parentElement, 'it sits inside its own row, directly under the button')
    assert.ok(!/\bfixed\b/.test(list()!.className), 'not floating')
    assert.equal(list()!.getAttribute('style'), null, 'nothing is placed from a rectangle')

    await k.act(async () => { w.document.body.dispatchEvent(new w.Event('scroll')) })
    assert.ok(list(), 'it moves with its button, so a scroll strands nothing')
    await k.act(async () => { w.dispatchEvent(new w.Event('resize')) })
    assert.ok(!list(), 'but a resize may change the layout under it')
  })

  it('goes to the chosen screen, and a plain row or a heading goes where it says', async () => {
    const { k, visited, row, open } = await mount()
    await open()
    await k.click(row('Run Log')!)
    await k.click(row('Model Management')!)
    await k.click(k.withText('Signal engine')!)
    await k.click(k.withText('AI and insights')!)
    assert.deepEqual(visited, ['/agentic/run-log', '/ai/model-management', '/signals', '/ai'])
  })

  it('closes on Esc and marks the key handled, so the launcher keeps the panel open; a second Esc is the launcher\'s', async () => {
    const { k, toggle, list, open } = await mount()
    await open()
    assert.equal(await k.press('Escape', toggle()), false, 'the dropdown took the key: defaultPrevented')
    assert.ok(!list(), 'closed by Esc')
    assert.equal(await k.press('Escape', toggle()), true, 'nothing open: the key is left for the launcher to close the panel')
  })

  it('closes when keyboard focus leaves its row (Tab past the last screen), not while focus moves inside it', async () => {
    const { k, toggle, list, row, open } = await mount()
    await open()
    const runLog = row('Run Log')!
    await k.act(async () => { toggle().dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: runLog })) })
    assert.ok(list(), 'focus went from the button into the list')
    await k.act(async () => { runLog.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: row('Reflection')! })) })
    assert.ok(list(), 'and from one screen to the next')
    await k.act(async () => { row('Reflection')!.dispatchEvent(new w.FocusEvent('focusout', { bubbles: true, relatedTarget: row('Model Management')! })) })
    assert.ok(!list(), 'focus went on to the row the list was covering')
  })

  it('closes on a click anywhere else, but not on a click inside the list', async () => {
    const { k, list, open } = await mount()
    await open()
    await k.act(async () => { list()!.dispatchEvent(new w.Event('pointerdown', { bubbles: true })) })
    assert.ok(list(), 'inside the list')
    await k.act(async () => { w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true })) })
    assert.ok(!list(), 'outside')
  })

  it('closes when the window is resized or a scroll has moved the button, because its position would then be stale', async () => {
    const { k, toggle, list, open } = await mount()
    await open({ top: 100, bottom: 140, left: 500, width: 220 })
    await k.act(async () => { w.document.body.dispatchEvent(new w.Event('scroll')) })
    assert.ok(list(), 'a scroll that moved nothing (a late one, or one from elsewhere) leaves it open: on a phone it arrives just after the tap')
    await k.act(async () => { list()!.dispatchEvent(new w.Event('scroll')) })
    assert.ok(list(), 'the list scrolling is not the button moving')

    toggle().getBoundingClientRect = () => ({ top: 60, bottom: 100, left: 500, right: 720, width: 220, height: 40, x: 500, y: 60, toJSON() {} }) as DOMRect
    await k.act(async () => { w.document.body.dispatchEvent(new w.Event('scroll')) })
    assert.ok(!list(), 'the panel scrolled the button up by 40px')

    await open({ top: 100, bottom: 140, left: 500, width: 220 })
    assert.ok(list(), 'it opens again')
    await k.act(async () => { w.dispatchEvent(new w.Event('resize')) })
    assert.ok(!list(), 'resized')
  })

  it('draws no dropdown for a person who has none of the seven screens', async () => {
    const sections = (await adminSections()).map((section) => ({
      ...section,
      columns: section.columns.map((column) => ({ ...column, items: column.items.filter((item) => !('items' in item)) })),
    }))
    const { k, row } = await mount(sections)
    assert.ok(!row('Agent Management'))
    assert.equal(k.all('[aria-haspopup]').length, 0)
  })
})
