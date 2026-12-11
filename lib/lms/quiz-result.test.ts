import test from 'node:test'
import assert from 'node:assert/strict'

import { pendingRatingCount } from './quiz-result'

test('uses the server pending count instead of confusing applied competencies with proposal rows', () => {
  assert.equal(pendingRatingCount({ ratings_proposed: 4, ratings_applied: 1, ratings_pending: 0 }), 0)
  assert.equal(pendingRatingCount({ ratings_proposed: 4, ratings_applied: 1, ratings_pending: 1 }), 1)
})
