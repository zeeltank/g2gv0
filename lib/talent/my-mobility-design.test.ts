import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { codeOf, designBreaches } from './my-test-kit'

/**
 * The owner's design rules for "Internal jobs" (compact and human; no uppercase tracked labels, no icon tiles, no gradients, no browser dialogs, no raw ids, a visible focus
 * ring), as a gate over the files the screen is made of. See designBreaches() for the list. The behaviour is pinned in my-mobility-screen.test.tsx.
 */

const FILES = [
  'components/domain/talent/mobility-succession/my-internal-jobs.tsx',
  'components/domain/talent/my-parts.tsx',
  'hooks/use-my-mobility.ts',
  'hooks/use-my-load.ts',
  'lib/talent/my-format.ts',
]

describe('Internal jobs: the files it is made of', () => {
  it('are found and are not empty: the gate must not pass because it looked at nothing', () => {
    for (const file of FILES) assert.ok(codeOf(file).length > 500, file)
  })

  it('keep to the owner\'s design rules', () => {
    assert.deepEqual(designBreaches(FILES), [])
  })

  it('draw no icon-in-a-tile card and no icon at all that a word does not already say', () => {
    const source = codeOf('components/domain/talent/mobility-succession/my-internal-jobs.tsx') + codeOf('components/domain/talent/my-parts.tsx')
    assert.ok(!/from 'lucide-react'/.test(source), 'no icon library is imported by this screen')
  })

  it('use the product\'s Textarea, Label, Sheet and Button and the shared filter row (its Select and search box), and not a native date box', () => {
    const source = codeOf('components/domain/talent/mobility-succession/my-internal-jobs.tsx')
    for (const name of ['DashboardFilters', 'Textarea', 'Label', 'Sheet', 'Button']) assert.ok(source.includes(`<${name}`), `${name} is used`)
    assert.ok(!/<input\b|<select\b|<textarea\b/.test(source), 'no hand-made form controls')
  })
})
