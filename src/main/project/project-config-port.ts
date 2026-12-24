// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ProjectConfigService, SandboxSources } from '../ports'
import { McpConfigWriter, type McpCli } from './mcp-config-writer'
import {
  getClaudeMd,
  saveClaudeMd,
  listMcpServers,
  readMcpOverrides,
  readEngineDisabledMcp,
  listMcpServerConfigs,
  userMcpServers,
  readSkillUsage,
  saveProjectMcpServer,
  removeProjectMcpServer,
  storedMcpEntry,
  mcpFileEntry,
  scaffoldConfigEntry,
  getMemoryInfo,
  createInstructionFile,
  getProjectVcs
} from './project-config'
import { editSandbox, sandboxStateOf } from './sandbox-settings'

export function projectConfigPort(engine: { mcpCli: McpCli; sandbox: (cwd: string) => Promise<SandboxSources> }): ProjectConfigService {
  const mcp = new McpConfigWriter(engine.mcpCli, {
    saveProject: saveProjectMcpServer,
    removeProject: removeProjectMcpServer,
    stored: storedMcpEntry,
    fileEntry: mcpFileEntry
  })
  const sandbox = async (projectPath: string) => sandboxStateOf(await engine.sandbox(projectPath))
  return {
    getClaudeMd,
    saveClaudeMd,
    listMcpServers,
    readMcpOverrides,
    readEngineDisabledMcp,
    listMcpServerConfigs,
    userMcpServers,
    readSkillUsage,
    saveMcpServer: (...args) => mcp.save(...args),
    removeMcpServer: (...args) => mcp.remove(...args),
    scaffoldConfigEntry,
    getMemoryInfo,
    createInstructionFile,
    getProjectVcs,
    getSandbox: sandbox,
    editSandbox: (projectPath, edit) => {
      editSandbox(projectPath, edit)
      return sandbox(projectPath)
    }
  }
}
