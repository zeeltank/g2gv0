import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AutomationScheduleState, SettingsDoc } from '@/lib/platform/automations'
import { minutesWords, settingsLines } from './settings-words'

const SETTINGS: SettingsDoc = { retries: 2, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, pause_after_failures: 5 }
const schedule = (over: Partial<AutomationScheduleState> = {}): AutomationScheduleState => ({
  next_fire_at: null, last_fire_at: null, fired_count: 0, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, finished: false, ...over,
})
const texts = (lines: Array<{ label: string; text: string }>) => Object.fromEntries(lines.map((l) => [l.label, l.text]))

describe('minutes in words', () => {
  it('writes minutes, hours, and both', () => {
    assert.equal(minutesWords(30), '30 minutes')
    assert.equal(minutesWords(1), '1 minute')
    assert.equal(minutesWords(60), '1 hour')
    assert.equal(minutesWords(90), '1 hour 30 minutes')
    assert.equal(minutesWords(1440), '24 hours')
    assert.equal(minutesWords(0), '0 minutes')
  })
})

describe('the settings of a scheduled workflow, as sentences', () => {
  const said = texts(settingsLines(SETTINGS, schedule(), 'schedule'))

  it('says what happens when the last run is still going', () => {
    assert.equal(said['If the last run is still going'], 'If the last run is still going when the next one is due, the next one is skipped.')
  })

  it('says what happens to a missed time, with how late it may still run', () => {
    assert.equal(
      said['If a time was missed'],
      'If the clock was off when it was due, it runs once when the clock is back, as long as that is within 1 hour. After that it is noted as missed.',
    )
  })

  it('says what happens when a step fails and when the workflow keeps failing', () => {
    assert.equal(said['If a step fails'], 'A step that fails for a reason that may pass is tried again, up to 2 more times.')
    assert.equal(said['If it keeps failing'], 'It pauses itself after 5 failed runs in a row.')
  })

  it('uses no setting name, no code word and no engine word', () => {
    const all = Object.values(said).join(' ')
    for (const banned of ['overlap', 'misfire', 'fire_once', 'queue_one', 'catch_up', 'retries', 'cron', 'UTC', 'tick', 'lease', 'claim', 'dedupe']) {
      assert.ok(!all.toLowerCase().includes(banned.toLowerCase()), banned)
    }
  })
})

describe('each choice, said', () => {
  it('says the three overlap choices', () => {
    assert.ok(texts(settingsLines(SETTINGS, schedule({ overlap: 'queue_one' }), 'schedule'))['If the last run is still going'].includes('waits its turn. Only one waits.'))
    assert.ok(texts(settingsLines(SETTINGS, schedule({ overlap: 'allow' }), 'schedule'))['If the last run is still going'].startsWith('The next run starts even if'))
  })

  it('says the three missed-time choices, and a grace of nothing as "not run late"', () => {
    assert.equal(texts(settingsLines(SETTINGS, schedule({ misfire: 'skip' }), 'schedule'))['If a time was missed'], 'If the clock was off when it was due, it is noted as missed and not run late.')
    assert.ok(texts(settingsLines(SETTINGS, schedule({ misfire: 'catch_up' }), 'schedule'))['If a time was missed'].includes('made up one by one, up to 24 of them'))
    assert.equal(texts(settingsLines(SETTINGS, schedule({ misfire: 'fire_once', misfire_grace_min: 0 }), 'schedule'))['If a time was missed'], 'If the clock was off when it was due, it is noted as missed and not run late.')
  })

  it('says a step that fails is not tried again for 0 retries, and that it never pauses itself for 0', () => {
    const said = texts(settingsLines({ ...SETTINGS, retries: 0, pause_after_failures: 0 }, schedule(), 'schedule'))
    assert.equal(said['If a step fails'], 'A step that fails is not tried again.')
    assert.equal(said['If it keeps failing'], 'It never pauses itself.')
    assert.ok(texts(settingsLines({ ...SETTINGS, retries: 1 }, schedule(), 'schedule'))['If a step fails'].endsWith('up to 1 more time.'))
  })
})

describe('what is left out', () => {
  it('leaves out the overlap and missed-time sentences for a workflow that does not start on a schedule', () => {
    for (const trigger of ['manual', 'event'] as const) {
      const labels = settingsLines(SETTINGS, null, trigger).map((l) => l.label)
      assert.deepEqual(labels, ['If a step fails', 'If it keeps failing'], trigger)
    }
  })

  it('reads the schedule\'s own state before the definition, because the clock reads the schedule', () => {
    const said = texts(settingsLines({ ...SETTINGS, overlap: 'skip' }, schedule({ overlap: 'allow' }), 'schedule'))
    assert.ok(said['If the last run is still going'].startsWith('The next run starts even if'))
  })

  it('says nothing for a workflow whose settings are not known', () => {
    assert.deepEqual(settingsLines(undefined, null, 'manual'), [])
  })
})
