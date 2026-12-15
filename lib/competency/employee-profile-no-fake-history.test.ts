import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/**
 * The per-skill "History" on Employee Profiles was invented: the server answered with two entries, both stamped with the CURRENT level, so it always drew a flat line
 * (EmployeeCompetencyProfileController::skillHistory; the real record is competency_rating_history, shown on the Progress tab). It is gone from the screen, and this keeps it gone.
 */
describe('Employee Profiles does not offer an invented history', () => {
  const source = readFileSync(new URL('../../components/domain/competency/cm-employee-profiles.tsx', import.meta.url), 'utf8')

  it('has no History action, no history dialog and no call for the invented timeline', () => {
    assert.ok(!/handleViewHistory/.test(source), 'no History handler')
    assert.ok(!/loadSkillHistory|skillHistory/.test(source), 'it never asks for the invented timeline')
    assert.ok(!/View history/i.test(source), 'no "View history" button in the details dialog')
    assert.ok(!/>History</.test(source), 'no History menu item')
  })
})
