import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { codeOf, designBreaches } from './my-test-kit'

/**
 * The owner's design rules for "My performance" and "My compensation" (compact and human; no uppercase tracked labels, no icon tiles, no gradients, no browser dialogs, no
 * raw ids, a visible focus ring), as a gate over the files the screen is made of. See designBreaches() for the list. The behaviour is pinned in my-performance-screen.test.tsx.
 */

const FILES = [
  'components/domain/talent/performance/my-performance.tsx',
  'components/domain/talent/my-parts.tsx',
  'hooks/use-my-performance.ts',
  'hooks/use-my-load.ts',
  'lib/talent/my-format.ts',
  'lib/talent/my-pay.ts',
]

describe('My performance and My compensation: the files they are made of', () => {
  it('are found and are not empty: the gate must not pass because it looked at nothing', () => {
    for (const file of FILES) assert.ok(codeOf(file).length > 500, file)
  })

  it('keep to the owner\'s design rules', () => {
    assert.deepEqual(designBreaches(FILES), [])
  })

  it('draw no icon-in-a-tile card and no KPI tile', () => {
    const source = codeOf('components/domain/talent/performance/my-performance.tsx')
    assert.ok(!/from 'lucide-react'/.test(source), 'no icon library is imported by this screen')
    assert.ok(!/KpiCard|KPI|SummaryStrip/.test(source))
  })

  it('never reach for the management centre\'s tabs, the nine-box or calibration', () => {
    const source = codeOf('components/domain/talent/performance/my-performance.tsx') + codeOf('hooks/use-my-performance.ts')
    assert.ok(!/performance-tabs|performance-sidebar|nine-box-grid|NineBoxGrid|getOverview|getFilters|getCycles|getTimeline|getTeamComparison|getCalibration|closeCycle|launchCycle|advanceReview|bulkReviews/.test(source), 'only what an employee may read')
  })
})
