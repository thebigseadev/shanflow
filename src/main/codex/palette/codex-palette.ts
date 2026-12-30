// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentSummary, EngineSkill } from '@shared/protocol'
import type { EnginePalette, FolderTrusted } from '../../ports'
import type { SkillMetadata } from '../server/protocol/v2/SkillMetadata'
import type { RpcConnection } from '../server/rpc'
import { CodexAgentRoles } from './agent-roles'

const skillOf = (s: SkillMetadata): EngineSkill => ({
  name: s.name,
  description: s.interface?.shortDescription ?? s.shortDescription ?? s.description,
  scope: s.scope,
  path: s.path,
  enabled: s.enabled,
  ...(s.pluginId ? { plugin: s.pluginId } : {})
})

export class CodexPalette implements EnginePalette {
  private readonly roles: CodexAgentRoles

  public constructor(private readonly rpc: () => Promise<RpcConnection>, folderTrusted: FolderTrusted) {
    this.roles = new CodexAgentRoles(rpc, folderTrusted)
  }

  public async skills(cwd: string): Promise<EngineSkill[]> {
    const { data } = await (await this.rpc()).request('skills/list', { cwds: [cwd] })
    return data.flatMap((entry) => entry.skills.map(skillOf))
  }

  public async setSkillEnabled(path: string, enabled: boolean): Promise<void> {
    const { effectiveEnabled } = await (await this.rpc()).request('skills/config/write', { path, enabled })
    if (effectiveEnabled !== enabled) throw new Error(`Codex kept the skill ${effectiveEnabled ? 'on' : 'off'}`)
  }

  public agents(cwd: string): Promise<AgentSummary[]> {
    return this.roles.list(cwd)
  }
}
