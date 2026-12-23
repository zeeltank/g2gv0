import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { DECENTRALIZED_MODULES, PLATFORM_SERVICES } from '../../packages/platform-services-core/src/registry'
import { PLATFORM_MENU_SECTION } from '../../packages/platform-services-core/src/sections'
import { platformServiceIcon } from './icons'

/**
 * The Platform Services "Integrations" page is gone (owner decision, 21 Dec 2026; Docs/platform-services/onboarding/00-PROGRESS.md section 9).
 *
 * Pinned here: the registry has no entry for it, no strip and no launcher item points at it, its files are not in the tree, and no source file still imports its API client or
 * names its address. What it only fronted STAYS, and is pinned too, so a clean-up that goes one step too far fails here: the Communication console (where SMTP, SMS and WhatsApp are
 * saved and tested now), the legacy Integration redirects to Settings > Delivery, Task Management > Integrations (a different, sidebar feature) and the LMS governance partners.
 */
const ROOT = path.resolve(__dirname, '..', '..')
const has = (file: string) => existsSync(path.join(ROOT, file))
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

/** Every .ts/.tsx source file under the folders that hold product code, except tests (which name the removed address on purpose) and generated or vendor folders. */
function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(path.join(ROOT, dir))) {
    const rel = `${dir}/${entry}`
    const full = path.join(ROOT, rel)
    if (entry === 'node_modules' || entry === '.next' || entry === 'generated') continue
    if (statSync(full).isDirectory()) sourceFiles(rel, found)
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) found.push(rel)
  }
  return found
}

describe('the registry and the strips no longer offer Integrations', () => {
  it('has no service with the slug, the id, the name or the address of the removed page', () => {
    assert.deepEqual(PLATFORM_SERVICES.filter((service) => service.slug === 'integration').map((service) => service.id), [])
    assert.deepEqual(PLATFORM_SERVICES.filter((service) => service.id === 'platform.integration').map((service) => service.id), [])
    assert.deepEqual(PLATFORM_SERVICES.filter((service) => service.name === 'Integrations').map((service) => service.id), [])
    assert.deepEqual(
      PLATFORM_SERVICES.filter((service) => 'href' in service.destination && service.destination.href.startsWith('/platform-services/integration')).map((service) => service.id),
      [],
    )
    assert.equal(platformServiceIcon('integration'), undefined)
  })

  it('draws no strip item to the removed page, centrally or in any of the seven module strips', () => {
    const stripFor = (moduleKey?: string) =>
      PLATFORM_SERVICES
        .filter((service) => service.destination.kind === 'own-route' && service.decentralizedModules !== undefined)
        .filter((service) => (moduleKey ? service.decentralizedModules?.includes(moduleKey) : true))
        .map((service) => (service.destination.kind === 'own-route' ? service.destination.href : ''))

    for (const moduleKey of [undefined, ...DECENTRALIZED_MODULES]) {
      const hrefs = stripFor(moduleKey)
      assert.ok(hrefs.length > 0, `the strip for ${moduleKey ?? 'the central view'} is not empty (so this test would notice a broken filter)`)
      assert.deepEqual(hrefs.filter((href) => href.startsWith('/platform-services/integration')), [], moduleKey ?? 'central')
    }
  })

  it('puts no item of the removed page in the launcher menu', () => {
    const items = PLATFORM_MENU_SECTION.columns.flatMap((column) => column.items)

    assert.ok(items.length > 0)
    assert.deepEqual(items.filter((service) => service.slug === 'integration' || service.name === 'Integrations').map((service) => service.id), [])
  })
})

describe('the page, its client and every reference to them are gone', () => {
  it('has no page folder, no API client and no redirect for the removed page', () => {
    assert.equal(has('app/platform-services/integration'), false, 'the page folder')
    assert.equal(has('app/platform-services/integration/page.tsx'), false, 'the page')
    assert.equal(has('lib/platform/integrations.ts'), false, 'the API client')
    assert.equal(has('app/integration/page.tsx'), false, 'the redirect to the page')
  })

  it('has no product source file that imports the client, calls the removed API or names the removed address', () => {
    const files = [...sourceFiles('app'), ...sourceFiles('components'), ...sourceFiles('hooks'), ...sourceFiles('lib'), ...sourceFiles('services'), ...sourceFiles('packages')]
    assert.ok(files.length > 500, `the scan sees the product (${files.length} files)`)

    const offences: string[] = []
    for (const file of files) {
      const source = read(file)
      if (/platform\/integrations['"/]/.test(source)) offences.push(`${file}: imports or calls platform/integrations`)
      if (/\/platform-services\/integration(?![\w-])/.test(source)) offences.push(`${file}: names /platform-services/integration`)
      if (/slug=["']integration["']/.test(source)) offences.push(`${file}: renders a shell for the slug integration`)
    }

    assert.deepEqual(offences, [])
  })

  it('tells nobody to look for the removed page: the three delivery help texts point at Communication > Accounts', () => {
    for (const file of ['components/shell/agent/send-report-dialog.tsx', 'components/domain/reports/report-mobile-send.tsx', 'lib/chat-actions/g2g/actions-report-send.ts']) {
      const source = read(file)

      assert.doesNotMatch(source, /Platform Services\s*(→|->|>)\s*Integrations?\b/, file)
      assert.match(source, /Platform Services → Communication → Accounts/, file)
    }
  })
})

describe('what the page only fronted stays', () => {
  it('keeps Communication, where the accounts are saved and tested now', () => {
    assert.ok(has('app/platform-services/communication/page.tsx'))
    assert.ok(PLATFORM_SERVICES.some((service) => service.slug === 'communication'))
    assert.ok(has('components/domain/communication/accounts-tab.tsx'))
  })

  it('keeps the legacy Integration redirects to Settings > Delivery, which never went through the removed page', () => {
    for (const slug of ['email-smtp', 'sms-gateway', 'whatsapp-api']) {
      assert.match(read(`app/integration/${slug}/page.tsx`), /redirect\('\/settings\?s=delivery'\)/, slug)
    }
  })

  it('keeps Task Management > Integrations and the LMS governance partners: different features with the same word in their name', () => {
    assert.ok(has('components/domain/task/tm-integrations.tsx'))
    assert.match(read('hooks/content-map-m6.ts'), /integrations/i)
    assert.ok(has('services/lms/governance.ts'))
    assert.match(read('services/lms/governance.ts'), /integrations/i)
  })
})
