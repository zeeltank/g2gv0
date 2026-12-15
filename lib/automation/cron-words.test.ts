import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CUSTOM_SCHEDULE, cronWords, describeCron, type CronBoxes } from './cron-words'

/** The five boxes from one line, the way an administrator would type them: minute hour day month weekday. */
function boxes(expression: string): CronBoxes {
  const [minute, hour, day, month, day_of_week] = expression.split(' ')

  return { minute, hour, day, month, day_of_week }
}

const say = (expression: string) => cronWords(boxes(expression))

describe('a time of day, said plainly', () => {
  it('says the example in the brief: 02:30 every day', () => {
    assert.equal(say('30 2 * * *'), 'Runs at 02:30 every day')
  })

  it('writes the hour and the minute with two digits, and reads leading zeros', () => {
    assert.equal(say('0 9 * * *'), 'Runs at 09:00 every day')
    assert.equal(say('00 09 * * *'), 'Runs at 09:00 every day')
    assert.equal(say('5 23 * * *'), 'Runs at 23:05 every day')
    assert.equal(say('0 0 * * *'), 'Runs at 00:00 every day')
  })

  it('says every time of day when the boxes name several, and gives up when they name too many', () => {
    assert.equal(say('0 8,17 * * *'), 'Runs at 08:00 and 17:00 every day')
    assert.equal(say('0,30 8 * * *'), 'Runs at 08:00 and 08:30 every day')
    assert.equal(say('0,15,30,45 8,9 * * *'), CUSTOM_SCHEDULE, 'eight times: not said one by one')
  })

  it('ignores spaces typed around a box', () => {
    assert.equal(cronWords({ minute: ' 30 ', hour: ' 2', day: '*', month: '*', day_of_week: '* ' }), 'Runs at 02:30 every day')
  })
})

describe('days of the week', () => {
  it('names one day, two days and several days', () => {
    assert.equal(say('0 9 * * 1'), 'Runs at 09:00 every Monday')
    assert.equal(say('0 9 * * 1,5'), 'Runs at 09:00 every Monday and Friday')
    assert.equal(say('0 9 * * 1,3,5'), 'Runs at 09:00 every Monday, Wednesday and Friday')
  })

  it('reads 0 and 7 as Sunday, and puts Sunday last', () => {
    assert.equal(say('0 9 * * 0'), 'Runs at 09:00 every Sunday')
    assert.equal(say('0 9 * * 7'), 'Runs at 09:00 every Sunday')
    assert.equal(say('0 9 * * 6,0'), 'Runs at 09:00 on Saturdays and Sundays')
    assert.equal(say('0 9 * * 5,0'), 'Runs at 09:00 every Friday and Sunday')
  })

  it('says weekdays, and a run of days as "from … to …"', () => {
    assert.equal(say('0 9 * * 1-5'), 'Runs at 09:00 on weekdays (Monday to Friday)')
    assert.equal(say('0 9 * * 1-3'), 'Runs at 09:00 from Monday to Wednesday')
    assert.equal(say('0 9 * * 5-7'), 'Runs at 09:00 from Friday to Sunday')
    assert.equal(say('0 9 * * 0-6'), 'Runs at 09:00 every day')
  })
})

describe('days of the month and months', () => {
  it('says the day of the month with the right ending: 1st, 2nd, 3rd, 11th, 21st', () => {
    assert.equal(say('0 9 1 * *'), 'Runs at 09:00 on the 1st of every month')
    assert.equal(say('0 9 1,15 * *'), 'Runs at 09:00 on the 1st and 15th of every month')
    assert.equal(say('0 9 2,3,11,12,13,21,22,23 * *'), 'Runs at 09:00 on the 2nd, 3rd, 11th, 12th, 13th, 21st, 22nd and 23rd of every month')
    assert.equal(say('0 9 1-5 * *'), 'Runs at 09:00 from the 1st to the 5th of every month')
  })

  it('does not say a day after the 28th plainly, because not every month has it', () => {
    assert.equal(say('0 9 31 * *'), CUSTOM_SCHEDULE)
    assert.equal(say('0 9 28 * *'), 'Runs at 09:00 on the 28th of every month')
    assert.equal(say('0 9 29 * *'), CUSTOM_SCHEDULE)
  })

  it('names the months', () => {
    assert.equal(say('0 9 1 1 *'), 'Runs at 09:00 on the 1st of January')
    assert.equal(say('0 9 1 1,7 *'), 'Runs at 09:00 on the 1st of January and July')
    assert.equal(say('0 9 * 1 *'), 'Runs at 09:00 every day in January')
    assert.equal(say('0 9 * 1-3 *'), 'Runs at 09:00 every day in January to March')
    assert.equal(say('0 9 * 1 1'), 'Runs at 09:00 every Monday in January')
  })

  it('will not say a day of the month together with a day of the week, which standard scheduling reads as "either"', () => {
    assert.equal(say('0 9 1 * 1'), CUSTOM_SCHEDULE)
  })
})

describe('every so often', () => {
  it('says every minute, and every N minutes only when N fits the hour evenly', () => {
    assert.equal(say('* * * * *'), 'Runs every minute')
    assert.equal(say('*/1 * * * *'), 'Runs every minute')
    assert.equal(say('*/10 * * * *'), 'Runs every 10 minutes')
    assert.equal(say('*/15 * * * *'), 'Runs every 15 minutes')
    assert.equal(say('*/7 * * * *'), CUSTOM_SCHEDULE, '0, 7 ... 56 then 0 again: not every 7 minutes')
  })

  it('says every hour, at what minute', () => {
    assert.equal(say('0 * * * *'), 'Runs every hour, on the hour')
    assert.equal(say('15 * * * *'), 'Runs every hour, at 15 minutes past')
    assert.equal(say('15,45 * * * *'), 'Runs every hour, at 15 and 45 minutes past')
  })

  it('says every N hours only when N fits the day evenly, and a run of hours as "from … to …"', () => {
    assert.equal(say('0 */6 * * *'), 'Runs every 6 hours, on the hour')
    assert.equal(say('30 */6 * * *'), 'Runs every 6 hours, at 30 minutes past')
    assert.equal(say('0 */5 * * *'), CUSTOM_SCHEDULE, '0, 5, 10, 15, 20 then 0 again: not every 5 hours')
    assert.equal(say('0 9-17 * * *'), 'Runs every hour from 09:00 to 17:00')
    assert.equal(say('30 9-17 * * *'), 'Runs every hour from 09:30 to 17:30')
  })
})

describe('what it will not say', () => {
  it('says "Custom schedule" for a shape it cannot put into one plain sentence, without guessing', () => {
    for (const expression of ['1-5,10 * * * *', '5 4 * * sun', '0 9-17/2 * * *', '*/15 9-17 * * *', '1-30/5 * * * *', '0 9 1 * 1']) {
      assert.equal(describeCron(boxes(expression)).kind, 'custom', expression)
      assert.equal(say(expression), 'Custom schedule', expression)
    }
  })

  it('is not "Custom schedule" for a valid shape it can say: those are plain', () => {
    assert.equal(describeCron(boxes('30 2 * * *')).kind, 'plain')
  })
})

describe('what is wrong with the boxes', () => {
  it('says when a box is empty, so a half-typed schedule is not described', () => {
    assert.deepEqual(describeCron({ minute: '30', hour: '', day: '*', month: '*', day_of_week: '*' }), { kind: 'incomplete', text: 'Fill in all five boxes to see what this means.' })
    assert.equal(describeCron({ minute: '30', hour: '   ', day: '*', month: '*', day_of_week: '*' }).kind, 'incomplete')
  })

  it('says a number no clock or calendar has: the server stores it, and the job would never run', () => {
    assert.deepEqual(describeCron(boxes('99 * * * *')), { kind: 'invalid', text: 'The minute must be a number from 0 to 59.' })
    assert.deepEqual(describeCron(boxes('0 25 * * *')), { kind: 'invalid', text: 'The hour must be a number from 0 to 23.' })
    assert.deepEqual(describeCron(boxes('0 9 0 * *')), { kind: 'invalid', text: 'The day of the month must be a number from 1 to 31.' })
    assert.deepEqual(describeCron(boxes('0 9 * 13 *')), { kind: 'invalid', text: 'The month must be a number from 1 to 12.' })
    assert.deepEqual(describeCron(boxes('0 9 * * 8')), { kind: 'invalid', text: 'The day of the week must be a number from 0 to 7.' })
    assert.equal(describeCron(boxes('0,61 * * * *')).kind, 'invalid', 'one bad number in a list')
  })

  it('says a range that runs backwards, and a step of nothing', () => {
    assert.deepEqual(describeCron(boxes('5-1 * * * *')), { kind: 'invalid', text: 'A range of minutes must go from the smaller number to the larger.' })
    assert.deepEqual(describeCron(boxes('*/0 * * * *')), { kind: 'invalid', text: 'A step must be 1 or more.' })
  })
})

describe('the edges of what is said plainly', () => {
  it('says six times of day one by one, and gives up from seven or eight', () => {
    assert.equal(say('0,30 8,12,16 * * *'), 'Runs at 08:00, 08:30, 12:00, 12:30, 16:00 and 16:30 every day', 'six is still said')
    assert.equal(say('0,30 8,12,16,20 * * *'), CUSTOM_SCHEDULE, 'eight is not')
  })

  it('says three contiguous days of the month as a range, and two as a pair', () => {
    assert.equal(say('0 9 1-3 * *'), 'Runs at 09:00 from the 1st to the 3rd of every month')
    assert.equal(say('0 9 1-2 * *'), 'Runs at 09:00 on the 1st and 2nd of every month')
  })

  it('includes the last value a step reaches: every 11th month from January is January and December', () => {
    assert.equal(say('0 0 * */11 *'), 'Runs at 00:00 every day in January and December')
  })
})
