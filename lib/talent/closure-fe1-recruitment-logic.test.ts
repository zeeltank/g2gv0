/**
 * RECRUITMENT AND THE TALENT SERVICES: THE SMALL RULES (24 Dec 2026, closure track FE-1: T-A38, T-A28, T-A26, T-A39, T-A33, T-A32, T-A15).
 *
 * No screen is mounted here. The rules that need a screen are in closure-fe1-recruitment-screen.test.tsx, closure-fe1-application-form.test.tsx,
 * closure-fe1-job-form.test.tsx and closure-fe1-interview-tools.test.tsx; these are the ones that are a function, or a sentence in a source file that must not come
 * back (the scans read the code without its comments, because a comment may name what the rule forbids).
 */
process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it } from 'node:test'
import { CREATE_STATUS_OPTIONS } from '@/components/domain/talent/recruitment/job-posting-form'
import { applicationNotice, startOnboardingHref, toDateKey } from '@/components/domain/talent/recruitment/recruitment-format'
import { POSTING_STATUS_OPTIONS } from '@/lib/recruitment-vocabulary'

const ROOT = join(__dirname, '..', '..')

/** A source file without its comments. */
function code(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

function sourcesUnder(folder: string, found: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, folder))) {
    const path = join(folder, name)
    if (statSync(join(ROOT, path)).isDirectory()) sourcesUnder(path, found)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) found.push(path.split('\\').join('/'))
  }
  return found
}

describe('"today" is the viewer\'s own day', () => {
  it('toDateKey gives the 25th for a moment that is the 25th in India and still the 24th in UTC', () => {
    const moment = new Date('2026-12-24T20:00:00Z')
    assert.equal(moment.toISOString().slice(0, 10), '2026-12-24')
    assert.equal(toDateKey(moment), '2026-12-25')
  })

  it('neither the calendar nor the application form writes a day through toISOString()', () => {
    for (const file of ['components/domain/talent/recruitment/recruitment-center.tsx', 'components/domain/talent/recruitment/candidate-application-form.tsx']) {
      assert.ok(!/toISOString\s*\(/.test(code(file)), `${file} reads a day through toISOString()`)
    }
  })
})

describe('the Talent services do not name the back end in a sentence a person reads', () => {
  const services = sourcesUnder('services/talent').filter((path) => path.split('/').length === 3)

  it('no error message in services/talent says "Laravel"', () => {
    assert.ok(services.length > 8, `the scan found the services (${services.length})`)
    const breaches: string[] = []
    for (const file of services) {
      for (const match of code(file).matchAll(/new Error\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        if (/laravel/i.test(match[2])) breaches.push(`${relative(ROOT, join(ROOT, file))}: ${match[2]}`)
      }
    }
    assert.deepEqual(breaches, [])
  })

  it('the dashboard, hiring-team and mobility services say what the recruitment service says when the session has gone', () => {
    for (const file of ['services/talent/dashboard.ts', 'services/talent/hiring-team.ts', 'services/talent/mobility.ts', 'services/talent/recruitment.ts']) {
      assert.ok(code(file).includes("'Your session has expired. Please sign in again.'"), `${file} has the shared sentence`)
    }
  })
})

describe('no browser alert is left in the Talent screens', () => {
  it('no window.alert() or alert() call in components/domain/talent or app/careers', () => {
    const breaches = [...sourcesUnder('components/domain/talent'), ...sourcesUnder('app/careers')]
      .filter((file) => /\b(?:window\.)?alert\s*\(/.test(code(file)))
    assert.deepEqual(breaches, [])
  })
})

describe('what a saved application tells the person', () => {
  it('says "Saved. The automatic screening did not run." when it did not, says the screening is going while it is, and adds nothing when it worked', () => {
    assert.equal(applicationNotice('The application for Teacher was saved.', 'failed'), 'Saved. The automatic screening did not run.')
    assert.equal(applicationNotice('The application for Teacher was saved.', 'ran'), 'The application for Teacher was saved.')
    assert.match(applicationNotice('The application for Teacher was saved.', 'running'), /^The application for Teacher was saved\. .*screened automatically/)
  })
})

describe('"Start onboarding" on an accepted offer', () => {
  it('opens the Onboarding screen with the offer in the address', () => {
    assert.equal(startOnboardingHref('/module/talent-management/onboarding', 12), '/module/talent-management/onboarding?offerId=12')
    assert.equal(startOnboardingHref('/module/talent-management/onboarding', 'a b&c'), '/module/talent-management/onboarding?offerId=a%20b%26c')
  })

  it('is not offered when the menu has no Onboarding row: the menu answers with the dashboard then', () => {
    assert.equal(startOnboardingHref('/dashboard', 12), null)
    assert.equal(startOnboardingHref('', 12), null)
    assert.equal(startOnboardingHref(null, 12), null)
    assert.equal(startOnboardingHref(undefined, 12), null)
  })

  it('is wired through that rule in the offers table, and never builds its own address from resolveAccessLink on click', () => {
    const source = code('components/domain/talent/recruitment/recruitment-center.tsx')
    const line = source.split('\n').find((text) => text.includes('Start onboarding</DropdownMenuItem>'))
    assert.ok(line, 'the item is in the offers table')
    assert.ok(line.includes('canStartOnboarding && startOnboardingHref(onboardingPath, offer.id) && <DropdownMenuItem'), 'it is shown only when the rule gives an address')
    assert.ok(!line.includes('resolveAccessLink('), 'and the click does not resolve the address by itself')
  })
})

describe('a NEW job posting can be saved as a draft', () => {
  it('offers Draft (not published), Active and Inactive, in that order, with the values the server accepts', () => {
    assert.deepEqual(CREATE_STATUS_OPTIONS.map((option) => [option.value, option.label]), [
      ['draft', 'Draft, not published'],
      ['active', 'Active'],
      ['inactive', 'Inactive'],
    ])
  })

  it('leaves the edit form\'s four statuses, and the vocabulary\'s own short word for a draft, as they were', () => {
    assert.deepEqual(POSTING_STATUS_OPTIONS.map((option) => [option.value, option.label]), [
      ['draft', 'Draft'], ['active', 'Active'], ['inactive', 'Inactive'], ['closed', 'Closed'],
    ])
  })
})
