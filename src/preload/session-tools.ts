// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BridgeFn, SessionToolsApi } from '@shared/protocol'
import { command } from './command'

export const sessionToolCommands: { [K in keyof SessionToolsApi]: BridgeFn<K> } = {
  addSessionDir: command('addSessionDir'),
  removeSessionDir: command('removeSessionDir'),
  pickFolder: command('pickFolder'),
  askNewSessionFolder: command('askNewSessionFolder'),
  exportSession: command('exportSession'),
  listOutputStyles: command('listOutputStyles'),
  readSkillDoctor: command('readSkillDoctor')
}
