import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { recordDestination, recordHref } from './approval-record-link'

/**
 * The "Open record" button in the approval queue went to `/module/m2/<screen>/<screen>`, a path that is not in the menu (FO10; audit point #12, 5 Dec 2026). The route of a screen is
 * built from menu-row ids that differ between deployments, so the only safe way is the access link resolved through the sidebar (`resolveAccessLink`), the way the Command Center does.
 *
 * Pinned: each kind of queue row goes to the screen that holds it; a person whose profile cannot see that screen gets no button at all (resolveAccessLink answers '/dashboard' then, and a
 * button that lands on the home page looks broken); the dead path is gone from the screen's source.
 */

const COMPETENCY = { source: 'approval', subject_type: 'competency', subject_id: 12, subject_name: 'Secure Software Engineering' } as const
const FRAMEWORK = { source: 'approval', subject_type: 'framework', subject_id: 3, subject_name: 'Engineering Framework' } as const
const MAPPING = { source: 'mapping-review', subject_type: 'role-mapping', subject_id: 9, subject_name: 'Full Stack Developer' } as const

describe('where a queue row\'s button goes', () => {
  it('sends a competency to the Competency Library with its id and name, a framework to its tab, a role-mapping review to the review tab', () => {
    const competency = recordDestination(COMPETENCY)
    assert.equal(competency?.accessLink, '/module/capability-intelligence/competency-library')
    assert.equal(competency?.query, '?competency_id=12&competency=Secure+Software+Engineering')
    assert.equal(competency?.label, 'Open in Competency Library')

    const framework = recordDestination(FRAMEWORK)
    assert.equal(framework?.accessLink, '/module/capability-intelligence/competency-framework')
    assert.equal(framework?.query, '?tab=framework')

    const mapping = recordDestination(MAPPING)
    assert.equal(mapping?.accessLink, '/module/capability-intelligence/competency-framework')
    assert.equal(mapping?.query, '?tab=workflow')
    assert.equal(mapping?.label, 'Review in Role Mapping')

    assert.equal(recordDestination({ source: 'approval', subject_type: 'something-else' as never, subject_id: 1, subject_name: null }), null, 'a kind it does not know has no button')
  })

  it('builds the real path through the resolver, and gives no button when the profile cannot see the screen', () => {
    const resolve = (link: string) => (link.endsWith('competency-library') ? '/module/12/34/56' : link.endsWith('competency-framework') ? '/dashboard' : '')

    assert.equal(recordHref(recordDestination(COMPETENCY), resolve), '/module/12/34/56?competency_id=12&competency=Secure+Software+Engineering')
    assert.equal(recordHref(recordDestination(FRAMEWORK), resolve), null, "'/dashboard' means \"cannot see it\": no button")
    assert.equal(recordHref(recordDestination(MAPPING), () => ''), null, 'an empty answer is no path')
    assert.equal(recordHref(null, resolve), null)
  })

  it('and the screen no longer builds the dead path, and uses these helpers, the reject dialog and the panel', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'components/domain/competency/audit/approval-queue.tsx'), 'utf8').replace(/\r\n/g, '\n')
    assert.ok(!src.includes('/module/m2/'), 'the dead path is gone')
    for (const wired of ['recordHref(', 'recordDestination(', '<ApprovalRejectDialog', '<ApprovalGatePanel', 'useApprovalGate(', 'resolveAccessLink']) {
      assert.ok(src.includes(wired), `the queue uses ${wired}`)
    }
    assert.ok(!src.includes('Reason (optional)'), 'the reason is no longer optional')
  })
})
