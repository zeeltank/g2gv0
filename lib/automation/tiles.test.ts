import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { eventsProject, heldDocumentsPurge, heldLeaveEscalate, narrowedPayload, readinessRecompute, schedulerPayload, scheduledTask } from './jobs-fixtures'
import { jobTiles, workflowTiles, type Tile } from './tiles'

/** The words a person who has never seen the scheduler should not meet (the same idea as the banned lists of the screen tests). */
const BANNED = ['cron', 'UTC', 'tick', 'heartbeat', 'ledger', 'registry', 'payload', 'webhook', 'tenant', 'trigger', 'scope']

const words = (tiles: Tile[]) => tiles.flatMap((t) => [t.label, t.value, t.hint ?? ''])
const byId = (tiles: Tile[], id: string) => tiles.find((t) => t.id === id)!

describe('workflowTiles', () => {
  it('shows the three counts with their words, and only "Paused" asks for a look', () => {
    const tiles = workflowTiles({ on: 3, paused: 1, draft: 0 })
    assert.deepEqual(tiles.map((t) => t.label), ['Switched on', 'Paused', 'Drafts'])
    assert.deepEqual(tiles.map((t) => t.value), ['3', '1', '0'])
    assert.deepEqual(tiles.map((t) => t.tone), ['neutral', 'warning', 'neutral'])
    assert.equal(byId(tiles, 'on').hint, 'Doing their work by themselves')
    assert.equal(byId(tiles, 'paused').hint, 'Not running for now')
    assert.equal(byId(tiles, 'draft').hint, 'None')
  })

  it('says so when nothing is switched on yet, instead of leaving a bare zero', () => {
    const tiles = workflowTiles({ on: 0, paused: 0, draft: 2 })
    assert.equal(byId(tiles, 'on').hint, 'Nothing runs by itself yet')
    assert.equal(byId(tiles, 'paused').tone, 'neutral')
    assert.equal(byId(tiles, 'draft').hint, 'Not switched on yet')
  })

  it('a figure that could not be read is a dash with a sentence, never a zero and never a warning', () => {
    const tiles = workflowTiles({ on: null, paused: null, draft: null })
    assert.deepEqual(tiles.map((t) => t.value), ['–', '–', '–'])
    assert.ok(tiles.every((t) => t.hint === 'Could not be counted just now'))
    assert.ok(tiles.every((t) => t.tone === 'neutral'), 'a count nobody has read must not look like a problem')
  })

  it('formats a large count with a separator', () => {
    assert.equal(byId(workflowTiles({ on: 1204, paused: 0, draft: 0 }), 'on').value, '1,204')
  })

  it('uses no word a person who has never seen the scheduler should meet', () => {
    for (const counts of [{ on: 3, paused: 1, draft: 2 }, { on: 0, paused: 0, draft: 0 }, { on: null, paused: null, draft: null }]) {
      const text = words(workflowTiles(counts)).join(' ')
      for (const word of BANNED) assert.ok(!new RegExp(`\\b${word}\\b`, 'i').test(text), `"${word}" found in: ${text}`)
    }
  })
})

describe('jobTiles', () => {
  const LEAVE = scheduledTask()
  const HELD = heldLeaveEscalate()
  const FAILED = readinessRecompute({ last_run_status: 'failed' })
  const ESTATE = eventsProject()

  it('counts the jobs, the ones switched on, the ones held or off, and the ones whose last run failed', () => {
    const tiles = jobTiles(schedulerPayload([LEAVE, HELD, FAILED, ESTATE]))
    assert.deepEqual(tiles.map((t) => t.label), ['Jobs', 'Switched on', 'Held or off', 'Failed last run'])
    assert.deepEqual(tiles.map((t) => t.value), ['4', '3', '1', '1'])
    assert.deepEqual(tiles.map((t) => t.tone), ['neutral', 'neutral', 'warning', 'bad'])
    assert.equal(byId(tiles, 'held').hint, 'Held until the server person releases them')
    assert.equal(byId(tiles, 'failed').hint, 'Look at these first')
  })

  it('draws a dash, never a zero, for what the server cannot know: no failed-run count when it keeps no record of runs, no held count from a server that does not report holds', () => {
    const noRecord = jobTiles(schedulerPayload([LEAVE, ESTATE], { ledger_installed: false }))
    assert.equal(byId(noRecord, 'failed').value, '–')
    assert.equal(byId(noRecord, 'failed').hint, 'Last runs are not recorded yet')
    assert.equal(byId(noRecord, 'failed').tone, 'neutral', 'a count nobody has read must not look like a problem')
    assert.equal(byId(noRecord, 'jobs').value, '2', 'the rest of the row is unaffected')

    // A server that reports no holds at all: no `held` in the summary and none on any row.
    const plain = (task: ReturnType<typeof scheduledTask>) => { const { held: _held, ...rest } = task; return rest as typeof task }
    const base = schedulerPayload([plain(LEAVE), plain(ESTATE)])
    const { held: _drop, ...summaryWithoutHeld } = base.summary
    const old = jobTiles({ ...base, summary: summaryWithoutHeld })
    assert.equal(byId(old, 'held').value, '–')
    assert.equal(byId(old, 'held').hint, 'Held jobs are not reported by this server')
    const oldAndOff = jobTiles({ ...base, summary: summaryWithoutHeld, tasks: [plain(LEAVE), { ...plain(scheduledTask({ key: 'a:b' })), disabled_here: true }] })
    assert.equal(byId(oldAndOff, 'held').value, '1', 'what IS known (one switched off) is still said')
    assert.ok(byId(oldAndOff, 'held').hint!.includes('held jobs are not reported'))
  })

  it('is calm when everything is switched on and nothing failed', () => {
    const tiles = jobTiles(schedulerPayload([LEAVE, ESTATE]))
    assert.deepEqual(tiles.map((t) => t.value), ['2', '2', '0', '0'])
    assert.ok(tiles.every((t) => t.tone === 'neutral'))
    assert.equal(byId(tiles, 'held').hint, 'None')
    assert.equal(byId(tiles, 'failed').hint, 'None')
  })

  it('names a job switched off for this organisation, and counts a held job that is also switched off once', () => {
    const off = scheduledTask({ key: 'a:b', disabled_here: true })
    const both = heldDocumentsPurge({ disabled_here: true })
    const alone = jobTiles(schedulerPayload([LEAVE, off]))
    assert.equal(byId(alone, 'held').value, '1')
    assert.equal(byId(alone, 'held').hint, 'Switched off for your organisation')

    const overlap = jobTiles(schedulerPayload([LEAVE, both]))
    assert.equal(byId(overlap, 'held').value, '1', 'one job, one count')
    assert.equal(byId(overlap, 'held').hint, 'Held, or switched off for your organisation')

    const apart = jobTiles(schedulerPayload([LEAVE, HELD, off]))
    assert.equal(byId(apart, 'held').value, '2')
    assert.equal(byId(apart, 'held').hint, '1 held, 1 off for you')
  })

  it('reads the held jobs from the rows when the list is narrowed to one module and the server sends no count', () => {
    const tiles = jobTiles(narrowedPayload([LEAVE, HELD]))
    assert.equal(byId(tiles, 'held').value, '1')
    assert.equal(byId(tiles, 'on').value, '1')
  })

  it('uses no word a person who has never seen the scheduler should meet', () => {
    for (const payload of [schedulerPayload([LEAVE, HELD, FAILED, ESTATE]), schedulerPayload([LEAVE]), schedulerPayload([])]) {
      const text = words(jobTiles(payload)).join(' ')
      for (const word of BANNED) assert.ok(!new RegExp(`\\b${word}\\b`, 'i').test(text), `"${word}" found in: ${text}`)
    }
  })

  it('an empty list is four zeros, not an error', () => {
    assert.deepEqual(jobTiles(schedulerPayload([])).map((t) => t.value), ['0', '0', '0', '0'])
  })
})
