import type { AutopilotStatus } from '@/lib/intelligence/ai-competency-autopilot'

/** "How much work was done and how much could not be done", in plain words. Task coverage is an estimate and says so. */
export function WorkReport({ s }: { s: AutopilotStatus }) {
  const r = s.work_report
  if (!r || (r.done === 0 && r.could_not_count === 0)) return null
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4 text-sm" data-testid="work-report">
      <p className="font-semibold">Work report</p>
      <p>
        <span className="font-medium text-emerald-700">{r.done}</span> {s.noun}
        {r.done === 1 ? '' : 's'} done
        {r.could_not_count > 0 && (
          <>
            {' · '}
            <span className="font-medium text-amber-700">{r.could_not_count}</span> could not be done
          </>
        )}
        .
      </p>
      {r.tasks > 0 && (
        <p>
          Tasks of the role: <strong>{r.tasks_covered}</strong> of <strong>{r.tasks}</strong> are taught in the course; <strong>{r.tasks - r.tasks_covered}</strong> are not.
          {r.method && <span className="ml-1 text-xs text-muted-foreground">({r.method})</span>}
        </p>
      )}
      {r.tasks_not_covered.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Tasks the course does not clearly cover</p>
          <ul className="list-disc pl-5 text-xs">
            {r.tasks_not_covered.map((t, i) => (
              <li key={i}>
                {t.task} <span className="text-muted-foreground">— {t.item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.could_not.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Could not be done, and why</p>
          <ul className="list-disc pl-5 text-xs">
            {r.could_not.map((c, i) => (
              <li key={i}>
                {c.name} <span className="text-muted-foreground">— {c.reason || c.state}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
