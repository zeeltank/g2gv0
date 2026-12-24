#!/usr/bin/env node
/**
 * Assertions for `buildOfferDefaults` — the offer form's pre-fill.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 *
 * One behaviour here is invisible in a screenshot and wrong in the database:
 * `use-recruitment.ts` maps a null expected salary to the STRING '—' for
 * display, so seeding it blindly types an em dash into the salary field and
 * posts it as the offered salary. A reviewer looking at the form sees a dash and
 * assumes it means "empty".
 *
 * It runs THE REAL FUNCTION. This file used to hold a copy of it, and the copy
 * went stale (the real one seeds a plain number of whole rupees and counts the
 * joining date in the viewer's own calendar), so its last check failed while the
 * product was right. The source is TSX, so it needs the same loader the tests use:
 *
 *   node --import tsx scripts/offer-defaults.test.mjs
 *
 * The same behaviour is also pinned inside `npm test` by
 * lib/talent-recruitment-contract.test.ts; this script is the quick one to run on
 * its own.
 */

import assert from 'node:assert/strict'
import { buildOfferDefaults } from '../components/domain/talent/recruitment/recruitment-action-drawer.tsx'

const JOBS = [
  { id: '11', title: 'Cyber Risk Manager' },
  { id: '12', title: 'Front End Developer' },
]

let passed = 0
const check = (label, fn) => {
  try {
    fn()
    console.log(`  PASS  ${label}`)
    passed++
  } catch (error) {
    console.log(`  FAIL  ${label}\n        ${error.message}`)
    process.exitCode = 1
  }
}

console.log('buildOfferDefaults\n')

check('it is the real function, not a copy', () => {
  assert.equal(typeof buildOfferDefaults, 'function')
})

check('a stated expected salary is seeded as a plain number of rupees', () => {
  const out = buildOfferDefaults(
    { id: '5', jobId: '11', jobOpening: 'Cyber Risk Manager', expectedCtc: '12,00,000' }, JOBS)
  assert.equal(out.salary, '1200000')
})

check('a range or a sentence is not guessed at: it leaves the salary blank', () => {
  const out = buildOfferDefaults(
    { id: '5', jobId: '11', jobOpening: 'Cyber Risk Manager', expectedCtc: '₹80,000 - ₹100,000' }, JOBS)
  assert.equal(out.salary, '', `seeded ${JSON.stringify(out.salary)} from a range`)
})

check("the em-dash sentinel leaves salary BLANK, not '—'", () => {
  const out = buildOfferDefaults(
    { id: '5', jobId: '11', jobOpening: 'Cyber Risk Manager', expectedCtc: '—' }, JOBS)
  assert.equal(out.salary, '', `seeded ${JSON.stringify(out.salary)} instead of empty`)
})

check('a missing expected salary leaves it blank', () => {
  for (const value of [null, undefined, '']) {
    const out = buildOfferDefaults({ id: '5', jobId: '11', expectedCtc: value }, JOBS)
    assert.equal(out.salary, '', `expectedCtc=${JSON.stringify(value)} produced ${JSON.stringify(out.salary)}`)
  }
})

check('job_id comes from the candidate when the mapper supplied one', () => {
  const out = buildOfferDefaults({ id: '5', jobId: '12', jobOpening: 'Cyber Risk Manager' }, JOBS)
  assert.equal(out.job_id, '12', 'candidate.jobId must win over the title match')
})

check('job_id falls back to a title match when it did not', () => {
  const out = buildOfferDefaults({ id: '5', jobId: undefined, jobOpening: 'Front End Developer' }, JOBS)
  assert.equal(out.job_id, '12')
})

check('an unmatched job leaves job_id blank rather than guessing', () => {
  const out = buildOfferDefaults({ id: '5', jobId: undefined, jobOpening: 'Nonexistent Role' }, JOBS)
  assert.equal(out.job_id, '')
})

check('start_date is 28 days out, as plain YYYY-MM-DD in the viewer\'s own calendar', () => {
  // Local noon, so the answer is the same in every time zone.
  const out = buildOfferDefaults({ id: '5' }, JOBS, new Date(2026, 0, 1, 12, 0, 0))
  assert.equal(out.start_date, '2026-01-29')
  assert.match(out.start_date, /^\d{4}-\d{2}-\d{2}$/)
})

check('reportmanager is NOT pre-filled', () => {
  const out = buildOfferDefaults({ id: '5', jobId: '11' }, JOBS)
  assert.equal(out.reportmanager, undefined,
    'the requisition raiser is not the reporting manager - see the function docblock')
})

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`)
