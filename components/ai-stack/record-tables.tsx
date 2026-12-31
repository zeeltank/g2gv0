/** Records as the application returned them: the figures here are never written by the model. */

import type { RecordTable } from '@/lib/intelligence/ai-task'

export function RecordTables({ tables }: { tables: RecordTable[] }) {
  return tables.map((t) => (
    <div key={t.source + t.title}>
      <p className="text-sm font-medium text-foreground">{t.title}: {t.total}</p>
      <p className="text-[11px] text-muted-foreground">From {t.source}{t.total > t.rows.length && t.rows.length > 0 ? ` · first ${t.rows.length} shown` : ''}</p>
      {t.rows.length > 0 && (
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr>{t.columns.map((c) => <th key={c} className="border-b border-border px-2 py-1 font-medium">{c}</th>)}</tr></thead>
            <tbody>
              {t.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className="border-b border-border px-2 py-1 align-top">{v}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  ))
}
