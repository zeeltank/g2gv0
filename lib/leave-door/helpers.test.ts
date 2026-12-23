import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { areaListed, managedRefusal, plainMessage, LEAVE_POLICY_AREA, LEAVE_POLICY_TAB } from '../master-setup/leave-door'
import { ENGINE_NOT_ON, engineStateOf, getLeaveEngineState } from '../../services/hrms/leave-engine-state'
import { COPY } from '../../components/domain/master-setup/copy'
import { bannedIn, sentencesOf } from '../master-setup/vocabulary'

/** The pure parts of the door between the old leave screens and "Leave policy": what the server's answer means, and which sentence a refusal gets. */

describe('what the leave API says about the leave policy', () => {
  it('reads engine.on as on, with the day it started from', () => {
    assert.deepEqual(engineStateOf({ status: 1, year: 2026, engine: { on: true, from: '2027-04-01' }, data: [] }), { on: true, from: '2027-04-01' })
    assert.deepEqual(engineStateOf({ engine: { on: true, from: null } }), { on: true, from: null })
    assert.deepEqual(engineStateOf({ engine: { on: true } }), { on: true, from: null })
  })

  it('reads engine.on false as not on, and drops a day that belongs to no policy', () => {
    assert.deepEqual(engineStateOf({ engine: { on: false, from: null } }), ENGINE_NOT_ON)
    assert.deepEqual(engineStateOf({ engine: { on: false, from: '2027-04-01' } }), ENGINE_NOT_ON)
  })

  it('reads anything else as not on: an older server, a body that is not an answer, a value that is not true', () => {
    for (const body of [undefined, null, 'x', 4, [], {}, { data: [] }, { engine: null }, { engine: 'on' }, { engine: {} }, { engine: { on: 'true' } }, { engine: { on: 1 } }]) {
      assert.deepEqual(engineStateOf(body), ENGINE_NOT_ON, JSON.stringify(body))
    }
  })

  it('cannot ask without a signed-in session: a read that fails is "not on", decided by the hook', async () => {
    await assert.rejects(() => getLeaveEngineState(), /Sign in/)
  })
})

describe('which people are offered the Leave policy tab', () => {
  it('names the area the tab shows and the address that opens it', () => {
    assert.equal(LEAVE_POLICY_AREA, 'leave.policy')
    assert.equal(LEAVE_POLICY_TAB, 'leave-policy')
  })

  it('is true only when the list names the area', () => {
    assert.equal(areaListed({ areas: [{ key: 'leave.policy' } as never] }, LEAVE_POLICY_AREA), true)
    assert.equal(areaListed({ areas: [{ key: 'talent.probation' } as never] }, LEAVE_POLICY_AREA), false)
    assert.equal(areaListed({ areas: [] }, LEAVE_POLICY_AREA), false)
    assert.equal(areaListed(null, LEAVE_POLICY_AREA), false)
    assert.equal(areaListed(undefined, LEAVE_POLICY_AREA), false)
    assert.equal(areaListed({ areas: undefined as never }, LEAVE_POLICY_AREA), false)
  })
})

describe('the sentence of a refused save', () => {
  const refused = (status: number, message: string) => Object.assign(new Error(message), { status })

  it('is the server’s own sentence for a 409', () => {
    assert.equal(managedRefusal(refused(409, 'Leave days are set in Master Setup > Leave policy while it is on.')), 'Leave days are set in Master Setup > Leave policy while it is on.')
  })

  it('is ours when the 409 came with no sentence, or only a status', () => {
    assert.equal(managedRefusal(refused(409, '')), COPY.managedWhileOn)
    assert.equal(managedRefusal(refused(409, '   ')), COPY.managedWhileOn)
    assert.equal(managedRefusal(refused(409, 'API Error: 409 Conflict')), COPY.managedWhileOn)
  })

  it('is nothing for any other failure, so another refusal keeps its own handling', () => {
    assert.equal(managedRefusal(refused(422, 'The name is taken.')), null)
    assert.equal(managedRefusal(refused(500, 'x')), null)
    assert.equal(managedRefusal(new Error('x')), null)
    assert.equal(managedRefusal(null), null)
    assert.equal(managedRefusal(undefined), null)
    assert.equal(managedRefusal('409'), null)
  })
})

describe('the error line a tab shows', () => {
  it('turns the bare status of a refused save into our sentence, and leaves every other message alone', () => {
    assert.equal(plainMessage('API Error: 409'), COPY.managedWhileOn)
    assert.equal(plainMessage('  API Error: 409 Conflict '), COPY.managedWhileOn)
    assert.equal(plainMessage('API Error: 4090'), 'API Error: 4090', 'only the status 409')
    assert.equal(plainMessage('API Error: 500'), 'API Error: 500')
    assert.equal(plainMessage('Leave days are set in Master Setup > Leave policy while it is on.'), 'Leave days are set in Master Setup > Leave policy while it is on.')
    assert.equal(plainMessage(null), null)
  })
})

describe('the words the door adds', () => {
  it('are plain, short and free of the maker’s vocabulary', () => {
    const words = [COPY.leavePolicyTab, COPY.managedInPolicy, COPY.managedWhileOn, COPY.openLeavePolicy]
    assert.deepEqual(words, ['Leave policy', 'Set in Leave policy', 'Leave days are set in Leave policy while it is on.', 'Open Leave policy'])
    for (const word of words) assert.deepEqual(bannedIn(word), [], word)
    assert.ok(sentencesOf(COPY).includes(COPY.managedInPolicy), 'the guard sees the new words')
    assert.ok(!COPY.managedInPolicy.endsWith('.') && !COPY.openLeavePolicy.endsWith('.') && !COPY.leavePolicyTab.endsWith('.'), 'a short label has no full stop')
  })
})
