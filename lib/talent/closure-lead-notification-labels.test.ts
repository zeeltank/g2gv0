import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/**
 * THE THREE NEW TALENT NOTICES HAVE PLAIN NAMES IN ACCOUNT > NOTIFICATIONS (closure run of 24 Dec 2026, the cold reviewer's finding CR1-6c).
 *
 * `UserPreferences::notifiableEvents()` hands every person the dispatcher's event keys; `components/settings/sections/notifications-section.tsx` titles each one from its
 * `EVENT_LABELS` map and falls back to the raw key ("Employee hired") for a key that is not listed. The hire notice and the two self-review notices are new, so they are listed,
 * each in a group that is also in GROUP_ORDER (a group missing from that list would sort after "Other").
 */
const source = readFileSync(new URL('../../components/settings/sections/notifications-section.tsx', import.meta.url), 'utf8')
const labels = source.slice(source.indexOf('const EVENT_LABELS'), source.indexOf('const GROUP_ORDER'))
const order = source.slice(source.indexOf('const GROUP_ORDER'), source.indexOf('function groupEvents'))

describe('Account > Notifications for the Talent events', () => {
  for (const key of ['employee.hired', 'performance.self_review_sent', 'performance.self_review_passed_on']) {
    it(`names ${key} in plain words and puts it in a known group`, () => {
      const entry = new RegExp(`'${key.replace('.', '\\.')}': \\{\\s*label: '([^']+)',\\s*blurb: '([^']+)',\\s*group: '([^']+)',`).exec(labels)
      assert.ok(entry, `${key} has a label, a blurb and a group`)
      assert.ok(!entry[1].includes('_') && !entry[1].includes('.'), 'the label is a sentence, not a key')
      assert.ok(order.includes(`'${entry[3]}'`), `the group ${entry[3]} is in GROUP_ORDER`)
    })
  }
})
