import '../scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { ok } from './ok'
import { describe, it } from 'node:test'
import { PLATFORM_SERVICES } from '../../packages/platform-services-core/src/registry'
import { PLATFORM_MENU_SECTION, servicesInSection } from '../../packages/platform-services-core/src/sections'
import { platformServiceIcon } from '../platform/icons'

/**
 * Releases in the registry, the glyphs and the launcher: the lines this effort added to three files other work shares. The two older pinned tests
 * (`registry-onboarding.test.tsx`, `platform-launcher-panel.test.tsx`) say what a person with no right sees and how tall the Setup column may be; this one says what the entry itself is.
 */

const releases = () => {
  const found = PLATFORM_SERVICES.find((service) => service.id === 'platform.releases')

  ok(found, 'platform.releases is in the registry')

  return found
}

describe('the Releases registry entry', () => {
  it('is an own route in Setup and configuration that is live, belongs to no module strip, and has nothing left to build', () => {
    const entry = releases()

    assert.equal(entry.slug, 'releases')
    assert.equal(entry.name, 'Releases')
    assert.equal(entry.section, 'setup')
    assert.equal(entry.icon, 'ScrollText')
    assert.equal(entry.status, 'live')
    assert.equal(entry.phase, 3)
    assert.deepEqual(entry.destination, { kind: 'own-route', href: '/platform-services/releases' })
    assert.equal(entry.decentralizedModules, undefined, 'it is about the whole product, so no module\'s strip carries it')
    assert.deepEqual([...entry.toBuild], [])
    assert.equal(PLATFORM_SERVICES.filter((service) => service.slug === 'releases').length, 1, 'one service owns the slug')
    assert.equal(PLATFORM_SERVICES.filter((service) => service.name === 'Releases').length, 1)
  })

  it('sits immediately before What\'s coming, and is in the Setup column of the nine-grid and in no other', () => {
    const order = PLATFORM_SERVICES.map((service) => service.id)

    assert.equal(order.indexOf('platform.releases') + 1, order.indexOf('platform.whats-coming'))
    ok(servicesInSection('setup').some((service) => service.id === 'platform.releases'), 'it is in the Setup column')
    ok(!servicesInSection('services').some((service) => service.id === 'platform.releases'), 'and not in the other column')
    assert.equal(PLATFORM_MENU_SECTION.columns.flatMap((column) => column.items).filter((service) => service.id === 'platform.releases').length, 1)
  })

  it('has a glyph the nine-grid and the page header can draw', () => {
    ok(platformServiceIcon('releases'), 'lib/platform/icons.tsx maps the slug to a glyph')
  })

  it('is written in plain words: one sentence for the purpose, and none of the words kept out of screens, no table or address names, no exclamation marks', () => {
    const entry = releases()
    const banned = /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b/i

    assert.match(entry.purpose, /^[A-Z][^.!]*\.$/, 'one plain sentence')

    for (const text of [entry.purpose, entry.whyCentral, entry.todayInG2g]) {
      assert.doesNotMatch(text, banned)
      assert.doesNotMatch(text, /!/)
      assert.doesNotMatch(text, /\bg2g_|\/api\/|\btbl[a-z_]+|\bSELECT\b/i, 'no table or address names: a person reads this')
      assert.doesNotMatch(text.replace(/platform owners?/gi, ''), /\bowners?\b/i, '"owner" is only said as "platform owner"')
    }
  })
})

describe('the launcher tile of Releases', () => {
  it('is drawn for a person with no Platform Services right at all, because reading needs none', async () => {
    const { isPlatformServiceVisible } = await import('../../components/shell/gtg-platform-services-launcher')
    type Access = Parameters<typeof isPlatformServiceVisible>[1]
    const nothing = { anyModule: false, processBuilder: false, documentLibrary: false, eventBus: false, audit: false, platformAdministration: false, whatsComing: false, helpGuide: false } as Access

    assert.equal(isPlatformServiceVisible(releases(), nothing, () => ({ isRealScreen: false })), true)
  })
})
