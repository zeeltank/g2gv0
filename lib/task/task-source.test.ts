import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readTaskSource, safeInternalHref, sourceChip } from './task-source'

/**
 * Where a task came from: the chip on a task row and in its detail panel (Track F, 8 Dec 2026).
 *
 * `source` is data from the server, and its `url` becomes a link on a page that holds a login. Only a path on this site is ever a link: a full address, a protocol-relative one
 * (`//host`), a script (`javascript:`) and the backslash and control-character tricks browsers forgive are text at most.
 */

describe('safeInternalHref', () => {
  it('lets a path on this site through, query and fragment included', () => {
    assert.equal(safeInternalHref('/module/crm/support/tickets/12'), '/module/crm/support/tickets/12')
    assert.equal(safeInternalHref('/module/task-management/task-calendar?x=1#top'), '/module/task-management/task-calendar?x=1#top')
    assert.equal(safeInternalHref('  /module/crm/leads/4  '), '/module/crm/leads/4')
  })

  it('refuses an address that leaves the site', () => {
    assert.equal(safeInternalHref('https://evil.example/x'), null)
    assert.equal(safeInternalHref('http://evil.example/x'), null)
    assert.equal(safeInternalHref('//evil.example/x'), null)
    assert.equal(safeInternalHref('evil.example/x'), null)
    assert.equal(safeInternalHref('module/crm/leads/4'), null)
  })

  it('refuses a script, data or mail address', () => {
    assert.equal(safeInternalHref('javascript:alert(1)'), null)
    assert.equal(safeInternalHref('data:text/html,<script>1</script>'), null)
    assert.equal(safeInternalHref('mailto:a@b.c'), null)
  })

  it('refuses the tricks a browser forgives: backslashes, tabs and newlines inside the address', () => {
    assert.equal(safeInternalHref('/\\evil.example'), null)
    assert.equal(safeInternalHref('/\tevil.example'), null)
    assert.equal(safeInternalHref('/\n/evil.example'), null)
    assert.equal(safeInternalHref('/ok\\..\\evil'), null)
    assert.equal(safeInternalHref('/ok path'), null)
    assert.equal(safeInternalHref('/ok\u0000'), null)
  })

  it('refuses nothing-at-all and things that are not text', () => {
    assert.equal(safeInternalHref(null), null)
    assert.equal(safeInternalHref(undefined), null)
    assert.equal(safeInternalHref(''), null)
    assert.equal(safeInternalHref('   '), null)
    assert.equal(safeInternalHref('/'), '/')
    assert.equal(safeInternalHref(42), null)
    assert.equal(safeInternalHref({}), null)
  })

  it('refuses an absurdly long address', () => {
    assert.equal(safeInternalHref(`/${'a'.repeat(3000)}`), null)
  })
})

describe('readTaskSource', () => {
  it('reads the shape the server sends', () => {
    assert.deepEqual(
      readTaskSource({ type: 'ticket', id: 12, label: 'Support ticket', url: '/module/crm/support/tickets/12' }),
      { type: 'ticket', id: 12, label: 'Support ticket', url: '/module/crm/support/tickets/12' },
    )
  })

  it('accepts a null url (a record with no page of its own)', () => {
    assert.deepEqual(readTaskSource({ type: 'lead', id: '4', label: 'Lead', url: null }), { type: 'lead', id: '4', label: 'Lead', url: null })
  })

  it('is null for a task with no source, and for anything that is not a source', () => {
    assert.equal(readTaskSource(null), null)
    assert.equal(readTaskSource(undefined), null)
    assert.equal(readTaskSource('ticket'), null)
    assert.equal(readTaskSource([]), null)
    assert.equal(readTaskSource({}), null)
    assert.equal(readTaskSource({ type: '', id: 1, label: 'x', url: null }), null)
    assert.equal(readTaskSource({ type: 'ticket', id: null, label: 'x', url: null }), null)
  })

  it('drops an unsafe url but keeps the source, so the chip still says where it came from', () => {
    assert.deepEqual(
      readTaskSource({ type: 'ticket', id: 12, label: 'Support ticket', url: 'https://evil.example/x' }),
      { type: 'ticket', id: 12, label: 'Support ticket', url: null },
    )
  })
})

describe('sourceChip', () => {
  it('is nothing for a task that came from nowhere', () => {
    assert.equal(sourceChip(null), null)
    assert.equal(sourceChip(undefined), null)
    assert.equal(sourceChip({}), null)
  })

  it('says "From support ticket" and links it', () => {
    assert.deepEqual(
      sourceChip({ type: 'ticket', id: 12, label: 'Support ticket', url: '/module/crm/support/tickets/12' }),
      { text: 'From support ticket', linkText: 'Open', href: '/module/crm/support/tickets/12', ariaLabel: 'Open support ticket' },
    )
  })

  it('keeps an acronym as written: "CRM follow-up on lead", not "cRM"', () => {
    const chip = sourceChip({ type: 'calendar_event', id: 3, label: 'CRM follow-up on lead', url: '/module/crm/leads/9' })
    assert.equal(chip?.text, 'From CRM follow-up on lead')
    assert.equal(chip?.ariaLabel, 'Open CRM follow-up on lead')
  })

  it('has no link when the record has no page, or when the address is not on this site', () => {
    assert.equal(sourceChip({ type: 'lead', id: 4, label: 'Lead', url: null })?.href, null)
    assert.equal(sourceChip({ type: 'lead', id: 4, label: 'Lead', url: '//evil.example' })?.href, null)
    assert.equal(sourceChip({ type: 'lead', id: 4, label: 'Lead', url: 'javascript:alert(1)' })?.href, null)
  })

  it('names the type when the server sent no label', () => {
    assert.equal(sourceChip({ type: 'sales_order', id: 4, label: '', url: null })?.text, 'From sales order')
  })
})
