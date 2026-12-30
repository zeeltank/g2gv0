import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  COULD_NOT_DOWNLOAD,
  COULD_NOT_LOAD_FILED,
  FILED_INTRO,
  FILED_TITLE,
  LOADING_FILED,
  NOTHING_FILED,
  NO_PERMISSION_FILED,
  PREPARING,
  UNTITLED,
  downloadFailure,
  filedFailure,
  rowView,
  rowsOf,
  typeWords,
} from './filed-documents'
import { UNREACHABLE } from '../talent/exit-access'
import type { AccountDocument } from '../../services/account'

/**
 * The documents filed on the record of a person who has left (exit closes the doors), as plain functions: the words of a kind of document, one row, the whole list, and what is said when the
 * list or a download is refused. Tables; nothing here reaches a network.
 */

function doc(over: Partial<AccountDocument> = {}): AccountDocument {
  return {
    id: 21,
    title: 'Relieving letter',
    document_type: 'relieving_letter',
    category: 'personnel',
    original_file_name: 'relieving-letter.pdf',
    mime_type: 'application/pdf',
    size: 52113,
    visibility: 'private',
    processing_status: 'done',
    source_system: null,
    document_date: '2026-12-18',
    created_at: '2026-12-19 10:15:00',
    ...over,
  }
}

const TYPES = { personnel: { relieving_letter: 'Relieving letter', experience_letter: 'Experience letter' }, organization: { policy: 'Company policy', experience_letter: 'Experience (organisation)' } }

/** A refusal as the API client throws it: the server's sentence as the message, with the status and, where it gave one, its own word for the refusal. */
function refused(message: string, status: number, refusalCode?: string): Error {
  return Object.assign(new Error(message), { status, ...(refusalCode ? { refusalCode } : {}) })
}

describe('the words of a kind of document', () => {
  const table: Array<[string, string | null, unknown, string | null]> = [
    ['the organisation’s own label, from the personnel kinds', 'experience_letter', TYPES, 'Experience letter'],
    ['the organisation’s own label, from the organisation kinds when the personnel ones lack it', 'policy', TYPES, 'Company policy'],
    ['the personnel label when both groups have the key', 'experience_letter', TYPES, 'Experience letter'],
    ['the key made readable when no label is known', 'offer_letter', TYPES, 'Offer letter'],
    ['hyphens made readable too', 'no-dues-certificate', TYPES, 'No dues certificate'],
    ['only the first letter raised, so a name the organisation capitalises is kept', 'PAN_card', TYPES, 'PAN card'],
    ['the key made readable when the label is blank', 'relieving_letter', { personnel: { relieving_letter: '   ' }, organization: {} }, 'Relieving letter'],
    ['the key made readable when there are no kinds at all', 'payslip', undefined, 'Payslip'],
    ['the key made readable when the kinds are null', 'payslip', null, 'Payslip'],
    ['the key made readable when the kinds are the empty lists a server sends for none (`[]`)', 'payslip', { personnel: [], organization: [] }, 'Payslip'],
    ['nothing for a blank key', '   ', TYPES, null],
    ['nothing for a missing key', null, TYPES, null],
    ['no label taken from the object’s own members (a key called constructor)', 'constructor', TYPES, 'Constructor'],
  ]

  for (const [name, key, types, expected] of table) {
    it(`is ${name}`, () => {
      assert.equal(typeWords(key, types as never), expected)
    })
  }

  it('is trimmed', () => {
    assert.equal(typeWords(' relieving_letter ', { personnel: { relieving_letter: '  Relieving letter  ' } }), 'Relieving letter')
  })
})

describe('one row', () => {
  it('has the title, the kind in plain words, the date and the file name', () => {
    assert.deepEqual(rowView(doc({ title: 'Letter of 18 December', document_type: 'experience_letter' }), TYPES), {
      id: 21,
      title: 'Letter of 18 December',
      kind: 'Experience letter',
      when: 'Dated 18 Dec 2026',
      fileName: 'relieving-letter.pdf',
    })
  })

  it('is named by its file when it has no title, and by "Untitled document" when it has neither', () => {
    assert.equal(rowView(doc({ title: null }), TYPES).title, 'relieving-letter.pdf')
    assert.equal(rowView(doc({ title: '   ' }), TYPES).title, 'relieving-letter.pdf')
    assert.equal(rowView(doc({ title: null, original_file_name: null }), TYPES).title, UNTITLED)
    assert.equal(UNTITLED, 'Untitled document')
  })

  it('says its kind once: not when the title is the kind itself, whatever the capitals', () => {
    assert.equal(rowView(doc({ title: 'Relieving letter' }), TYPES).kind, null)
    assert.equal(rowView(doc({ title: 'RELIEVING LETTER' }), TYPES).kind, null)
    assert.equal(rowView(doc({ title: 'Relieving letter, Asha' }), TYPES).kind, 'Relieving letter')
  })

  it('has no kind when the server named none', () => {
    assert.equal(rowView(doc({ document_type: null }), TYPES).kind, null)
    assert.equal(rowView(doc({ document_type: '' }), TYPES).kind, null)
  })

  it('is dated by the document’s own date, written the way a person reads it', () => {
    assert.equal(rowView(doc({ document_date: '2026-12-18' }), TYPES).when, 'Dated 18 Dec 2026')
    assert.equal(rowView(doc({ document_date: '2027-01-05 00:00:00' }), TYPES).when, 'Dated 5 Jan 2027')
    assert.equal(rowView(doc({ document_date: '2027-01-05T09:30:00.000000Z' }), TYPES).when, 'Dated 5 Jan 2027')
  })

  it('says when it was filed when it carries no date of its own', () => {
    assert.equal(rowView(doc({ document_date: null, created_at: '2026-12-19 10:15:00' }), TYPES).when, 'Filed on 19 Dec 2026')
    assert.equal(rowView(doc({ document_date: '', created_at: '2026-12-19T10:15:00Z' }), TYPES).when, 'Filed on 19 Dec 2026')
  })

  it('has no date at all when neither is usable, and never writes one it was not given', () => {
    assert.equal(rowView(doc({ document_date: null, created_at: null }), TYPES).when, null)
    assert.equal(rowView(doc({ document_date: 'soon', created_at: 'later' }), TYPES).when, null)
    assert.equal(rowView(doc({ document_date: '2026-13-45', created_at: null }), TYPES).when, null)
  })

  it('never shows a date the way a machine writes it', () => {
    for (const over of [{}, { document_date: null }, { document_date: '2026-12-18 09:00:00' }]) {
      const view = rowView(doc(over), TYPES)
      assert.doesNotMatch(JSON.stringify(view), /\d{4}-\d{2}-\d{2}/, JSON.stringify(over))
    }
  })

  it('is saved under the file’s own name, else under its title, else under "document"', () => {
    assert.equal(rowView(doc({ original_file_name: 'letter-final.pdf' }), TYPES).fileName, 'letter-final.pdf')
    assert.equal(rowView(doc({ original_file_name: null }), TYPES).fileName, 'Relieving letter')
    assert.equal(rowView(doc({ original_file_name: '  ', title: null }), TYPES).fileName, 'document')
  })

  it('keeps the id: the only thing a download is asked with', () => {
    assert.equal(rowView(doc({ id: 903 }), TYPES).id, 903)
  })
})

describe('the list', () => {
  it('has one row per document, in the server’s order', () => {
    const rows = rowsOf({ data: [doc({ id: 5, title: 'B letter' }), doc({ id: 3, title: 'A letter' }), doc({ id: 9, title: 'C letter' })], document_types: TYPES })

    assert.deepEqual(rows.map((row) => row.id), [5, 3, 9])
    assert.deepEqual(rows.map((row) => row.title), ['B letter', 'A letter', 'C letter'])
  })

  it('has no row when the server sent no list, a null list or nothing', () => {
    assert.deepEqual(rowsOf({ data: [] }), [])
    assert.deepEqual(rowsOf({ data: null }), [])
    assert.deepEqual(rowsOf({}), [])
    assert.deepEqual(rowsOf(null), [])
    assert.deepEqual(rowsOf(undefined), [])
  })

  it('leaves out a row with no id, which could not be downloaded', () => {
    const rows = rowsOf({ data: [doc({ id: 5 }), { ...doc(), id: undefined as unknown as number }, null as unknown as AccountDocument, doc({ id: 7 })], document_types: TYPES })

    assert.deepEqual(rows.map((row) => row.id), [5, 7])
  })

  it('reads the kinds from the same answer, and copes with an answer that has none', () => {
    assert.equal(rowsOf({ data: [doc({ document_type: 'experience_letter', title: 'Letter' })], document_types: TYPES })[0].kind, 'Experience letter')
    assert.equal(rowsOf({ data: [doc({ document_type: 'experience_letter', title: 'Letter' })] })[0].kind, 'Experience letter')
  })
})

describe('when the list is refused', () => {
  it('says one plain sentence for no permission (403), not the server’s generic one', () => {
    assert.deepEqual(filedFailure(refused('This action is unauthorized.', 403)), { kind: 'permission', sentence: NO_PERMISSION_FILED })
    assert.deepEqual(filedFailure(refused('API Error: 403 Forbidden', 403)), { kind: 'permission', sentence: NO_PERMISSION_FILED })
  })

  it('says the server’s own sentence, with nothing to retry, when the server refused with a word of its own (a person who has left)', () => {
    const sentence = 'Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.'

    assert.deepEqual(filedFailure(refused(sentence, 403, 'former_employee')), { kind: 'refused', sentence })
  })

  it('says the plain sentence when a coded refusal has no sentence a person could read', () => {
    assert.deepEqual(filedFailure(refused('API Error: 403 Forbidden', 403, 'former_employee')), { kind: 'permission', sentence: NO_PERMISSION_FILED })
  })

  it('says the server’s own sentence for any other refusal, and it can be tried again', () => {
    assert.deepEqual(filedFailure(refused('The documents could not be read just now.', 500)), { kind: 'other', sentence: 'The documents could not be read just now.' })
    assert.deepEqual(filedFailure(refused('Too many requests. Try again in a minute.', 429)), { kind: 'other', sentence: 'Too many requests. Try again in a minute.' })
  })

  it('says its own sentence when the server gave none (the client’s status line is not a sentence for a person)', () => {
    assert.deepEqual(filedFailure(refused('API Error: 500 Internal Server Error', 500)), { kind: 'other', sentence: COULD_NOT_LOAD_FILED })
    assert.deepEqual(filedFailure(refused('   ', 502)), { kind: 'other', sentence: COULD_NOT_LOAD_FILED })
    assert.deepEqual(filedFailure('boom'), { kind: 'other', sentence: COULD_NOT_LOAD_FILED })
    assert.deepEqual(filedFailure(null), { kind: 'other', sentence: COULD_NOT_LOAD_FILED })
  })

  it('says the server could not be reached when there was no answer at all', () => {
    assert.deepEqual(filedFailure(new TypeError('Failed to fetch')), { kind: 'other', sentence: UNREACHABLE })
  })
})

describe('when a download is refused', () => {
  it('says the server’s own sentence', () => {
    assert.equal(downloadFailure(refused('That document is no longer filed.', 404)), 'That document is no longer filed.')
    assert.equal(downloadFailure(refused('You do not have permission to open this document.', 403)), 'You do not have permission to open this document.')
  })

  it('says its own sentence when the server gave none', () => {
    assert.equal(downloadFailure(refused('API Error: 404 Not Found', 404)), COULD_NOT_DOWNLOAD)
    assert.equal(downloadFailure(refused('', 500)), COULD_NOT_DOWNLOAD)
    assert.equal(downloadFailure('boom'), COULD_NOT_DOWNLOAD)
  })

  it('says the server could not be reached when there was no answer at all', () => {
    assert.equal(downloadFailure(new TypeError('Failed to fetch')), UNREACHABLE)
  })
})

describe('the card’s own words', () => {
  const WORDS: Record<string, string> = { FILED_TITLE, FILED_INTRO, NOTHING_FILED, NO_PERMISSION_FILED, COULD_NOT_LOAD_FILED, COULD_NOT_DOWNLOAD, UNTITLED, PREPARING, LOADING_FILED }

  it('says what the brief gives, word for word', () => {
    assert.equal(FILED_TITLE, 'Documents filed for you')
    assert.equal(NOTHING_FILED, 'No documents are filed on your record.')
  })

  for (const [name, text] of Object.entries(WORDS)) {
    it(`${name} never says he, she, his, her or him, uses no word of the system, and writes no machine date`, () => {
      assert.doesNotMatch(text, /\b(he|she|his|her|hers|him|himself|herself)\b/i)
      assert.doesNotMatch(text, /\b(api|token|endpoint|tenant|scheduler|sanctum|json|null|undefined)\b/i)
      assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/)
    })
  }

  it('is in sentence case: a capital for the first word of each sentence and for no other word', () => {
    const sentenceCase = (text: string) =>
      text.split(/(?<=[.!?])\s+/).every((sentence) => {
        const words = sentence.split(/\s+/)

        return /^[A-Z]/.test(words[0]) && words.slice(1).every((word) => !/^[A-Z][a-z]/.test(word))
      })

    for (const text of [FILED_TITLE, FILED_INTRO, NOTHING_FILED, NO_PERMISSION_FILED, COULD_NOT_LOAD_FILED, COULD_NOT_DOWNLOAD, UNTITLED, PREPARING, LOADING_FILED]) {
      assert.ok(sentenceCase(text), text)
    }

    // The check itself can fail: a title in capitals for every word is not sentence case.
    assert.equal(sentenceCase('Documents Filed For You'), false)
  })
})
