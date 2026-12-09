'use client'

import { useId } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { SearchableSelect, type SearchableOption } from '@/components/ui/searchable-select'

/**
 * Search, Employee and Department. Each has its label above it (a placeholder is an example, not a name), and "Clear filters" appears only while something is filtered.
 * The two pickers are the shared searchable select: a company's people list is longer than anyone scrolls.
 */
export function ApprovalFilterBar({ searchInput, onSearch, employee, department, employees, departments, activeCount, onEmployee, onDepartment, onClear }: {
  searchInput: string
  onSearch: (value: string) => void
  employee: string
  department: string
  employees: SearchableOption[]
  departments: SearchableOption[]
  activeCount: number
  onEmployee: (value: string) => void
  onDepartment: (value: string) => void
  onClear: () => void
}) {
  const id = useId()
  return (
    <div role="search" aria-label="Filter approvals" className="flex flex-wrap items-end gap-3">
      <div className="flex w-full min-w-0 flex-col gap-1 sm:w-64">
        <label htmlFor={`${id}-q`} className="text-xs text-muted-foreground">Search</label>
        <SearchInput
          id={`${id}-q`} value={searchInput} onChange={(event) => onSearch(event.target.value)}
          name="approvals-search" autoComplete="off" spellCheck={false} placeholder="Task, project or person…" icon={<Search className="size-4" aria-hidden="true" />} className="h-9"
        />
      </div>
      <div className="flex w-full min-w-0 flex-col gap-1 sm:w-56">
        <span className="text-xs text-muted-foreground">Employee</span>
        <SearchableSelect
          aria-label="Employee" options={employees} value={employee} onChange={onEmployee}
          searchPlaceholder="Type a name" emptyMessage="No one by that name"
        />
      </div>
      <div className="flex w-full min-w-0 flex-col gap-1 sm:w-56">
        <span className="text-xs text-muted-foreground">Department</span>
        <SearchableSelect
          aria-label="Department" options={departments} value={department} onChange={onDepartment}
          searchPlaceholder="Type a department" emptyMessage="No department by that name"
        />
      </div>
      {activeCount > 0 && <Button type="button" variant="ghost" className="h-9" onClick={onClear}>Clear filters</Button>}
    </div>
  )
}
