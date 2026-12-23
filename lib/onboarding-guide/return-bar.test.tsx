import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { failure, fakeServer, helpers, type GuideWorld } from './test-kit'
import { journey, setupUserStep, step, useOrgStep } from './fixtures'
import { RETURN_STORAGE_KEY, rememberGuideAddress, rememberedGuideAddress } from './return-memory'

/**
 * The return bar: a slim bar that shows only on a screen a step opened (`?ob=<step key>`), names the step, and links back to the steps ("Back to the steps").
 *
 * It is mounted once in each of the two app shells, next to the Group banner. These tests render the component itself, on an address of its own, with a fake server behind the
 * client; where it sits in the shells is checked by reading the two shell files.
 */
const ROOT = path.resolve(__dirname, '..', '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

afterEach(async () => {
  await disposeAll()
})

const SETUP = step({ key: 'hrms.leave_types', kind: 'setup', title: 'Add your leave types' })
const USE = step({ key: 'hrms.first_leave', kind: 'use', scope: 'user', title: 'Apply for your first leave' })

async function mountBar(world: GuideWorld, search: string, pathname = '/module/12/leave-management/leave-configuration', remembered?: { key: string; address: string }) {
  const k = await kit()
  const router = await routerHarness(search, pathname)
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 5 }))
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  k.w.sessionStorage.clear()
  if (remembered) k.w.sessionStorage.setItem(RETURN_STORAGE_KEY, JSON.stringify(remembered))
  const server = fakeServer(world)
  const { OnboardingReturnBar } = await import('../../components/domain/onboarding-guide/return-bar')

  await k.render(router.wrap(k.h(OnboardingReturnBar, {})))
  for (let i = 0; i < 3; i += 1) await k.tick(30)

  return { k, calls: server.calls, restore: server.restore, ...helpers(k) }
}

const bar = (k: Awaited<ReturnType<typeof kit>>) => k.one('nav[data-onboarding-return]')

describe('the return bar', () => {
  it('names the step and links back to its steps: a setup step to the Organisation setup tab on its journey', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP, USE]) } }, 'ob=hrms.leave_types')

    assert.ok(bar(m.k))
    assert.equal(bar(m.k)!.getAttribute('aria-label'), 'Onboarding')
    assert.ok(bar(m.k)!.textContent!.includes('Onboarding: Add your leave types'))
    const back = m.button('Back to the steps') as HTMLAnchorElement
    assert.equal(back.getAttribute('href'), '/platform-services/onboarding?journey=hrms', 'Organisation setup is the page\'s own first tab, so the address leaves it out')
    assert.match(back.className, /min-h-10/, 'a target of at least 40px')
    assert.match(back.className, /focus-visible:ring/)
  })

  it('sends a first-use step back to My start, which the address then names', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP, USE]) } }, 'ob=hrms.first_leave')

    assert.equal(m.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?tab=start&journey=hrms')
  })

  it('goes by the scope of the step, not its kind: an organisation step of kind use is on Organisation setup, a personal step of kind setup is on My start', async () => {
    const hiring = await mountBar({ journeys: { talent: journey([useOrgStep()], { module: 'talent' }) } }, 'ob=talent.first_job')
    assert.equal(hiring.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?journey=talent')
    await disposeAll()

    const mine = await mountBar({ journeys: { hrms: journey([setupUserStep()]) } }, 'ob=hrms.my_bank')
    assert.equal(mine.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?tab=start&journey=hrms')
  })

  it('reads the step\'s journey once, and writes nothing: the bar only links', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, 'ob=hrms.leave_types')

    assert.deepEqual(m.calls.map((c) => `${c.method} ${c.path}`), ['GET /onboarding/journeys/hrms'])
  })

  it('draws nothing, and reads nothing, on a screen that was not opened from a step', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, '')

    assert.equal(bar(m.k), null)
    assert.equal(m.calls.length, 0)
  })

  it('draws nothing for an address that is not a step key the guide could have written', async () => {
    for (const bad of ['ob=', 'ob=hrms', 'ob=unknown.step', 'ob=HRMS.leave', 'ob=hrms.leave%20types', 'ob=%3Cscript%3E', `ob=hrms.${'a'.repeat(100)}`]) {
      const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, bad)

      assert.equal(bar(m.k), null, bad)
      assert.equal(m.calls.length, 0, `${bad}: nothing is read for it`)
      await disposeAll()
    }
  })

  it('does not draw itself on the guide, which needs no way back to itself', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, 'ob=hrms.leave_types', '/platform-services/onboarding')

    assert.equal(bar(m.k), null)
  })

  it('still says "Onboarding" and still links back when the step\'s name cannot be read', async () => {
    const m = await mountBar({ journeys: { hrms: failure(404, 'There is nothing here for you.') } }, 'ob=hrms.leave_types')

    assert.equal(bar(m.k)!.querySelector('p')!.textContent, 'Onboarding')
    assert.equal(m.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?journey=hrms')
  })

  it('still says "Onboarding" when the journey no longer holds the step (it left the person\'s list)', async () => {
    const m = await mountBar({ journeys: { hrms: journey([USE]) } }, 'ob=hrms.leave_types')

    assert.equal(bar(m.k)!.querySelector('p')!.textContent, 'Onboarding')
  })

  it('goes back to where the person left the guide from, when the guide wrote it down for this step', async () => {
    const remembered = { key: 'hrms.leave_types', address: '/platform-services/onboarding?module=hrms&tab=setup' }
    const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, 'ob=hrms.leave_types', '/module/12/x', remembered)

    assert.equal(m.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?module=hrms&tab=setup')
  })

  it('ignores what was written down for a different step', async () => {
    const m = await mountBar({ journeys: { hrms: journey([SETUP]) } }, 'ob=hrms.leave_types', '/module/12/x', { key: 'hrms.holidays', address: '/platform-services/onboarding?module=hrms' })

    assert.equal(m.button('Back to the steps')!.getAttribute('href'), '/platform-services/onboarding?journey=hrms')
  })
})

describe('the address the guide writes down', () => {
  const fake = (initial: Record<string, string> = {}) => {
    const data = { ...initial }

    return { data, setItem: (key: string, value: string) => { data[key] = value }, getItem: (key: string) => data[key] ?? null }
  }

  it('is read back only for the step it was written for', () => {
    const storage = fake()
    rememberGuideAddress('hrms.leave_types', '/platform-services/onboarding?module=hrms', storage)

    assert.equal(rememberedGuideAddress('hrms.leave_types', storage), '/platform-services/onboarding?module=hrms')
    assert.equal(rememberedGuideAddress('hrms.holidays', storage), null)
  })

  it('never sends the person anywhere but the guide, whatever is in storage', () => {
    for (const address of ['https://evil.example/', '//evil.example', '/dashboard', '/platform-services/onboarding-other', 'javascript:alert(1)']) {
      const storage = fake({ [RETURN_STORAGE_KEY]: JSON.stringify({ key: 'hrms.a', address }) })

      assert.equal(rememberedGuideAddress('hrms.a', storage), null, address)
    }
    assert.equal(rememberedGuideAddress('hrms.a', fake({ [RETURN_STORAGE_KEY]: '{not json' })), null)
    assert.equal(rememberedGuideAddress('hrms.a', fake({ [RETURN_STORAGE_KEY]: 'null' })), null)
    assert.equal(rememberedGuideAddress('hrms.a', fake({ [RETURN_STORAGE_KEY]: JSON.stringify({ key: 'hrms.a', address: 12 }) })), null)
  })

  it('shrugs off storage that is blocked or missing', () => {
    const blocked = { setItem: () => { throw new Error('blocked') }, getItem: () => { throw new Error('blocked') } }

    assert.doesNotThrow(() => rememberGuideAddress('hrms.a', '/platform-services/onboarding', blocked))
    assert.equal(rememberedGuideAddress('hrms.a', blocked), null)
    assert.doesNotThrow(() => rememberGuideAddress('hrms.a', '/platform-services/onboarding', null))
    assert.equal(rememberedGuideAddress('hrms.a', null), null)
  })
})

describe('where the bar and the page are mounted (read in source)', () => {
  it('is in both app shells, once each, straight after the Group banner', () => {
    for (const shell of ['components/shell/gtg-app-shell.tsx', 'components/shell/gtg-page-shell.tsx']) {
      const source = read(shell)

      assert.equal(source.match(/<OnboardingReturnBar \/>/g)?.length, 1, shell)
      assert.match(source, /<GroupBanner \/>\n\s*<OnboardingReturnBar \/>/, shell)
      assert.match(source, /import \{ OnboardingReturnBar \} from '@\/components\/domain\/onboarding-guide\/return-bar'/, shell)
    }
  })

  it('the page pins to ?module= only for a module the strip knows, and sits in the Platform Services frame with the quiet header', () => {
    const page = read('app/platform-services/onboarding/page.tsx')

    assert.match(page, /isDecentralizedModule\(rawModule\) \? rawModule : undefined/)
    assert.match(page, /<ServiceShell slug="onboarding" quietHeader>/)
    assert.match(page, /<Suspense fallback=\{null\}>/)
    assert.match(page, /<OnboardingGuideScreen module=\{moduleKey\} links=\{links\} \/>/)
  })
})
