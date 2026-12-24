import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

/**
 * ONE PLACE FOR THE FIVE LEVEL WORDS (Master Setup slice 2 of the Capability scale, D18 and D33, 23 Dec 2026).
 *
 * The words of a level are the organisation's own, set on the Levels screen and read through `useProficiencyNames` (the default set - Awareness, Working Knowledge, Applied Expertise,
 * Advanced Practice, Strategic Leadership - until it rewords one). Three screens used to type a set of their own (Expert / Advanced / Proficient / Basic / Beginner on the Employee
 * Profile, Awareness / Basic / Intermediate / Advanced / Expert on the AI course sheet, "never above Advanced" on a task). This keeps them reading, not typing: it reads the source of
 * each, because a word that is typed again is a word that stays when the organisation rewords the level.
 *
 * Left alone on purpose, and not read here: the three-word skill progress of the LMS dashboard (a coarse band, not the scale), the complexity of a Knowledge item and the difficulty of a
 * simulation (other scales), and the prompts that define the scale for a model.
 */
const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the level words are read from one place', () => {
  it('the Employee Profile counts its levels with the words the organisation gave them', () => {
    const profile = source('../../components/domain/competency/cm-employee-profiles.tsx')

    for (const typed of ["'Expert (5)'", "'Advanced (4)'", "'Proficient (3)'", "'Basic (2)'", "'Beginner (1)'"]) {
      assert.ok(!profile.includes(typed), `${typed} is typed again`)
    }
    assert.match(profile, /`\$\{levelWords\[5\]\} \(5\)`/)
    assert.match(profile, /`\$\{levelWords\[1\]\} \(1\)`/)
  })

  it('the task form says the highest level a task can reach in the organisation\'s word, not in a typed one', () => {
    const rule = source('../task/competency-links.ts')
    const view = source('../../components/domain/task/task-evidence-links-view.tsx')
    const panel = source('../../components/domain/task/task-evidence-links-panel.tsx')

    assert.ok(!/never above Advanced/.test(rule), 'the sentence names no typed word')
    assert.match(rule, /never above \$\{highest\}/)
    assert.match(view, /ruleSentence\(view\.rule, props\.levelNames\)/)
    assert.match(view, /levelWord\(level, props\.levelNames\)/)
    assert.match(view, /levelWord\(link\.level, props\.levelNames\)/)
    assert.match(panel, /useProficiencyNames\(\)/)
    assert.match(panel, /levelNames=\{levelNames\}/)
  })

  it('the review console prints the word of a band from the server\'s label, through the one function that knows where the word ends', () => {
    const console = source('../../components/domain/competency/cm-assessment-console.tsx')

    assert.match(console, /bandWord\(bands\[String\(p\.proposed_rating\)\]\?\.label\)/)
    assert.ok(!/label\?\.split\(' - '\)\[0\]/.test(console), 'the first " - " is not where a word ends: the organisation may have written one in its own word')
  })
})
