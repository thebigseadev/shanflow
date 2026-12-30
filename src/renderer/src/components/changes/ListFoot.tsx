// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RecapMode } from '@shared/protocol'
import { RecapRow } from './RecapRow'

export function ListFoot({ sessionId, door, recap, onModeChange }: {
  sessionId: string
  door: React.ReactNode
  recap: boolean
  onModeChange: (mode: RecapMode) => void
}): React.JSX.Element {
  if (recap) return <RecapRow sessionId={sessionId} onModeChange={onModeChange} door={door} />
  return (
    <div className="panel-recap crc-foot">
      <div className="crc-row">{door}</div>
    </div>
  )
}
