import type { CapabilityProgress, CapabilityProgressRow, CapabilityChange } from '@/services/competency/capability-progress'

export interface CapabilitySnapshot {
  required: number | null
  previous: number | null
  current: number | null
  previousGap: number | null
  currentGap: number | null
  gapChange: number | null
}

/**
 * Presentation facts for one row. The API remains the source of truth for
 * levels; this only turns the already returned values into readable labels.
 */
export function capabilitySnapshot(row: CapabilityProgressRow): CapabilitySnapshot {
  const required = row.required_proficiency
  const previous = row.started_from
  const current = row.measured_level
  const previousGap = required !== null && previous !== null ? Math.max(0, required - previous) : null
  const currentGap = required !== null && current !== null ? Math.max(0, required - current) : null

  return {
    required,
    previous,
    current,
    previousGap,
    currentGap,
    gapChange: previousGap !== null && currentGap !== null ? previousGap - currentGap : null,
  }
}

export interface CapabilityReportSummary {
  total: number
  met: number
  gaps: number
  unmeasured: number
  moved: number
  recordedChanges: number
  verifiedTasks: number
  baselineGap: number | null
  currentGap: number | null
  gapChange: number | null
}

export function capabilityReportSummary(data: CapabilityProgress): CapabilityReportSummary {
  const rows = data.competencies
  const snapshots = rows.map(capabilitySnapshot)
  const baselineValues = snapshots.map((item) => item.previousGap).filter((value): value is number => value !== null)
  const currentValues = snapshots.map((item) => item.currentGap).filter((value): value is number => value !== null)
  const baselineGap = baselineValues.length === rows.length && rows.length > 0 ? baselineValues.reduce((sum, value) => sum + value, 0) : null
  const currentGap = currentValues.length === rows.length && rows.length > 0 ? currentValues.reduce((sum, value) => sum + value, 0) : null

  return {
    total: rows.length,
    met: rows.filter((row) => row.state === 'met').length,
    gaps: rows.filter((row) => row.state === 'gap').length,
    unmeasured: rows.filter((row) => row.state === 'unmeasured').length,
    moved: rows.filter((row) => row.changes > 0).length,
    recordedChanges: data.history.length,
    verifiedTasks: rows.reduce((sum, row) => sum + (row.task_evidence?.verified ?? 0), 0),
    baselineGap: baselineGap === null ? null : Math.round(baselineGap * 100) / 100,
    currentGap: currentGap === null ? null : Math.round(currentGap * 100) / 100,
    gapChange: baselineGap !== null && currentGap !== null ? Math.round((baselineGap - currentGap) * 100) / 100 : null,
  }
}

export function sourceLabel(change: Pick<CapabilityChange, 'source'>): string {
  const labels: Record<string, string> = {
    lms_quiz: 'Course quiz',
    assessment: 'Capability assessment',
    lms_assessment: 'Course assessment',
    task_verified: 'Verified task',
    manual: 'Assessor rating',
    self: 'Self-rating',
  }
  return labels[change.source] ?? change.source.replaceAll('_', ' ')
}

export function formatLevel(value: number | null): string {
  return value === null ? '—' : Number(value).toFixed(2).replace(/\.00$/, '')
}

export function formatDelta(value: number | null): string {
  if (value === null || value === 0) return 'No measured change'
  return `${value > 0 ? '+' : ''}${value.toFixed(2).replace(/\.00$/, '')}`
}
