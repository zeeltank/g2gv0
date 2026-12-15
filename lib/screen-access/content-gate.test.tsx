/**
 * The gate the shell puts in front of every screen it opens from the address, and the two screens it says instead (components/shell/content-gate.tsx and
 * no-access-screen.tsx), with the real hook and the fake back end behind `fetch`: a screen is held back until the server has answered, a screen the role may not
 * open is replaced by a sentence and a way back, everything else - including every case where the server cannot be asked - opens as it always did.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test must share one copy of React Query and the auth context with the harness (see harness.ts) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { DIRECTORY_LINK, LEADS_LINK, ROLE_PERMISSIONS_LINK, isScreenAccessCall } from './fake-server'
import { absent, cleanup, harness, waitFor, type HarnessOptions } from './harness'

afterEach(cleanup)

const HEADING = "You don't have access to this screen"
const BACK = 'Back to my screens'

const gateModule = () => require('../../components/shell/content-gate') as typeof import('../../components/shell/content-gate')
const noAccessModule = () => require('../../components/shell/no-access-screen') as typeof import('../../components/shell/no-access-screen')

/** A gate in front of a stand-in screen that says when it is mounted - a screen that is held back must never start up behind the gate. */
async function gated(options: HarnessOptions & { accessLink?: string | null; screenName?: string; homeHref?: string } = {}) {
  const t = await harness(options)
  const { ContentGate } = gateModule()
  const { h } = t.k
  const mounted: string[] = []
  function Screen() {
    mounted.push('screen')
    return h('div', { 'data-screen': 'the screen' }, 'The screen itself')
  }
  const accessLink = 'accessLink' in options ? options.accessLink : ROLE_PERMISSIONS_LINK
  const element = (link: string | null | undefined = accessLink) =>
    h(ContentGate, { accessLink: link, screenName: options.screenName, homeHref: options.homeHref ?? '/module/home/first' }, h(Screen))
  await t.mount(element())

  const headings = () => t.k.all('h2').map((heading) => heading.textContent)
  const screen = () => t.k.one('[data-screen]')
  const skeleton = () => t.k.all('div.h-24.rounded-lg.bg-muted\\/40').length === 3
  const back = () => t.k.all('a').find((anchor) => anchor.textContent?.trim() === BACK) ?? null
  const asksNothingMore = async () => {
    await t.k.tick(40)
    return t.server.asked()
  }
  return { ...t, element, mounted, headings, screen, skeleton, back, asksNothingMore }
}

describe('while the server has not answered', () => {
  it('shows the shell\'s placeholder and does NOT mount the screen, so it cannot start calls the role is about to be refused', async () => {
    let release = () => {}
    const t = await gated({ accessLink: DIRECTORY_LINK, configure: (server) => { release = server.hold(isScreenAccessCall) } })
    await t.k.tick(20)

    assert.equal(t.skeleton(), true, 'the placeholder')
    absent(t.screen(), 'the screen is not there')
    assert.deepEqual(t.mounted, [], 'and was never mounted, not even for a moment')
    assert.deepEqual(t.headings(), [], 'no sentence either: it is not known yet whether the role may open it')

    release()
    await waitFor(t.k, () => t.screen() !== null, 'the screen')
    assert.equal(t.skeleton(), false)
  })

  it('looks exactly like the shell\'s own placeholder (the shell\'s ContentSkeleton is the source of truth)', async () => {
    const source = readFileSync(path.resolve(__dirname, '../../components/shell/gtg-app-shell.tsx'), 'utf8')
    const start = source.indexOf('function ContentSkeleton()')
    assert.ok(start !== -1, 'the shell still has a ContentSkeleton')
    const body = source.slice(start, source.indexOf('\n}', start))
    const shellClasses = [...body.matchAll(/className="([^"]*)"/g)].map((match) => match[1])
    assert.equal(shellClasses.length, 6, 'a card, a title and three blocks inside a grid')

    let release = () => {}
    const t = await gated({ configure: (server) => { release = server.hold(isScreenAccessCall) } })
    await t.k.tick(20)
    const gateClasses = t.k.all('[class]').map((element) => element.getAttribute('class'))
    release()

    assert.deepEqual(gateClasses, shellClasses)
  })
})

describe('a screen the role may not open', () => {
  it('is replaced by the sentence and the way back, and is never mounted', async () => {
    const t = await gated({ screenName: 'Role & Permissions' })
    await waitFor(t.k, () => t.headings().length > 0, 'the no-access screen')

    assert.deepEqual(t.headings(), [HEADING])
    assert.match(t.k.bodyText(), /Your role does not include "Role & Permissions"\. Ask an administrator to give your role View on it in Role & Permissions\./)
    assert.ok(t.back(), 'the way back')
    absent(t.screen(), 'the screen is not shown')
    assert.deepEqual(t.mounted, [], 'and was never mounted')
    assert.equal(t.skeleton(), false)
  })

  it('says "this screen" when it has no name to give', async () => {
    const t = await gated()
    await waitFor(t.k, () => t.headings().length > 0, 'the no-access screen')

    const paragraph = t.k.one('section p')
    assert.equal(paragraph?.textContent, 'Your role does not include this screen. Ask an administrator to give your role View on it in Role & Permissions.')
  })

  it('sends "Back to my screens" to where the shell said, as a link', async () => {
    const t = await gated({ homeHref: '/module/organizational-management/user-management/employee-directory' })
    await waitFor(t.k, () => t.back() !== null, 'the way back')

    const link = t.back()!
    assert.equal(link.tagName, 'A')
    assert.equal(link.getAttribute('href'), '/module/organizational-management/user-management/employee-directory')
  })

  it('is judged on the address as the menu writes it: a trailing slash or a query string does not get a person past the gate', async () => {
    const t = await gated({ accessLink: `${ROLE_PERMISSIONS_LINK}/?tab=2` })
    await waitFor(t.k, () => t.headings().length > 0, 'the no-access screen')

    assert.deepEqual(t.headings(), [HEADING])
    assert.deepEqual(t.mounted, [])
  })

  it('judges each address on its own as the screen changes under it, from the one answer', async () => {
    const t = await gated({ accessLink: DIRECTORY_LINK })
    await waitFor(t.k, () => t.screen() !== null, 'the allowed screen')
    assert.deepEqual(t.headings(), [])

    await t.mount(t.element(LEADS_LINK))
    await waitFor(t.k, () => t.headings().length > 0, 'the no-access screen')
    absent(t.screen())

    await t.mount(t.element(DIRECTORY_LINK))
    await waitFor(t.k, () => t.screen() !== null, 'the allowed screen again')
    assert.deepEqual(t.headings(), [])
    assert.equal(t.server.asked(), 1, 'one request for all three')
  })
})

describe('a screen the role may open', () => {
  it('is shown, in place of the placeholder', async () => {
    const t = await gated({ accessLink: DIRECTORY_LINK })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')

    assert.equal(t.skeleton(), false)
    assert.deepEqual(t.headings(), [])
    absent(t.back())
    assert.deepEqual(t.mounted, ['screen'], 'mounted once, after the answer')
  })

  it('is shown for an administrator, whatever the server lists', async () => {
    const t = await gated({
      configure: (server) => {
        server.state.override = { kind: 'json', json: { status_code: 1, message: 'Success', data: { administrator: true, denied_links: [ROLE_PERMISSIONS_LINK] } } }
      },
    })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')

    assert.deepEqual(t.headings(), [])
  })

  it('is shown for a page beneath a listed one: only menu rows are judged', async () => {
    const t = await gated({ accessLink: `${LEADS_LINK}/123` })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')
  })
})

describe('when the server cannot be asked, the screen opens as it always did', () => {
  const failures: Array<[string, NonNullable<Parameters<typeof gated>[0]>['configure']]> = [
    ['a 401', (server) => { server.state.override = { kind: 'status', status: 401 } }],
    ['a 403', (server) => { server.state.override = { kind: 'status', status: 403 } }],
    ['a 404, an older server without the endpoint', (server) => { server.state.override = { kind: 'status', status: 404 } }],
    ['a 500', (server) => { server.state.override = { kind: 'status', status: 500 } }],
    ['a dropped connection', (server) => { server.state.override = { kind: 'dropped' } }],
    ['a body that is not JSON', (server) => { server.state.override = { kind: 'text', text: '<html>Maintenance</html>' } }],
    ['a body that is not an answer', (server) => { server.state.override = { kind: 'json', json: { status_code: 1, message: 'Success', data: 'oops' } } }],
    ['an answer that says it failed', (server) => { server.state.override = { kind: 'json', json: { status_code: 0, message: 'Failed', data: { administrator: false, denied_links: [ROLE_PERMISSIONS_LINK] } } } }],
  ]

  for (const [name, configure] of failures) {
    it(`after ${name}, even for the screen the server would have refused`, async () => {
      const t = await gated({ configure })
      await waitFor(t.k, () => t.screen() !== null, 'the screen')

      assert.equal(t.skeleton(), false)
      assert.deepEqual(t.headings(), [])
      assert.deepEqual(t.mounted, ['screen'])
    })
  }
})

describe('a screen with no address', () => {
  for (const link of [undefined, null, '']) {
    it(`is shown at once and nothing is asked of the server (${JSON.stringify(link) ?? 'undefined'})`, async () => {
      const t = await gated({ accessLink: link })

      assert.ok(t.screen(), 'there at the first render, with no placeholder')
      assert.equal(t.skeleton(), false)
      assert.deepEqual(t.mounted, ['screen'])
      assert.equal(await t.asksNothingMore(), 0, 'no request')
    })
  }

  it('is shown even for somebody who is not signed in, and still asks nothing', async () => {
    const t = await gated({ accessLink: null, session: null })

    assert.ok(t.screen())
    assert.equal(await t.asksNothingMore(), 0)
  })
})

describe('NoAccessScreen', () => {
  async function render(props: { screenName?: string | null; homeHref: string }) {
    const t = await harness()
    const { NoAccessScreen } = noAccessModule()
    await t.mount(t.k.h(NoAccessScreen, props))
    return t
  }

  it('says what it says, word for word, with a name', async () => {
    const t = await render({ screenName: 'Employee Directory', homeHref: '/dashboard' })

    assert.equal(t.k.one('h2')?.textContent, "You don't have access to this screen")
    assert.equal(t.k.one('p')?.textContent, 'Your role does not include "Employee Directory". Ask an administrator to give your role View on it in Role & Permissions.')
  })

  it('and without one', async () => {
    for (const screenName of [undefined, null, '']) {
      const t = await render({ screenName, homeHref: '/dashboard' })
      assert.equal(t.k.one('p')?.textContent, 'Your role does not include this screen. Ask an administrator to give your role View on it in Role & Permissions.')
      await t.k.unmount()
    }
  })

  it('has one way out: a link, worded "Back to my screens", to where it was told', async () => {
    const t = await render({ homeHref: '/module/crm/marketing/leads' })

    const anchors = t.k.all('a')
    assert.equal(anchors.length, 1)
    assert.equal(anchors[0].textContent?.trim(), BACK)
    assert.equal(anchors[0].getAttribute('href'), '/module/crm/marketing/leads')
    assert.equal(t.k.all('button').length, 0, 'no button, no retry: there is nothing to retry')
  })

  it('is a region named by its heading, with the icon hidden from assistive technology', async () => {
    const t = await render({ homeHref: '/dashboard' })

    const region = t.k.one('section')!
    const heading = t.k.one('h2')!
    assert.equal(heading.tagName, 'H2')
    assert.equal(region.getAttribute('aria-labelledby'), heading.id)
    assert.ok(heading.id.length > 0)
    const icon = region.querySelector('svg')!.parentElement!
    assert.equal(icon.getAttribute('aria-hidden'), 'true')
  })

  it('is the dashed card the shell draws for a screen that is not there', async () => {
    const t = await render({ homeHref: '/dashboard' })

    const classes = t.k.one('section')!.className
    for (const token of ['border-dashed', 'rounded-xl', 'bg-card', 'text-center', 'min-h-[420px]']) assert.ok(classes.includes(token), token)
    assert.ok(!/gradient|shadow-\[|glow/.test(t.k.one('section')!.outerHTML), 'quiet chrome')
  })
})

describe('NoScreensYetScreen', () => {
  async function render() {
    const t = await harness()
    const { NoScreensYetScreen } = noAccessModule()
    await t.mount(t.k.h(NoScreensYetScreen))
    return t
  }

  it('says what it says, word for word', async () => {
    const t = await render()

    assert.equal(t.k.one('h2')?.textContent, 'Your role has no screens yet')
    assert.equal(t.k.one('p')?.textContent, 'An administrator has not given your role any screens. Ask them to open Role & Permissions and give it View on at least one screen.')
  })

  it('has no button and no link: there is nowhere to send the person', async () => {
    const t = await render()

    assert.equal(t.k.all('a').length, 0)
    assert.equal(t.k.all('button').length, 0)
  })

  it('is a region named by its heading, in the same card as the no-access screen', async () => {
    const t = await render()

    const region = t.k.one('section')!
    assert.equal(region.getAttribute('aria-labelledby'), t.k.one('h2')!.id)
    for (const token of ['border-dashed', 'rounded-xl', 'bg-card', 'text-center']) assert.ok(region.className.includes(token), token)
  })
})
