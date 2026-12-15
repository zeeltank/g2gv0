'use client'

/**
 * ROLE REQUIREMENTS — the screen that fills `jobrole_competency_map`.
 *
 * THE PROBLEM THIS EXISTS TO FIX
 *
 * Every gap, every 9-box position and every recommendation resolves against
 * `jobrole_competency_map`. It held 23 rows across the whole platform, because
 * the only writer — `POST /competency/role-map` — was reachable from the
 * Command Center quick-create menu and from nowhere else. Neither the Framework
 * screen nor the role/skill matrix could write it, so a person setting up a
 * framework produced nothing the gap engine could read.
 *
 * NO NEW WRITER. This panel calls the existing guarded endpoint.
 *
 * WHY THIS IS NOT WIRED INTO THE MATRIX
 *
 * The matrix cannot reach this table. Its rows are `s_users_skills` ids (the
 * 5,171-row flat skill library) and its columns are job role NAMES, not ids —
 * `Matrix.roles` is `string[]`. `jobrole_competency_map` needs a `jobrole_id`
 * and a `competency.id` (209 rows, the KASBA model proper). There is no
 * skill→competency resolution in the product, so wiring the matrix would mean
 * inventing one and guessing which of two populations a row belongs to.
 * The matrix keeps writing `s_user_skill_jobrole`; this panel writes the map.
 *
 * SYNC, NOT APPEND. The endpoint deletes rows absent from the payload, so this
 * panel always sends the role's complete list and reports the removal count
 * back — a silent deletion is worse than none.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Trash2, Save, AlertTriangle, Loader2, ShieldCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { EmptyState } from '@/components/ui/empty-state'
import { useAuth } from '@/hooks/use-auth'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { frameworkRights } from '@/lib/competency/framework-rights'
import { removeRoleRequirementQuestion } from '@/lib/competency/framework-ask-first-copy'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { useRoleNeeds } from '@/hooks/use-role-needs'
import { useLevelDescriptions } from '@/hooks/use-level-descriptions'
import { descriptionFor } from '@/lib/competency/level-display'
import { CmRoleNeedsView } from './cm-role-needs-view'
import { LevelDescriptionLine } from './competency-level-descriptions'
import {
  roleRequirementsService,
  type RoleRequirement,
  type RoleRequirementInput,
} from '@/services/competency/role-requirements'
import { competencyDefinitionsService } from '@/services/competency/definitions'
import { competencyLibrariesService } from '@/services/competency'

/** A row being edited. `id` is null until it has been saved once. */
interface DraftRow {
  id: number | null
  competency_id: number
  competency_name: string
  required_proficiency: number
  is_mandatory: boolean
}

const LEVELS = [1, 2, 3, 4, 5]

export function RoleRequirementsPanel({ initialRoleId = null }: { initialRoleId?: number | null } = {}) {
  const { user } = useAuth()
  // UI-3 (owner decisions 3 and 6): saving, adding and removing a requirement are drawn only for the roles the server lets use them (POST and DELETE /competency/role-map are `profile:admin,hr`),
  // and every removal of a SAVED requirement asks first. A person who may only read sees the list as text.
  const { write } = frameworkRights(user?.role)
  const { confirm, confirmDialog } = useConfirm()
  // QF18: "3 · Applied Expertise" instead of a bare "Level 3".
  const levelWords = useProficiencyNames()

  const [roles, setRoles] = useState<{ id: number; jobrole: string; department: string }[]>([])
  const [competencies, setCompetencies] = useState<{ id: number; name: string }[]>([])
  // QF16: Reconciliation rows open this panel on THEIR role (initialRoleId); everywhere else it starts with nothing picked, as before.
  const [roleId, setRoleId] = useState<number | null>(initialRoleId)
  // FO6: "What this role needs" - the read-only breakdown by Knowledge, Ability, Skill, Behaviour and Attitude, read from the SAVED requirements. Bumped after a save or a removal so it follows the table.
  const [needsRefresh, setNeedsRefresh] = useState(0)
  const needs = useRoleNeeds(roleId, needsRefresh)

  const [rows, setRows] = useState<DraftRow[]>([])
  // FO7: what each level looks like for the competencies in this list - ONE read for all of them. A competency nobody described shows nothing new.
  const descriptions = useLevelDescriptions(rows.map((r) => r.competency_id))
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [addId, setAddId] = useState<string>('')

  /* -- Sources. Roles carry ids; competencies come from the `competency`
        table, never from the flat skill library. ------------------------- */
  useEffect(() => {
    const ctx = getLaravelContext(user)
    if (!isLaravelContextReady(ctx)) return

    competencyLibrariesService.meta(ctx).then((res) => {
      const byDept = res?.data?.jobroles_by_department ?? {}
      const flat: { id: number; jobrole: string; department: string }[] = []
      for (const [department, list] of Object.entries(byDept)) {
        for (const r of list) flat.push({ id: r.id, jobrole: r.jobrole, department })
      }
      flat.sort((a, b) => a.department.localeCompare(b.department) || a.jobrole.localeCompare(b.jobrole))
      setRoles(flat)
    }).catch(() => setRoles([]))

    competencyDefinitionsService.list(ctx).then((res) => {
      setCompetencies((res?.data ?? []).map((c) => ({ id: c.id, name: c.name })))
    }).catch(() => setCompetencies([]))
  }, [user])

  /* -- Load one role's current list -------------------------------------- */
  const load = useCallback(async (id: number) => {
    const ctx = getLaravelContext(user)
    if (!isLaravelContextReady(ctx)) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const res = await roleRequirementsService.list(ctx, id)
      setRows((res?.data ?? []).map((r: RoleRequirement) => ({
        id: r.id,
        competency_id: r.competency_id,
        competency_name: r.competency_name,
        required_proficiency: r.required_proficiency,
        is_mandatory: r.is_mandatory,
      })))
    } catch {
      setError('Could not load this role’s requirements.')
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { if (roleId !== null) load(roleId) }, [roleId, load])

  /* -- Competencies not already on this role ----------------------------- */
  const available = useMemo(() => {
    const used = new Set(rows.map((r) => r.competency_id))
    return competencies.filter((c) => !used.has(c.id))
  }, [competencies, rows])

  const addRow = () => {
    const id = Number(addId)
    const comp = competencies.find((c) => c.id === id)
    if (!comp) return
    setRows((p) => [...p, { id: null, competency_id: comp.id, competency_name: comp.name, required_proficiency: 3, is_mandatory: false }])
    setAddId('')
    setNotice(null)
  }

  /**
   * DROP ONE REQUIREMENT.
   *
   * Removing a row normally just edits local state; `save` syncs and the
   * server deletes whatever is missing from the list. That works for every row
   * but the LAST one, because POST /competency/role-map validates
   * `items` as `min:1` and refuses an empty array.
   *
   * So a role with a single requirement could not be cleared at all. Removing
   * the row and pressing Save produced
   *
   *     "A role needs at least one requirement. Remove rows individually to
   *      clear it."
   *
   * — pointing at a per-row delete that did not exist anywhere in the app.
   * roleRequirementsService.remove and DELETE /competency/role-map/{id} were
   * both written and never called.
   *
   * The last persisted row therefore deletes on the server immediately, which
   * is the only route to an empty list. It is also the one case that cannot be
   * undone by pressing Cancel, so it asks first.
   */
  const dropRow = async (index: number) => {
    const target = rows[index]
    const isLastPersisted = rows.length === 1 && target?.id != null

    if (!isLastPersisted) {
      // Added a moment ago and never saved: nothing is lost, so it just goes. A SAVED one asks first (it is deleted from the role when the list is saved).
      if (target?.id != null && !(await confirm(removeRoleRequirementQuestion(target.competency_name, false)))) return
      // Unsaved, or one of several: local edit, applied by the next save.
      setRows((p) => p.filter((_, j) => j !== index))
      return
    }

    const ctx = getLaravelContext(user)
    if (!isLaravelContextReady(ctx)) return

    if (!(await confirm(removeRoleRequirementQuestion(target.competency_name, true)))) return

    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await roleRequirementsService.remove(ctx, target.id as number)
      setRows([])
      setNeedsRefresh((n) => n + 1)
      setNotice('Requirement removed. This role now has none.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The requirement could not be removed.')
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    const ctx = getLaravelContext(user)
    if (roleId === null || !isLaravelContextReady(ctx)) return
    // The server refuses an empty list (min:1). Clearing a role entirely is a
    // per-row delete, not a save — so this is stopped here with a reason
    // rather than sent to collect a 422.
    if (rows.length === 0) {
      // Reachable only by removing several rows at once, since the LAST row now
      // deletes on the server as it goes. Says what to do, not what not to do.
      setError('A role needs at least one requirement to save. Add one, or remove the remaining rows one at a time to clear the role entirely.')
      return
    }
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const items: RoleRequirementInput[] = rows.map((r) => ({
        competency_id: r.competency_id,
        required_proficiency: r.required_proficiency,
        is_mandatory: r.is_mandatory,
      }))
      const res = await roleRequirementsService.save(ctx, roleId, items)
      // `removed` is reported, never swallowed: this endpoint SYNCS, and a user
      // who dropped a row should be told the row is gone.
      const written = res.data?.written ?? 0
      const removed = res.data?.removed ?? 0
      const saved = `${written} ${written === 1 ? 'requirement' : 'requirements'} saved.`
      // The list is read again FIRST: `load` clears the notice as it starts, so a notice set before it was wiped in the same turn and "saved" was never shown (found by the UI-3 test).
      await load(roleId)
      setNotice(removed > 0 ? `${saved} ${removed} removed from this role.` : saved)
      setNeedsRefresh((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  const selectedRole = roles.find((r) => r.id === roleId)

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" aria-hidden="true" />
          <div className="text-sm text-muted-foreground">
            <p className="font-medium text-foreground">What a role requires</p>
            <p className="mt-1">
              Gap analysis, 9-box placement and learning recommendations all read this list.
              A role with nothing here produces no gaps for anyone holding it.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px]">
          <label className="block text-xs font-medium text-muted-foreground mb-1">Job role</label>
          <Select
            aria-label="Job role"
            value={roleId === null ? '' : String(roleId)}
            placeholder="Select a job role…"
            onChange={(v) => setRoleId(v ? Number(v) : null)}
            options={roles.map((r) => ({
              value: String(r.id),
              label: r.department ? `${r.department} — ${r.jobrole}` : r.jobrole,
            }))}
          />
        </div>

        {roleId !== null && write && (
          <>
            <div className="min-w-[260px]">
              <label className="block text-xs font-medium text-muted-foreground mb-1">Add a competency</label>
              <Select
                aria-label="Add a competency"
                value={addId}
                onChange={setAddId}
                disabled={available.length === 0}
                placeholder={available.length === 0 ? 'No competencies left to add' : 'Select a competency…'}
                options={available.map((c) => ({ value: String(c.id), label: c.name }))}
              />
            </div>
            <Button variant="outline" onClick={addRow} disabled={!addId} className="gap-2">
              <Plus className="w-4 h-4" aria-hidden="true" /> Add
            </Button>
            <Button onClick={save} disabled={saving || loading} className="gap-2 ml-auto">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
              Save requirements
            </Button>
          </>
        )}
      </div>

      {/*
        X-03's ruling, applied to this screen: A PICKER OVER AN EMPTY TABLE LOOKS
        LIKE A CLOSED LIST. An empty dropdown with no explanation reads as "this
        organisation has nothing and cannot have anything".

        IT NOW NAMES A DESTINATION, AND ONLY BECAUSE ONE EXISTS. The first version
        of this copy deliberately linked nowhere: the `competency` table's two
        writers had no reachable caller, so any "create one here" would have sent
        a user to a page that does not exist - turning "I do not know how" into
        "the product is broken". Competency Definitions (menu 227) was mounted
        first; the copy changed second. That order is the point.
      */}
      {competencies.length === 0 && (
        <div className="rounded-lg border border-border bg-muted/40 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-foreground" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-medium text-foreground">No competencies are defined for this organisation</p>
              <p className="mt-1 text-muted-foreground">
                Requirements are chosen from your organisation’s competency list, and that list is
                empty. Until at least one competency exists, a role cannot be given a requirement
                here and no gap can be calculated for anyone holding it.
              </p>
              <p className="mt-2 text-muted-foreground">
                Define one under <span className="font-medium text-foreground">Competency
                Library → Competency Definitions</span>, then come back to this screen.
              </p>
            </div>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-destructive flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />{error}</p>}
      {notice && <p role="status" className="text-sm text-foreground" data-testid="requirements-notice">{notice}</p>}

      {roleId === null ? (
        <EmptyState title="Select a job role" description={write ? 'Pick a role to see and edit what it requires.' : 'Pick a role to see what it requires.'} />
      ) : loading ? (
        <div role="status" aria-label="Loading requirements…" className="py-10 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin mx-auto" aria-hidden="true" /></div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No requirements yet"
          description={`Nothing is required for ${selectedRole?.jobrole ?? 'this role'}, so nobody holding it will show a gap.${write ? ' Add a competency above.' : ''}`}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left font-medium px-4 py-2">Competency</th>
                <th className="text-left font-medium px-4 py-2 w-44">Required level</th>
                <th className="text-left font-medium px-4 py-2 w-32">Mandatory</th>
                {write && <th className="w-16 px-4 py-2"><span className="sr-only">Remove</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <Fragment key={r.competency_id}>
                <tr className="border-t border-border">
                  <td className="px-4 py-2">{r.competency_name}</td>
                  <td className="px-4 py-2">
                    {write ? (
                      <Select
                        aria-label={`Required level for ${r.competency_name}`}
                        value={String(r.required_proficiency)}
                        onChange={(v) => setRows((p) => p.map((x, j) => j === i ? { ...x, required_proficiency: Number(v) } : x))}
                        options={LEVELS.map((l) => ({ value: String(l), label: `${l} · ${levelWords[l] ?? `Level ${l}`}` }))}
                      />
                    ) : (
                      <span data-testid={`requirement-level-${r.competency_id}`}>{`${r.required_proficiency} · ${levelWords[r.required_proficiency] ?? `Level ${r.required_proficiency}`}`}</span>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {write ? (
                      <Checkbox
                        aria-label={`Mandatory: ${r.competency_name}`}
                        checked={r.is_mandatory}
                        onCheckedChange={(on) => setRows((p) => p.map((x, j) => j === i ? { ...x, is_mandatory: on } : x))}
                      />
                    ) : (
                      <span>{r.is_mandatory ? 'Mandatory' : '—'}</span>
                    )}
                  </td>
                  {write && (
                    <td className="px-4 py-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={saving}
                        onClick={() => dropRow(i)}
                        aria-label={`Remove ${r.competency_name}`}
                        title={rows.length === 1 && r.id != null
                          ? 'Delete this requirement now - it is the last one on this role'
                          : 'Remove from this role (applied when you save)'}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" aria-hidden="true" />
                      </Button>
                    </td>
                  )}
                </tr>
                {/* FO7: what the chosen required level looks like for THIS competency, one quiet line under the row's control; nothing when it has no description for that level. */}
                {descriptionFor(descriptions, r.competency_id, r.required_proficiency) !== null && (
                  <tr>
                    <td colSpan={write ? 4 : 3} className="px-4 pb-2">
                      <LevelDescriptionLine level={r.required_proficiency} text={descriptionFor(descriptions, r.competency_id, r.required_proficiency)} names={levelWords} testId={`role-level-line-${r.competency_id}`} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {write && (
            <p className="px-4 py-2 text-xs text-muted-foreground border-t border-border">
              Saving replaces this role’s whole list. Rows you remove here are deleted when you save —
              except the last one, which is deleted straight away, because a role cannot be saved with an empty list.
            </p>
          )}
        </div>
      )}

      {/* FO6: what the chosen role needs, by Knowledge, Ability, Skill, Behaviour and Attitude. Read only; no new screen, the same panel. */}
      {roleId !== null && (
        <CmRoleNeedsView scope="role" loading={needs.loading} error={needs.error} onRetry={needs.retry} data={needs.data} levelWords={levelWords} />
      )}

      {confirmDialog}
    </div>
  )
}
