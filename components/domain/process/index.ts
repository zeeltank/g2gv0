'use client'

/**
 * The Process builder's screens, for the places that mount them: the Platform Services pages, a module's tab, and a department's Process tab.
 *
 * `ProcessHub` and `ProcessWorkspace` take `{ scope, moduleKey, departmentId, canManage }`, so one implementation serves every entry point; `ProcessRunView` is the page of one
 * run, reachable by anyone who holds a step of it; `StepRail` is the small picture that says where a process or a run stands, wherever one is summarised.
 */
export { ProcessHub, type ProcessHubProps } from './hub/process-hub'
export { ProcessWorkspace, WORKSPACE_TABS, type ProcessWorkspaceProps } from './workspace/process-workspace'
export { ProcessRunView, type ProcessRunViewProps } from './run/process-run-view'
export { StepRail } from './step-rail'
export type { HubQuery } from '@/lib/process/hub-query'
export type { PeopleSource, DocumentsSource } from './people'
