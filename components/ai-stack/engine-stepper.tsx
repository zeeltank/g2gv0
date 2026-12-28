import { Check } from 'lucide-react'

const STEPS = [
  { title: 'Say what you need', hint: 'In your own words' },
  { title: 'Choose an agent', hint: 'Use one that exists, or make one' },
  { title: 'The agent works', hint: 'One task after another' },
  { title: 'Read the result', hint: 'What was done, and why not' },
]

/** The four steps of every request, with the one the person is on. */
export function EngineStepper({ stage }: { stage: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="mt-6 grid gap-2 sm:grid-cols-4" aria-label="Steps" data-testid="engine-stepper">
      {STEPS.map((s, i) => {
        const n = i + 1
        const done = n < stage
        const current = n === stage
        return (
          <li key={s.title} aria-current={current ? 'step' : undefined} className={`flex items-start gap-3 rounded-xl border p-3 ${current ? 'border-primary bg-primary/5' : 'bg-card'}`}>
            <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? 'bg-emerald-500 text-white' : current ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className="min-w-0">
              <span className={`block text-sm font-medium ${current || done ? 'text-foreground' : 'text-muted-foreground'}`}>{s.title}</span>
              <span className="block text-[11px] text-muted-foreground">{s.hint}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
