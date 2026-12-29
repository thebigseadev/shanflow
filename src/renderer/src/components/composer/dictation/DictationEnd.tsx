// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { DictationSeat } from './DictationSeat'
import { RecordingRow } from './RecordingRow'
import type { DictationVM } from './useDictation'

export function DictationEnd({ d, children }: { d: DictationVM; children: ReactNode }) {
  const recording = d.phase !== 'off'
  return (
    <div className={`bar-end${recording ? ' recording' : ''}`}>
      {recording ? <RecordingRow settling={d.phase === 'settling'} onStop={d.stop} /> : <DictationSeat d={d} />}
      {children}
    </div>
  )
}
