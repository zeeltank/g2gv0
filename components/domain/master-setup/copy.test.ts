import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { BANNED, bannedIn, sentencesOf } from '../../../lib/master-setup/vocabulary'
import { COPY, daysText, joinWords } from './copy'

/**
 * Every word a person reads is in `copy.ts`, so this is where the rules about words are kept: the maker's vocabulary (engine, ledger, version, accrual, LOP, resolver, payload,
 * effective-dated, scope, tenant, id, null, JSON, API, endpoint, migration) never appears, nothing shouts or decorates, and no screen file has a sentence of its own.
 * What the screens draw, with a server's sentence beside it, is checked in lib/master-setup/vocabulary.test.tsx.
 */

const all = sentencesOf(COPY)
const DIR = path.join(process.cwd(), 'components', 'domain', 'master-setup')
const sources = () => readdirSync(DIR).filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.test.ts') && !file.endsWith('.test.tsx') && file !== 'copy.ts')

describe('the words of Master setup', () => {
  it('has a lot of them, so that the checks below mean something', () => {
    assert.ok(all.length > 150, `only ${all.length} sentences were found`)
    assert.ok(BANNED.length >= 16)
  })

  it('can find a banned word, or an empty answer below would mean nothing', () => {
    assert.deepEqual(bannedIn('The payload is sent to the API endpoint'), ['payload', 'API', 'endpoint'])
    assert.deepEqual(bannedIn('Pick a version of the scope for this tenant id'), ['version', 'scope', 'tenant', 'id'])
    assert.deepEqual(bannedIn('The leave engine accrues LOP'), ['engine', 'accrual', 'LOP'])
    assert.deepEqual(bannedIn('Effective-dated JSON, null, a ledger and a resolver after a migration'), ['ledger', 'resolver', 'effective-dated', 'null', 'JSON', 'migration'])
    assert.deepEqual(bannedIn('Saved on 12 Dec. A valid change. A conversion.'), [])
  })

  it('never uses the maker’s vocabulary', () => {
    for (const sentence of all) assert.deepEqual(bannedIn(sentence), [], `"${sentence}"`)
  })

  it('has no exclamation marks, no emoji and no raw ampersand entities', () => {
    for (const sentence of all) {
      assert.ok(!sentence.includes('!'), `"${sentence}" has an exclamation mark`)
      assert.ok(!/\p{Extended_Pictographic}/u.test(sentence), `"${sentence}" has an emoji`)
      assert.ok(!/&[a-z]+;/.test(sentence), `"${sentence}" has an entity`)
    }
  })

  it('does not end a short label with a period, and does not shout', () => {
    const labels = [
      COPY.retry, COPY.signInAgain, COPY.allModules, COPY.alsoElsewhere, COPY.viewOnly, COPY.backToList, COPY.history, COPY.turnOn, COPY.turnOff, COPY.notNow, COPY.leaveTypes, COPY.daysArrive,
      COPY.joiners, COPY.unusedDays, COPY.runsOut, COPY.paid, COPY.moreRules, COPY.previewTitle, COPY.showFor, COPY.typicalPerson, COPY.stripTitle, COPY.cancel, COPY.save, COPY.saving,
      COPY.appliesTitle, COPY.editRule, COPY.endException, COPY.addException, COPY.historyTitle, COPY.useAgain, COPY.seeYear, COPY.close, COPY.whenToday, COPY.whenDate,
    ]
    for (const label of labels) {
      assert.ok(!label.endsWith('.'), label)
      assert.ok(label !== label.toUpperCase() || label.length < 3, `${label} shouts`)
    }
    for (const word of Object.values(COPY.chip)) assert.ok(!word.endsWith('.') && /^[A-Z][a-z]+( [a-z]+)*$/.test(word), word)
  })

  it('says the status chips in the words the plan gives them', () => {
    assert.equal(COPY.chip.not_set_up, 'Not set up')
    assert.equal(COPY.chip.customised, 'Customised')
    assert.equal(COPY.chip.not_live, 'Not turned on')
    assert.equal(COPY.chipScheduled('1 Jun'), 'Scheduled from 1 Jun')
    assert.equal(COPY.chipLive('1 Apr 2027'), 'On from 1 Apr 2027')
    assert.equal(COPY.chipLive(''), 'On')
  })

  it('says the bar, the choice and the chip the way the plan words them', () => {
    assert.equal(COPY.barPeople(124), '124 people')
    assert.equal(COPY.barPeople(1), '1 person')
    assert.equal(COPY.approvedUnchanged, 'Approved leave is not changed.')
    assert.equal(COPY.changeForAll(124), 'Change for all 124')
    assert.equal(COPY.onlyFor('the Sales department'), 'Only for the Sales department')
    assert.equal(COPY.appliesTo('Everyone', 124), 'Applies to: Everyone (124)')
    assert.equal(COPY.appliesTo('Everyone', null), 'Applies to: Everyone')
    assert.equal(COPY.phoneWho('Everyone', 124, '1 Apr'), 'Everyone (124) · from 1 Apr')
    assert.equal(COPY.phoneWho('Everyone', 124, '1 Apr', true), 'Everyone (124) · change from 1 Apr')
    assert.equal(COPY.whenNext('1 Apr 2027'), 'Next leave year (1 Apr 2027)')
    assert.equal(COPY.peopleTimes(124, 21), '124 people × 21 days a year')
    assert.equal(COPY.nowNew(12, 21), 'Now 12 days, new 21 days')
    assert.equal(COPY.moreRulesSet(2), '2 set')
    assert.equal(COPY.moreRulesSet(0), 'none set')
    assert.equal(COPY.more(3), '+3 more')
  })

  it('says the history the way the plan words it, in the same grammar as the rest', () => {
    assert.equal(COPY.historyWhen('12 Dec', 'Anita'), '12 Dec, Anita')
    assert.equal(COPY.historyWhen('12 Dec', null), '12 Dec')
    assert.equal(COPY.historyChange('Days a year', '21 days a year', '24 days a year'), 'Days a year: 21 days a year → 24 days a year')
    assert.equal(COPY.historyChange('Days a year', null, '24 days a year'), 'Days a year: 24 days a year')
    assert.equal(COPY.historyChange('Days a year', '21 days a year', null), 'Days a year: removed (was 21 days a year)')
  })

  it('counts days as people say them', () => {
    assert.equal(daysText(1), '1 day')
    assert.equal(daysText(21), '21 days')
    assert.equal(daysText(1.5), '1.5 days')
    assert.equal(daysText(1.754), '1.75 days')
    assert.equal(joinWords(['Anita', 'Ravi', '2 more']), 'Anita, Ravi and 2 more')
    assert.equal(COPY.whoList(['Anita', 'Ravi'], 0), 'Anita and Ravi')
  })

  it('gives a sentence for every kind of failure, and none of them is a status code', () => {
    for (const kind of ['signed_out', 'forbidden', 'not_found', 'invalid', 'busy', 'network', 'other'] as const) {
      assert.ok(COPY.failure[kind].length > 10, kind)
      assert.ok(!/\b\d{3}\b/.test(COPY.failure[kind]), `${kind} has a number that looks like a status code`)
    }
    assert.equal(COPY.failure.forbidden, 'You do not have access to this. Ask your administrator.')
  })

  it('keeps the words in copy.ts and not in the screens: no screen file has a sentence of its own in its JSX text', () => {
    // JSX text between a closing `>` and an opening `<` that holds two words in a row and no braces.
    const stray = (source: string) => [...source.matchAll(/>\s*([A-Z][a-z]+(?: [a-z]+)+[.?]?)\s*</g)].map((match) => match[1])

    // The check has to be able to fail, or an empty answer below would mean nothing.
    assert.deepEqual(stray('<p className="x">Add your own questions</p>'), ['Add your own questions'])
    assert.deepEqual(stray('<p className="x">{COPY.previewTitle}</p>'), [])

    for (const file of sources()) assert.deepEqual(stray(readFileSync(path.join(DIR, file), 'utf8')), [], `${file} has sentences outside copy.ts`)
  })

  it('keeps every list in the server: no screen file names a month, a leave type, a department or an example', () => {
    const LISTS = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Casual leave|Sick leave|Earned leave|Sales|Support|Marketing|Finance|Contract staff)\b/
    const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

    for (const file of sources()) assert.doesNotMatch(withoutComments(readFileSync(path.join(DIR, file), 'utf8')), LISTS, `${file} has a list of its own`)
    assert.doesNotMatch(withoutComments(readFileSync(path.join(DIR, 'copy.ts'), 'utf8')), LISTS, 'copy.ts has a list of its own')
  })

  it('keeps colour, type and decoration to the product’s own tokens: no gradient, no glow, no raw colour, no uppercase tracking, no emoji', () => {
    for (const file of sources()) {
      const code = readFileSync(path.join(DIR, file), 'utf8')
      assert.doesNotMatch(code, /gradient|shadow-\[|drop-shadow|blur-|animate-pulse|animate-ping|uppercase|tracking-/i, `${file} has decoration`)
      assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/, `${file} names a colour`)
      assert.doesNotMatch(code, /\p{Extended_Pictographic}/u, `${file} has an emoji`)
    }
  })
})

describe('the words of the four task priorities', () => {
  it('say "a" or "an" the way the word is spoken: An Urgent, A High, A P1, An S1', () => {
    assert.equal(COPY.taskSlaHoursLabel('Urgent'), 'Working hours to finish an Urgent task')
    assert.equal(COPY.taskSlaHoursLabel('High'), 'Working hours to finish a High task')
    assert.equal(COPY.taskSlaHoursLabel('P1'), 'Working hours to finish a P1 task')
    assert.equal(COPY.taskSlaHoursLabel('S1'), 'Working hours to finish an S1 task')
    assert.equal(COPY.taskSlaHoursLabel('F2'), 'Working hours to finish an F2 task')
    assert.equal(COPY.taskSlaHoursLabel('B2'), 'Working hours to finish a B2 task')
    assert.equal(COPY.taskSlaExample('S1', 'Mon 4 Jan at 4:00 PM', 'Tue 5 Jan at 11:00 AM'), 'An S1 task made on Mon 4 Jan at 4:00 PM is due on Tue 5 Jan at 11:00 AM.')
    assert.equal(COPY.taskSlaExampleFor('Priya', 'P1', 'Mon 4 Jan at 4:00 PM', 'Tue 5 Jan at 11:00 AM'), 'A P1 task made for Priya on Mon 4 Jan at 4:00 PM is due on Tue 5 Jan at 11:00 AM.')
    assert.equal(COPY.taskSlaExample('Express', 'a', 'b'), 'An Express task made on a is due on b.')
    assert.equal(COPY.taskSlaHoursLabel('Whenever'), 'Working hours to finish a Whenever task')
  })

  it('say the group, the hint and the note in plain words', () => {
    assert.equal(COPY.taskSlaWordsGroup, 'Words for the priorities')
    assert.equal(COPY.taskSlaWordsHint(30), 'Give a priority a word of your own, up to 30 characters. Leave a box empty to keep the standard word.')
    assert.equal(COPY.taskSlaWordsNote, 'Reports, exports and answers use these words too. The stored word is not changed.')
    assert.equal(COPY.taskSlaWordLabel('Urgent'), 'Word for Urgent')
  })
})
