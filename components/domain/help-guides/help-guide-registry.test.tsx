import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

import { DECENTRALIZED_MODULES, PLATFORM_SERVICES } from '../../../packages/platform-services-core/src/registry'
import { PLATFORM_MENU_SECTION } from '../../../packages/platform-services-core/src/sections'
import type { PlatformService } from '../../../packages/platform-services-core/src/types'
import { platformServiceIcon } from '../../../lib/platform/icons'

/**
 * Help guide in the registry, the nine-grid, the access answer, the module strip and the Document Library: the five places contract section 7 (items 1 and 4) says
 * must agree. The launcher rule is exercised for real (`isPlatformServiceVisible`); the others are pinned to their source, because a mounted strip needs the whole
 * shell and these are one-line facts that a later edit could quietly undo.
 */

const ROOT = path.resolve(__dirname, '..', '..', '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

const help = (): PlatformService => {
  const found = PLATFORM_SERVICES.find((service) => service.slug === 'help-guide')
  assert.ok(found, 'help-guide is in the registry')

  return found
}

type Access = Parameters<typeof import('../../../components/shell/gtg-platform-services-launcher').isPlatformServiceVisible>[1]
const NO_RIGHTS = { anyModule: false, processBuilder: false, documentLibrary: false, eventBus: false, audit: false, platformAdministration: false, whatsComing: false, helpGuide: false } as Access
const MENU_WITHOUT_SCREENS = () => ({ isRealScreen: false })

describe('Help guide in the registry', () => {
  it('is one service, an own route, in the platform column, with the module strips', () => {
    const service = help()

    assert.equal(PLATFORM_SERVICES.filter((candidate) => candidate.slug === 'help-guide').length, 1)
    assert.equal(service.id, 'platform.help-guide')
    assert.equal(service.name, 'Help guide')
    assert.equal(service.section, 'services')
    assert.deepEqual(service.destination, { kind: 'own-route', href: '/platform-services/help-guide' })
    assert.deepEqual([...(service.decentralizedModules ?? [])], [...DECENTRALIZED_MODULES])
    assert.ok(PLATFORM_MENU_SECTION.columns[0].items.some((candidate) => candidate.slug === 'help-guide'), 'the nine-grid lists it')
  })

  it('has a glyph the launcher and the strip can draw, and a purpose a person can read', () => {
    const service = help()

    assert.ok(platformServiceIcon('help-guide'), 'lib/platform/icons.tsx maps the slug')
    assert.match(service.purpose, /^[A-Z][^.!]*\.$/, 'one plain sentence')
    assert.doesNotMatch(service.purpose, /\b(cron|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity|api)\b/i)
  })
})

describe('the nine-grid tile', () => {
  it('is drawn for a person with the Help guide right and for nobody without it', async () => {
    const { isPlatformServiceVisible } = await import('../../../components/shell/gtg-platform-services-launcher')

    assert.equal(isPlatformServiceVisible(help(), { ...NO_RIGHTS, helpGuide: true }, MENU_WITHOUT_SCREENS), true)
    assert.equal(isPlatformServiceVisible(help(), NO_RIGHTS, MENU_WITHOUT_SCREENS), false)
    assert.equal(isPlatformServiceVisible(help(), { ...NO_RIGHTS, anyModule: true, documentLibrary: true, platformAdministration: true }, MENU_WITHOUT_SCREENS), false, 'no other right opens it')
  })
})

describe('the access answer', () => {
  it('carries a help_guide boolean from the service to the hook, false until the server says otherwise', () => {
    assert.match(read('services/platform/access.ts'), /help_guide: boolean/)
    assert.match(read('hooks/use-platform-services-access.ts'), /helpGuide: boolean/)
    assert.match(read('hooks/use-platform-services-access.ts'), /helpGuide: data\?\.help_guide \?\? false/)
  })
})

describe('the module strip', () => {
  it('opens the Help panel for Help guide away from its own page, and leaves it an ordinary tab on its own page', () => {
    const strip = read('components/shell/platform-services-subheader.tsx')

    assert.match(strip, /import \{ HelpGuidePill \} from '@\/components\/domain\/help-guides\/help-sheet'/)
    assert.match(strip, /service\.slug === 'help-guide' && pathname !== service\.destination\.href\) return <HelpGuidePill/)
  })
})

describe('the Document Library', () => {
  it('shows the read-only Help guides entry in the rail and passes the placement to the upload', () => {
    const view = read('components/domain/documents/document-library-view.tsx')

    assert.match(view, /<HelpGuidesRailItem \/>/)
    assert.match(view, /help: help \? placementToUploadFields\(help\) : undefined/)
  })

  it('offers the Help section in the upload dropzone only through the visibility rule, and blocks Upload while a module is not chosen', () => {
    const dropzone = read('components/domain/documents/document-upload-dropzone.tsx')

    assert.match(dropzone, /const helpVisible = placementFieldsVisible\(/)
    assert.match(dropzone, /\{helpVisible && <HelpPlacementSection/)
    assert.match(dropzone, /disabled=\{files\.length === 0 \|\| uploading \|\| helpIncomplete\}/)
    assert.match(dropzone, /helpVisible \? help : null/, 'a section that is not on screen is never sent')
  })

  it('adds a Help guide tab to the detail dialog only for a person who can place guides, on a PDF', () => {
    const dialog = read('components/domain/documents/document-detail-dialog.tsx')

    assert.match(dialog, /const showHelpTab = authoring\.canAuthor && isPdf/)
    assert.match(dialog, /showHelpTab \? \(\[\{ key: 'help', label: 'Help guide' \}\] as const\) : \[\]/)
    assert.match(dialog, /canManage=\{isOwner \|\| helpEditor\}/)
  })
})
