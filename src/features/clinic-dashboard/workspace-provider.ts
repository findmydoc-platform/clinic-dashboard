import type { ClinicDashboardWorkspaceInput } from "./workspace/model/workspace-input"

export type ClinicDashboardWorkspaceProvider = Readonly<{
  loadWorkspace: () => Promise<ClinicDashboardWorkspaceInput>
}>
