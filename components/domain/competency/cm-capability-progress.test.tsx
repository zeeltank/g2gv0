import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '@/lib/scaffolds/dom-test-kit'
import { CapabilityProgressRowView } from './cm-capability-progress'
import type { CapabilityProgressRow } from '@/services/competency/capability-progress'

afterEach(disposeAll)

const row: CapabilityProgressRow = {
  competency_id: 444,
  competency_name: 'Software Testing and Quality',
  competency_code: null,
  required_proficiency: 3,
  is_mandatory: true,
  measured_level: 3.4,
  coverage: 1,
  state: 'met',
  changes: 2,
  last_changed_at: '2026-12-11 10:00:00',
  started_from: 2,
  task_evidence: { verified: 3, awaiting: 0, last_verified_at: '2026-12-11 09:00:00', line: '3 verified tasks' },
}

describe('capability report row', () => {
  it('shows prior/current/required levels and the evidence strength', async () => {
    const k = await kit()
    await k.render(k.h(CapabilityProgressRowView, { row }))
    assert.match(k.bodyText(), /Before 2/)
    assert.match(k.bodyText(), /Now 3\.40 \/ 3/)
    assert.match(k.bodyText(), /Gap reduced by 1/)
    assert.match(k.bodyText(), /3 verified tasks/)
    assert.match(k.bodyText(), /Met/)
  })
})
