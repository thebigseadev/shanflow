// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { dropRows, ROW_KEY } from './row-keys'
import type { Persistence } from './store'

export interface PermissionPolicy {
  projectPath: string
  toolName: string
  decision: 'allow' | 'deny'
  savedFrom?: string | undefined
  savedAt?: number | undefined
}

export class PoliciesStore {
  public constructor(private readonly persist: Persistence) {}

  private get data(): Persistence['data'] {
    return this.persist.data
  }

  public findPolicy(projectPath: string, toolName: string): PermissionPolicy | undefined {
    return this.data.permissionPolicies.find(
      (p) => p.projectPath === projectPath && p.toolName === toolName
    )
  }

  public savePolicy(policy: PermissionPolicy): void {
    const i = this.data.permissionPolicies.findIndex(
      (p) => p.projectPath === policy.projectPath && p.toolName === policy.toolName
    )
    if (i >= 0) this.data.permissionPolicies[i] = policy
    else this.data.permissionPolicies.push(policy)
    this.persist.save('permissionPolicies', ROW_KEY.permissionPolicies(policy))
  }

  public listPolicies(projectPath: string): PermissionPolicy[] {
    return this.data.permissionPolicies.filter((p) => p.projectPath === projectPath)
  }

  public removePolicy(projectPath: string, toolName: string): void {
    dropRows(this.persist, 'permissionPolicies', (p) => p.projectPath === projectPath && p.toolName === toolName)
  }
}
