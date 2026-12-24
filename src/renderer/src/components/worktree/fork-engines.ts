// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEngine } from '@shared/protocol'
import { carryTargets } from '@shared/engines'
import { engineNeed, type TileState } from '../../store/engine-ready'
import { engineAvailable } from '../composer/engine-models'

export function forkEngines(s: TileState, own: AgentEngine): AgentEngine[] {
  return [own, ...carryTargets(own)].filter((e) => engineAvailable(s, e) && !engineNeed(s, e))
}
