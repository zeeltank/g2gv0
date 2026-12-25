import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dueText, formatDate, formatMoney } from './format'
import { readyStory } from './product'
import { addFiles, checkNewPassword, checkReply, checkRequest, fieldFromMessage, MAX_TOTAL_BYTES } from './validation'

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name)

describe('checks before sending', () => {
  it('keeps the good files and says why the others were left out', () => {
    const { files, problem } = addFiles([], [file('a.PNG'), file('run.exe'), file('big.pdf', MAX_TOTAL_BYTES + 1), file('a.PNG')])
    assert.deepEqual(files.map((f) => f.name), ['a.PNG'])
    assert.match(problem ?? '', /run\.exe is not a type.*big\.pdf is larger than 4\sMB/)
    const many = addFiles([], [1, 2, 3, 4, 5, 6].map((n) => file(`${n}.pdf`)))
    assert.equal(many.files.length, 5)
    assert.match(many.problem ?? '', /up to 5 files/)
    const heavy = addFiles([], [file('x.pdf', 3 * 1024 * 1024), file('y.pdf', 2 * 1024 * 1024), file('z.pdf', 512 * 1024)])
    assert.deepEqual(heavy.files.map((f) => f.name), ['x.pdf', 'z.pdf'])
    assert.match(heavy.problem ?? '', /Together the files must be under 4\sMB\. y\.pdf/)
  })

  it('names what is missing', () => {
    assert.deepEqual(Object.keys(checkRequest({ subject: ' ', description: '' })), ['subject', 'description'])
    assert.ok(checkReply('  ').message)
    assert.deepEqual(checkNewPassword('long enough', 'long enough'), {})
    assert.ok(checkNewPassword('short', 'other').password)
    assert.ok(checkNewPassword('long enough', 'different').confirm)
  })

  it('puts a server sentence beside its field', () => {
    assert.equal(fieldFromMessage('The description field is required.', ['subject', 'description']), 'description')
    assert.equal(fieldFromMessage('The files.0 field must be a file of type: pdf.', ['files']), 'files')
    assert.equal(fieldFromMessage('Too many requests.', ['subject']), null)
  })
})

describe('dates and money', () => {
  it('reads a date as that day, wherever the browser is, and keeps it on one line', () => {
    assert.equal(formatDate('2027-01-14'), '14\u00a0Jan\u00a02027')
    assert.equal(formatDate(null), '')
    const now = new Date(2027, 0, 14, 23, 30)
    assert.deepEqual(dueText('2027-01-14', now), { text: 'due today', overdue: false })
    assert.deepEqual(dueText('2027-01-13', now), { text: 'was due 13\u00a0Jan\u00a02027', overdue: true })
  })

  it('writes any currency the document was made in', () => {
    assert.equal(formatMoney(118000, 'INR'), '₹1,18,000.00')
    assert.equal(formatMoney('12.5', 'USD'), 'US$12.50')
    assert.equal(formatMoney(5, 'Rupees'), 'Rupees\u00a05.00')
  })

  it('keeps the promised date beside a moved one', () => {
    const base = { status: 'in_progress' as const, wentLiveOn: null, promisedDate: '2027-02-01', targetDate: '2027-02-15' }
    assert.deepEqual(readyStory(base), { kind: 'moved', promised: '2027-02-01', expected: '2027-02-15', days: 14 })
    assert.equal(readyStory({ ...base, targetDate: '2027-02-01 00:00:00' }).kind, 'date')
    assert.equal(readyStory({ ...base, targetDate: null, promisedDate: null }).kind, 'unknown')
  })
})
