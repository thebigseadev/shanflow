// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { DiffLine, InlineDoc } from '@shared/protocol'

export type PanelFacet = 'details' | 'changes' | 'tasks' | 'terminal' | 'files' | 'browser' | 'asides' | 'board' | 'sessionMap' | 'messages'

export interface GlanceTarget {
  path: string
  line?: number | undefined
  inline?: InlineDoc | undefined
  diff?: DiffLine[] | undefined
  walk?: { pics: GlancePic[]; at: number } | undefined
  messages?: { list: GlanceMessage[]; at: number } | undefined
}

export interface GlanceMessage {
  id: string
  label: string
  text: string
  reply: boolean
}

export interface GlancePic {
  src: string
  label: string
  full?: string | undefined
}

export interface FilesFile {
  path: string
  line?: number | undefined
  compare?: string | undefined
  rendered?: boolean | undefined
}

export type ReviewOpenIntent = 'commit' | 'pr' | { file: string; change?: number }

export type SettingsTab =
  | 'general'
  | 'engines'
  | 'claude'
  | 'codex'
  | 'antigravity'
  | 'permissions'
  | 'phone'
  | 'skillsapp'
  | 'mcpapp'
  | 'pluginsapp'
  | 'hooksapp'
  | 'connapp'
  | 'browserapp'
  | 'shortcuts'
  | 'privacy'
  | 'project'
  | 'projpermissions'
  | 'projinstructions'
  | 'skillsproj'
  | 'mcpproj'
  | 'pluginsproj'
  | 'hooksproj'
  | 'browserproj'
  | 'boardproj'
  | 'archivedproj'

export type SettingsScope = 'app' | 'project'
