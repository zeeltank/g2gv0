import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EXPORT_COLUMNS, MAX_DETAIL_ROWS, TEMPLATE_COLUMNS, needsResultDialog, normalizeImportResult, outcomeSentence, parseCompetencyCsv, visibleDetails,
} from './competency-import'

/**
 * QF26 - the competency CSV rules. The server answers are the shapes `CompetencyLibraryCrudController::import` really returns (tests/Feature/CompetencyImportTest.php drives
 * it); the files are the template, an old-style file and a re-import of the library's own export.
 */
describe('parseCompetencyCsv - which columns are used and which are named as ignored', () => {
  it('the new template: Name, Code, Description, Category all used, nothing ignored', () => {
    const p = parseCompetencyCsv('Name,Code,Description,Category\nStakeholder Management,,Builds relationships.,Soft Skills\n')
    assert.equal(p.error, null)
    assert.deepEqual(p.rows, [{ name: 'Stakeholder Management', description: 'Builds relationships.', competency_type: 'Soft Skills' }])
    assert.deepEqual(p.ignoredColumns, [])
  })

  it('the OLD template still imports, and the columns it can no longer store are named', () => {
    const p = parseCompetencyCsv('Name,Description,Category,Sub Category,Type (KASA),Proficiency Scale\nStakeholder Management,Builds.,Soft Skills,Interpersonal,Skill,Level 1-6\n')
    assert.deepEqual(p.rows, [{ name: 'Stakeholder Management', description: 'Builds.', competency_type: 'Soft Skills' }])
    assert.deepEqual(p.ignoredColumns, ['Sub Category', 'Proficiency Scale'])
  })

  it('"Category" beats the old "Type (KASA)" when both are filled, in either column order; the old one fills in when Category is blank', () => {
    assert.equal(parseCompetencyCsv('Name,Type (KASA),Category\nA,Skill,Soft Skills\n').rows[0].competency_type, 'Soft Skills')
    assert.equal(parseCompetencyCsv('Name,Category,Type (KASA)\nA,Soft Skills,Skill\n').rows[0].competency_type, 'Soft Skills')
    assert.equal(parseCompetencyCsv('Name,Category,Type (KASA)\nA,,Skill\n').rows[0].competency_type, 'Skill')
  })

  it('re-importing the library\'s own export: what it can read back is used, the rest is named', () => {
    const header = EXPORT_COLUMNS.join(',')
    const p = parseCompetencyCsv(`${header}\nSecure Software Engineering,SSE,Reviews code.,Software Engineering Framework,Technical,High,Approved,Scholar Clone,5 Dec 2026\n`)
    assert.deepEqual(p.rows, [{ name: 'Secure Software Engineering', code: 'SSE', description: 'Reviews code.', competency_type: 'Technical' }])
    assert.deepEqual(p.ignoredColumns, ['Framework', 'Criticality', 'Status', 'Owner', 'Created On'])
  })

  it('an unknown column is named too; a blank header is not worth naming', () => {
    const p = parseCompetencyCsv('Name,Owner team,,Notes\nA,Ops,x,y\n')
    assert.deepEqual(p.ignoredColumns, ['Owner team', 'Notes'])
  })

  it('quoted commas, doubled quotes, line breaks inside quotes, CRLF and a byte-order mark', () => {
    const p = parseCompetencyCsv('﻿Name,Description\r\n"Plan, do, review","He said ""go""\nthen stopped"\r\n')
    assert.equal(p.error, null)
    assert.deepEqual(p.rows, [{ name: 'Plan, do, review', description: 'He said "go"\nthen stopped' }])
  })

  it('a blank name cell is kept as an empty name (the server names that row), blank lines are dropped', () => {
    const p = parseCompetencyCsv('Name,Description\nA,one\n\n,two\nB,three\n')
    assert.deepEqual(p.rows.map((r) => r.name), ['A', '', 'B'])
  })

  it('a file with no Name column or no data row says so', () => {
    assert.match(parseCompetencyCsv('Title2,Description\nA,b\n').error ?? '', /No "Name" column found/)
    assert.match(parseCompetencyCsv('Name,Description\n').error ?? '', /header row and at least one competency/)
    assert.match(parseCompetencyCsv('').error ?? '', /header row and at least one competency/)
  })

  it('the template and the export no longer carry the stale headings', () => {
    assert.deepEqual([...TEMPLATE_COLUMNS], ['Name', 'Code', 'Description', 'Category'])
    for (const stale of ['Type (KASA)', 'Proficiency Scale', 'Sub Category']) assert.ok(!(EXPORT_COLUMNS as readonly string[]).includes(stale), stale)
    assert.ok((EXPORT_COLUMNS as readonly string[]).includes('Framework'))
    assert.ok((EXPORT_COLUMNS as readonly string[]).includes('Criticality'))
  })
})

describe('normalizeImportResult - the server answer the dialog used to crash on', () => {
  it('created / skipped / skipped_rows / errors become imported / already present / rejected / one sorted list of named rows', () => {
    const o = normalizeImportResult({
      created: 2, skipped: 1,
      skipped_rows: [{ row: 2, name: 'Negotiation', reason: 'Already in the library.' }],
      errors: [{ row: 4, reason: 'Name is required.' }, { row: 1, name: 'X', reason: 'Code is longer than 64 characters.' }],
    }, ['Sub Category'])
    assert.deepEqual([o.imported, o.alreadyPresent, o.rejected], [2, 1, 2])
    assert.deepEqual(o.details.map((d) => [d.row, d.kind]), [[1, 'rejected'], [2, 'skipped'], [4, 'rejected']])
    assert.equal(o.details[2].name, '', 'a row with no name has an empty name, not "undefined"')
    assert.deepEqual(o.ignoredColumns, ['Sub Category'])
  })

  it('an older server that sends only the counts still gives a usable outcome', () => {
    const o = normalizeImportResult({ created: 3, skipped: 2, errors: [] })
    assert.deepEqual([o.imported, o.alreadyPresent, o.rejected, o.details.length], [3, 2, 0, 0])
  })

  it('never throws, whatever it is handed', () => {
    for (const bad of [undefined, null, 5, 'x', [], {}, { created: 'many', skipped_rows: 'no', errors: [null, 7, { row: 'a' }] }]) {
      const o = normalizeImportResult(bad)
      assert.equal(typeof o.imported, 'number')
      assert.ok(Array.isArray(o.details))
    }
    assert.deepEqual(normalizeImportResult(undefined), { imported: 0, alreadyPresent: 0, rejected: 0, details: [], ignoredColumns: [] })
  })

  it('the count of rows already present is never smaller than the rows named', () => {
    assert.equal(normalizeImportResult({ created: 0, skipped: 0, skipped_rows: [{ row: 1, name: 'A' }] }).alreadyPresent, 1)
  })
})

describe('what the dialog says', () => {
  it('opens when something was skipped, rejected or ignored - and stays quiet for a clean import', () => {
    assert.equal(needsResultDialog(normalizeImportResult({ created: 5, skipped: 0, errors: [] })), false)
    assert.equal(needsResultDialog(normalizeImportResult({ created: 5, skipped: 1 })), true)
    assert.equal(needsResultDialog(normalizeImportResult({ created: 5, errors: [{ row: 2, reason: 'x' }] })), true)
    assert.equal(needsResultDialog(normalizeImportResult({ created: 5 }, ['Notes'])), true)
  })

  it('the sentence counts only what happened', () => {
    assert.equal(outcomeSentence(normalizeImportResult({ created: 197, skipped: 0, errors: [] })), '197 imported.')
    assert.equal(outcomeSentence(normalizeImportResult({ created: 197, skipped: 3, skipped_rows: [], errors: [{ row: 1, reason: 'x' }] })), '197 imported, 3 already in the library, 1 rejected.')
  })

  it('a long list is capped and the rest is counted', () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ row: i + 1, name: `N${i}`, reason: 'x', kind: 'skipped' as const }))
    const v = visibleDetails(many)
    assert.equal(v.shown.length, MAX_DETAIL_ROWS)
    assert.equal(v.hidden, 250)
    assert.deepEqual(visibleDetails(many.slice(0, 10)), { shown: many.slice(0, 10), hidden: 0 })
  })
})
