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
    assert.match(employeeSheet, /bg-primary\/10 text-foreground/)
    assert.doesNotMatch(employeeSheet, /bg-primary text-primary-foreground shadow-sm hover:bg-primary\/90/)
    assert.match(leaveList, /bg-primary\/10 text-foreground/)
    assert.doesNotMatch(leaveList, /bg-primary\/10 text-primary/)
  })
})
