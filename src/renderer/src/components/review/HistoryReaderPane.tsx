// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { commitFile } from '../../review/history/CommitReader'
import { HistoryReader } from '../../review/history/HistoryReader'
import { shownDiff } from '../../review/history/historyModel'
import { useReaderPrefs } from './TimePointReader'
import { useStoreHistory } from './useHistoryVm'
import { usePickedFindings } from './findings/useFindingsForReader'

export function useHistoryOn(): boolean {
  return useStore((s) => s.gitHistory?.shown != null && s.gitHistory.sessionId === s.activeId)
}

export function HistoryReaderPane(): React.JSX.Element {
  const prefs = useReaderPrefs()
  const activeId = useStore((s) => s.activeId)
  const history = useStoreHistory(activeId)
  const file = commitFile(history.state)
  const { findings } = usePickedFindings(activeId, {
    listed: shownDiff(history.state)?.files,
    picked: history.state?.file,
    shown: file?.path,
    ownHead: true
  })
  return <HistoryReader sessionId={activeId} history={history} prefs={prefs} findings={findings} />
}
