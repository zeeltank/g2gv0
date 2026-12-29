import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { REMEMBER_PREFIX, readRemembered, rememberKey, writeRemembered } from './composer-storage'

const memory = (initial: Record<string, string> = {}) => {
  const values = { ...initial }
  return { getItem: (key: string) => values[key] ?? null, setItem: (key: string, value: string) => { values[key] = value }, values }
}

describe('remembering the last accounts', () => {
  it('keeps one choice per organisation and per person', () => {
    assert.equal(rememberKey({ subInstituteId: '6', userId: '41' }), `${REMEMBER_PREFIX}6:41`)
    assert.notEqual(rememberKey({ subInstituteId: '6', userId: '41' }), rememberKey({ subInstituteId: '6', userId: '42' }))
    assert.notEqual(rememberKey({ subInstituteId: '6', userId: '41' }), rememberKey({ subInstituteId: '7', userId: '41' }))
  })

  it('writes and reads back', () => {
    const storage = memory()
    writeRemembered(storage, 'k', [3, 1])
    assert.deepEqual(readRemembered(storage, 'k'), [3, 1])
  })

  it('reads nothing sensible as nothing', () => {
    assert.deepEqual(readRemembered(null, 'k'), [])
    assert.deepEqual(readRemembered(memory(), 'k'), [])
    assert.deepEqual(readRemembered(memory({ k: 'not json' }), 'k'), [])
    assert.deepEqual(readRemembered(memory({ k: '{"a":1}' }), 'k'), [])
    assert.deepEqual(readRemembered(memory({ k: '[1,"2",-3,4.5,0,5]' }), 'k'), [1, 5])
  })

  it('survives a storage that throws', () => {
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    assert.deepEqual(readRemembered(blocked, 'k'), [])
    assert.doesNotThrow(() => writeRemembered(blocked, 'k', [1]))
    assert.doesNotThrow(() => writeRemembered(null, 'k', [1]))
  })
})
