import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { DeleteImpact, DeleteImpactState } from './library-delete-impact'

/**
 * The library delete dialog's "what depends on it" note, rendered for real (QF27). Shapes are the ones the server returns on dev, tenant 6.
 */

afterEach(disposeAll)

async function mount(state: DeleteImpactState, impact: DeleteImpact | null) {
  const k = await kit()
  const { LibraryDeleteNote } = await import('../../components/domain/competency/libraries/library-delete-note')
  await k.render(k.h(LibraryDeleteNote, { state, impact }))
  return { k, text: () => (k.bodyText() ?? '').replace(/\s+/g, ' ').trim() }
}

describe('library delete note', () => {
  it('a row a competency is built from: names it, says it cannot be deleted, and says what to do first', async () => {
    const { k, text } = await mount('idle', {
      total: 1, breakdown: [{ label: 'competency items', count: 1 }],
      blocking: { count: 1, competencies: [{ id: 443, name: 'Secure Software Engineering' }] },
    })
    assert.ok(k.one('[data-testid="delete-blocked"]'))
    assert.equal(text(), 'Used by 1 competency (Secure Software Engineering). It cannot be deleted while that competency uses it. Remove it from that competency first.')
    assert.doesNotMatch(text(), /keep their own row/, 'the "records keep their row" reassurance does not apply when the delete is refused')
  })

  it('records that only point at it: counted, with the reassurance and the basis, as before', async () => {
    const { k, text } = await mount('idle', {
      total: 3, breakdown: [{ label: 'job role mappings', count: 3 }], blocking: null,
      divergence: { by_text: 5, difference: 2, reason: 'Rows sharing this name resolve differently.' },
    })
    assert.ok(k.one('[data-testid="delete-used"]'))
    assert.match(text(), /3 records depend on it \(3 job role mappings\)\. Those records keep their own row and lose what they pointed at\./)
    assert.match(text(), /Counted by key\./)
    assert.match(text(), /Counting by name gives 5 — Rows sharing this name resolve differently\./)
  })

  it('nothing depends on it', async () => {
    const { text } = await mount('idle', { total: 0, breakdown: [], blocking: null })
    assert.equal(text(), 'Nothing depends on it.')
  })

  it('loading and a failed check say so, and a failed check is never "nothing depends on it"', async () => {
    assert.equal((await mount('loading', null)).text(), 'Checking what depends on it…')
    const failed = (await mount('error', null)).text()
    assert.match(failed, /could not be checked\. This is a connection problem, not a count of zero\./)
    assert.doesNotMatch(failed, /Nothing depends on it/)
  })
})
