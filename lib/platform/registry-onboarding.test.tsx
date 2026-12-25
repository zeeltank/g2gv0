import '../scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { DECENTRALIZED_MODULES, PLATFORM_SERVICES } from '../../packages/platform-services-core/src/registry'
import { PLATFORM_MENU_SECTION, servicesInSection } from '../../packages/platform-services-core/src/sections'
import type { PlatformService } from '../../packages/platform-services-core/src/types'
import { platformServiceIcon } from './icons'
import { TALENT_ONBOARDING_ACCESS_LINK } from '../gtg-navigation'

/**
 * Platform Services > Onboarding in the registry, the strips and the launcher.
 *
 * What the owner decided on 21 Dec 2026: the new Onboarding is the product's own getting-started page; the Talent hiring tile that used to carry the name leaves the nine-grid
 * (its screen, sidebar row and rights stay); the Integrations pill leaves every strip and, in a later step the same day, the Integrations service and its page are deleted (pinned below and in `integrations-removed.test.ts`).
 *
 * The strip itself (`components/shell/platform-services-subheader.tsx`) builds its pills from the registry with one rule: an own-route service that declares `decentralizedModules`,
 * narrowed to the module when the URL names one. The rule is restated in `stripFor` below and pinned to the component's source, so a change to either shows up here.
 */
const ROOT = path.resolve(__dirname, '..', '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

const byId = (id: string): PlatformService => {
  const found = PLATFORM_SERVICES.find((service) => service.id === id)
  assert.ok(found, `${id} is in the registry`)
  return found
}

/** The pills the strip draws: a module's own, or the central one when `moduleKey` is undefined. */
function stripFor(moduleKey?: string): string[] {
  return PLATFORM_SERVICES
    .filter((service) => service.destination.kind === 'own-route' && service.decentralizedModules !== undefined)
    .filter((service) => (moduleKey ? service.decentralizedModules?.includes(moduleKey) : true))
    .map((service) => service.name)
}

/**
 * What `usePlatformServicesAccess()` says about a person. Cast, not spelled out: another session adds a flag here whenever it adds a tile (the Help guide did while this test
 * was written), and a flag this test does not name is read as false, which is what "no right" means.
 */
type Access = Parameters<typeof import('../../components/shell/gtg-platform-services-launcher').isPlatformServiceVisible>[1]
const NO_RIGHTS = { anyModule: false, processBuilder: false, documentLibrary: false, eventBus: false, audit: false, platformAdministration: false, whatsComing: false } as Access
const ALL_RIGHTS = { anyModule: true, processBuilder: true, documentLibrary: true, eventBus: true, audit: true, platformAdministration: true, whatsComing: true } as Access

/** A resolver for a person whose menu holds none of the module-tree screens. */
const MENU_WITHOUT_SCREENS = () => ({ isRealScreen: false })

describe('the Onboarding registry entry', () => {
  it('is the getting-started page: an own route, in Setup and configuration, with the seven module strips', () => {
    const onboarding = byId('platform.onboarding')

    assert.equal(onboarding.slug, 'onboarding')
    assert.equal(onboarding.name, 'Onboarding')
    assert.equal(onboarding.section, 'setup')
    assert.deepEqual(onboarding.destination, { kind: 'own-route', href: '/platform-services/onboarding' })
    assert.deepEqual([...(onboarding.decentralizedModules ?? [])], ['organization', 'hrms', 'talent', 'lms', 'competency', 'task', 'crm'])
    assert.deepEqual([...(onboarding.decentralizedModules ?? [])], [...DECENTRALIZED_MODULES])
    assert.equal(PLATFORM_SERVICES.filter((service) => service.slug === 'onboarding').length, 1, 'one service owns the slug, so getPlatformServiceBySlug finds this one')
    assert.equal(PLATFORM_SERVICES.filter((service) => service.id === 'platform.onboarding').length, 1)
  })

  it('has an icon the launcher and the strip can draw, and a description a person can read', () => {
    const onboarding = byId('platform.onboarding')

    assert.equal(onboarding.icon, 'ListChecks')
    assert.ok(platformServiceIcon('onboarding'), 'lib/platform/icons.tsx maps the slug to a glyph')
    assert.match(onboarding.purpose, /^[A-Z][^.!]*\.$/, 'one plain sentence')
    const banned = /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b/i
    assert.doesNotMatch(onboarding.purpose, banned, 'the description is shown on the page header and in the console index')
    assert.doesNotMatch(onboarding.purpose, /[!]/)
  })
})

describe('the nine-grid', () => {
  it('lists Onboarding once, and it is the new page: the Talent hiring tile is gone from the menu', () => {
    const everyTile = PLATFORM_MENU_SECTION.columns.flatMap((column) => column.items)
    const onboardingTiles = everyTile.filter((service) => service.name === 'Onboarding')

    assert.equal(onboardingTiles.length, 1)
    assert.equal(onboardingTiles[0].destination.kind, 'own-route')
    assert.ok(
      !everyTile.some((service) => service.destination.kind === 'existing-screen' && service.destination.accessLink === TALENT_ONBOARDING_ACCESS_LINK),
      'no menu entry points at the Talent hiring screen any more',
    )
    assert.ok(servicesInSection('setup').some((service) => service.id === 'platform.onboarding'))
  })

  it('leaves the Talent hiring screen alone: its access link is still the Talent module\'s own, used by the Talent dashboard and Recruitment', () => {
    assert.equal(TALENT_ONBOARDING_ACCESS_LINK, '/module/talent-management/onboarding')
    assert.match(read('components/domain/talent/recruitment/recruitment-center.tsx'), /TALENT_ONBOARDING_ACCESS_LINK/)
    assert.match(read('components/domain/talent/dashboard/talent-dashboard.tsx'), /TALENT_ONBOARDING_ACCESS_LINK/)
  })
})

describe('the Platform Services strip', () => {
  const MODULES = [...DECENTRALIZED_MODULES]

  it('has no Integrations pill in the central strip or in any module\'s strip', () => {
    assert.ok(!stripFor().includes('Integrations'), 'central')
    for (const moduleKey of MODULES) assert.ok(!stripFor(moduleKey).includes('Integrations'), moduleKey)
  })

  it('has an Onboarding pill in the central strip and in each of the seven module strips', () => {
    assert.ok(stripFor().includes('Onboarding'), 'central')
    assert.equal(MODULES.length, 7)
    for (const moduleKey of MODULES) assert.ok(stripFor(moduleKey).includes('Onboarding'), moduleKey)
  })

  it('keeps every other pill the strip had, in the registry\'s order, with Onboarding among them (other tiles may join; none of these may go)', () => {
    const before = ['Workflows', 'Schedules', 'Communication', 'AI Stack', 'Process builder', 'Field settings', 'Knowledge Graph']
    const now = stripFor('hrms')

    assert.deepEqual(now.filter((name) => before.includes(name)), before)
    assert.ok(now.indexOf('Onboarding') > now.indexOf('AI Stack') && now.indexOf('Onboarding') < now.indexOf('Process builder'), 'it sits where the Talent tile sat')
  })

  it('takes its pills from the registry with the rule restated above (read in the component\'s source)', () => {
    const bar = read('components/shell/platform-services-subheader.tsx')

    assert.match(bar, /OWN_ROUTE_SERVICES\.filter\(\s*\(service\) => service\.decentralizedModules !== undefined/)
    assert.match(bar, /service\.decentralizedModules\?\.includes\(moduleKey\)/)
  })

  it('has no Integrations service at all: no registry entry, no strip item and no tile point at the removed page', () => {
    assert.equal(PLATFORM_SERVICES.filter((service) => service.slug === 'integration').length, 0, 'no entry with the slug')
    assert.equal(PLATFORM_SERVICES.filter((service) => service.id === 'platform.integration').length, 0, 'no entry with the id')
    assert.equal(PLATFORM_SERVICES.filter((service) => service.name === 'Integrations').length, 0, 'no entry with the name')
    assert.equal(PLATFORM_SERVICES.filter((service) => service.destination.kind === 'own-route' && service.destination.href === '/platform-services/integration').length, 0, 'nothing points at the page')
    assert.equal(platformServiceIcon('integration'), undefined, 'and no icon is kept for it')
    assert.ok(!existsSync(path.join(ROOT, 'app/platform-services/integration/page.tsx')), 'the page is gone')
  })
})

describe('the launcher', () => {
  it('draws Onboarding and Releases for a person with no Platform Services right at all, and nothing else of the platform column', async () => {
    const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
    const visible = (access: Access) =>
      PLATFORM_MENU_SECTION.columns.flatMap((column) => column.items.filter((service) => isPlatformServiceVisible(service, access, MENU_WITHOUT_SCREENS)).map((service) => service.name))

    assert.deepEqual(visible(NO_RIGHTS), ['Onboarding', 'Releases'])
  })

  it('still hides every right-gated tile from that person, and shows Onboarding to an administrator too', async () => {
    const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
    const asksFor = (slug: string, access = NO_RIGHTS) => isPlatformServiceVisible(PLATFORM_SERVICES.find((service) => service.slug === slug)!, access, MENU_WITHOUT_SCREENS)

    for (const slug of ['workflow', 'scheduler', 'communication', 'fields-configuration', 'add-process', 'document-library', 'audit', 'platform-administration', 'whats-coming', 'rbac', 'mobile-app-rights', 'event-bus']) {
      assert.equal(asksFor(slug), false, `${slug} stays hidden without its right`)
    }
    assert.equal(asksFor('onboarding'), true)
    assert.equal(asksFor('onboarding', ALL_RIGHTS), true)
    assert.equal(asksFor('releases'), true, 'reading releases needs no right: the server leaves out what the person may not open')
    assert.equal(asksFor('releases', ALL_RIGHTS), true)
  })

  it('draws no Knowledge Graph and no What\'s coming tile for anyone, while both stay in the registry for the strip and their own pages', async () => {
    const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
    const asksFor = (slug: string, access = ALL_RIGHTS) => isPlatformServiceVisible(PLATFORM_SERVICES.find((service) => service.slug === slug)!, access, () => ({ isRealScreen: true }))

    for (const slug of ['decentralized-knowledge-graph', 'whats-coming']) {
      assert.equal(asksFor(slug), false, `${slug} has no tile, even for a person holding every right`)
    }
    assert.ok(stripFor('hrms').includes('Knowledge Graph'), 'the strip keeps its Knowledge Graph pill')
  })

  it('does not decide Onboarding from where the screen is: the Talent hiring screen being in or out of the person\'s menu changes nothing', async () => {
    const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
    const onboarding = byId('platform.onboarding')
    let asked = 0
    const resolver = (service: PlatformService) => { asked += 1; return { isRealScreen: service.slug === 'onboarding' } }

    assert.equal(isPlatformServiceVisible(onboarding, NO_RIGHTS, resolver), true)
    assert.equal(isPlatformServiceVisible(onboarding, NO_RIGHTS, MENU_WITHOUT_SCREENS), true)
    assert.equal(asked, 0, 'the resolver is never consulted for it')
  })
})
