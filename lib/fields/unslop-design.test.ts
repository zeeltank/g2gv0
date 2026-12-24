import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

const source = (relative: string) => readFileSync(path.join(process.cwd(), relative), 'utf8')

describe('Field settings visual direction', () => {
  it('keeps the named screens on a quiet header and semantic action tokens', () => {
    const page = source('app/platform-services/fields-configuration/page.tsx')
    const service = source('app/platform-services/_components/ServiceShell.tsx')
    const shell = source('components/shell/platform-shell.tsx')
    const addEmployee = source('components/domain/organization/employee-directory-parts/add-employee-sheet.tsx')
    const employeeSheet = source('components/domain/organization/employee-directory-sheets.tsx')
    const leaveList = source('components/domain/hrms/hrit/leave-management/leave-requests/page.tsx')

    assert.match(page, /quietHeader/)
    assert.match(service, /quietHeader/)
    assert.match(shell, /quietHeader/)
    assert.doesNotMatch(addEmployee, /bg-emerald-600|hover:bg-emerald-700/)
    assert.match(addEmployee, /motion-reduce:animate-none/)
    // Updated on purpose with the drawer's redesign. The shell used to draw a strip of pill tabs of its own (the pinned active state was `bg-primary/10 text-foreground`); it
    // now uses the house tabs, whose one active state is a 2px primary underline, so no pill classes are left to pin. What is pinned instead: the house tabs are used, and the
    // old loud active state never came back.
    assert.match(employeeSheet, /<PageTabs/)
    assert.doesNotMatch(employeeSheet, /bg-primary\/10 text-foreground/)
    assert.doesNotMatch(employeeSheet, /bg-primary text-primary-foreground shadow-sm hover:bg-primary\/90/)
    assert.match(leaveList, /bg-primary\/10 text-foreground/)
    assert.doesNotMatch(leaveList, /bg-primary\/10 text-primary/)
  })
})

/**
 * The employee drawer's own files against the design ledger (docs/organization-management/DESIGN-LEDGER.md): colours only through tokens, no gradients or glows, and no
 * `transition-all` of its own. The house controls it is built from (date picker, input, select, checkbox) carry a few of these themselves; this test covers what the drawer
 * writes.
 */
describe('Employee drawer visual direction', () => {
  const DRAWER = 'components/domain/organization'
  const FILES = [
    `${DRAWER}/employee-directory-sheets.tsx`,
    `${DRAWER}/employee-transfer-dialog.tsx`,
    ...['attendance-tab', 'documents-tab', 'certificates-tab', 'history-tab'].map((name) => `${DRAWER}/edit-employee/${name}.tsx`),
    ...[
      'address-section', 'emergency-contact-dialog', 'emergency-contacts-section', 'more-section', 'parts', 'personal-section', 'profile-tab', 'reporting-section', 'work-section',
    ].map((name) => `${DRAWER}/edit-employee/profile/${name}.tsx`),
  ]

  const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:red|green|blue|yellow|amber|orange|emerald|teal|cyan|sky|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|lime)-\d{2,3}\b/

  it('uses tokens for every colour, with no raw palette class, hex value or colour function', () => {
    for (const file of FILES) {
      const text = source(file)
      assert.doesNotMatch(text, PALETTE, `${file}: a palette class`)
      assert.doesNotMatch(text, /#[0-9a-fA-F]{6}\b/, `${file}: a hex colour`)
      assert.doesNotMatch(text, /\b(?:rgb|rgba|hsl|hsla|oklch)\(/, `${file}: a colour function`)
    }
  })

  it('has no gradient, no glow, no shadow of its own and no transition of every property', () => {
    for (const file of FILES) {
      const text = source(file)
      assert.doesNotMatch(text, /bg-gradient|\bgradient-to-/, `${file}: a gradient`)
      assert.doesNotMatch(text, /\bshadow-(?:sm|md|lg|xl|2xl)\b/, `${file}: a shadow`)
      assert.doesNotMatch(text, /transition-all/, `${file}: transition-all`)
    }
  })

  it('has no exclamation mark and no three-dot ellipsis in anything a person reads', () => {
    for (const file of FILES) {
      // Inside quotes and JSX text only: `!` as a JavaScript operator (`!==`, `!draft`) is not a sentence.
      const text = source(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      assert.doesNotMatch(text, />[^<>{}\n]*[a-z]!(?:\s|<)/, `${file}: an exclamation mark in text`)
      assert.doesNotMatch(text, /'[^'\n]*[A-Za-z]!'/, `${file}: an exclamation mark in a string`)
      assert.doesNotMatch(text, /[A-Za-z]\.\.\.['"`<]/, `${file}: three dots where one ellipsis character belongs`)
    }
  })
})
