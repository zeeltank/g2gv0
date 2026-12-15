# Audit Log components

The Audit Log screen (`/platform-services/audit-log`), "My activity", and the history of one record inside any module. One API (`/api/audit`), one row, one drawer.
The design contract is `hp_erp/docs/platform-services/audit-log/CONTRACT.md`.

## Put the history of a record into a screen (the recipe)

```tsx
import { AuditTimeline } from '@/components/domain/audit/audit-timeline'

<AuditTimeline subjectType="employee" subjectId={employee.id} label={`History of ${employee.full_name}`} />
```

1. **Pick the subject.** `subjectType` is the record's kind as the back end writes it (`->subject('employee', $id)`: `employee`, `role`, `department`, `jobrole`, `lead`, `opportunity`, ...; the list is `entity_refs` in `hp_erp/config/audit.php`). `subjectId` is that record's numeric id.
2. **Pick the place from the screen's real layout.**
   - The screen already has tabs (an employee drawer, a detail page): add a **History** tab. Example: `components/domain/organization/employee-directory-sheets.tsx`. The tab's container may clip its content, so wrap the timeline in `h-full overflow-y-auto` and give it `key={id}` so paging to another record starts clean.
   - The screen is one fixed card with no tabs (Roles and Permissions): add a **History** button that opens a drawer. Example: `role-history.tsx` (`<RoleHistoryButton roleId roleName />`). The matrix and its unsaved edits stay exactly as they were.
   - A long detail page with sections: add a "History" section at the end, with the timeline in it.
3. **Do not show a control the server will refuse.** The server decides who may read a record's history (`AuditViewer::canViewHistoryOf`): a person's history is for that person, HR and the people managers; anything else (a role, a department, a lead) is for the full tier (administrator, auditor). Anyone refused gets 404, like the record itself. For a full-tier-only record, render the button through `useCanReadRecordHistory()` (`use-audit-facets.ts`): it needs the Audit right and `can_export` from `/facets`, and is `false` until both are known. For a person's history, show the tab to everyone who can open the person: the timeline answers "You may not read the history of this record." in words.
4. **Nothing else is needed.** The timeline brings its own "Show more", the same row and drawer as the central log (without the module column), its own empty and error states, and mounts the fetch only when it is on screen. A module that wants its records to appear must write them with `Audit::event(...)` (or any existing writer, which gets readable facts for free); see the contract, section 3.
5. A drawer opened from inside another drawer (the entry drawer over the employee drawer) works: Radix stacks them, Escape closes the top one and focus returns to the row.

## Files

| File | What it is |
|---|---|
| `audit-timeline.tsx` | `<AuditTimeline>`: one record's history |
| `audit-entries.tsx` | a feed's list plus its drawer, focus returned to the row on close |
| `audit-list.tsx` | the table grouped by day (`OutcomeMark`, `CurrentNameMark`, `OldLogMark`) |
| `audit-detail.tsx` | the drawer: sentence, who, when, before and after, the server's note, technical details (full tier) |
| `audit-filters.tsx`, `audit-person-filter.tsx` | the filter bar |
| `audit-health.tsx`, `audit-export-button.tsx` | the status strip, Export (full tier) |
| `role-history.tsx` | the History button and drawer for a role |
| `use-audit-feed.ts`, `use-audit-facets.ts` | the list hook (cursor paging), the shared facets query and `useCanReadRecordHistory` |
| `../../../lib/audit/format.ts` | every sentence the screen says, as pure functions with tests |

## Credits

The design pass over these screens followed the **unslop** checklist, created by Damir Sokolovsky ([@heydamir](https://x.com/heydamir), https://heydamir.design/unslop), licensed under CC BY 4.0. It is credited here, as its licence asks; nothing of the skill is copied into this repository.
