'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useEngineSettings } from '@/hooks/use-engine-settings'
import { EngineSettingsPanel } from './engine-settings-panel'
import { EvidenceSettingsPanel } from './evidence-settings-panel'
import { useEvidenceSettings } from '@/hooks/use-evidence-settings'

/**
 * The capability-engine switches on the Weighting & Configuration tab of the Competency Framework screen (FO1d, 7 Dec 2026): no new screen and no new menu row.
 *
 * Hidden when the back end cannot answer (an older deploy, no right to read, a network error) - the tab works without it. See hooks/use-engine-settings.ts.
 *
 * The server lets every role except Employee and Recruiter read the settings (`subject:record_readers`), so those two never ask: a plain employee who opens this tab would otherwise
 * meet a refused request on every visit (7 Dec check, user 63).
 */
const ROLES_WITHOUT_READ = ['employee', 'recruiter']

export function CmEngineSettings() {
  const { user } = useAuth()
  const mayRead = !!user?.role && !ROLES_WITHOUT_READ.includes(user.role)
  const { available, loading, settings, preview, canEdit, saving, message, error, save, previewDays } = useEngineSettings(mayRead)
  const evidence = useEvidenceSettings(mayRead)

  if (loading || evidence.loading) return <Skeleton className="h-48 w-full rounded-2xl" />
  if (!available && !evidence.available) return null

  return (
    <>
      {available && <EngineSettingsPanel settings={settings} canEdit={canEdit} saving={saving} preview={preview} message={message} error={error} onSave={(patch) => { void save(patch) }} onPreviewDays={(days) => { void previewDays(days) }} />}
      {evidence.available && <EvidenceSettingsPanel key={`${evidence.settings.evidence_mode}-${evidence.settings.task_moves_level}-${evidence.settings.task_min_verified}-${evidence.settings.task_window_days}`} settings={evidence.settings} canEdit={evidence.canEdit} saving={evidence.saving} message={evidence.message} error={evidence.error} onSave={(patch) => { void evidence.save(patch) }} />}
    </>
  )
}
