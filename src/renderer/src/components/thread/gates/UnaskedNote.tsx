// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PermissionMode } from '@shared/protocol'
import { modeWord } from '@shared/session-words'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'
import { DcRecord } from './DecisionCard'

export function FolderNote() {
  const t = useT()
  return (
    <DcRecord kind="shield" tone="tells">
      {t('thread.user.folderNotAdded')}
    </DcRecord>
  )
}

export function UnaskedNote({ mode }: { mode: PermissionMode }) {
  const t = useT()
  return (
    <DcRecord kind="shield" tone="tells">
      {richT(t, 'thread.user.commandsUnasked', { mode: <b>{modeWord(t, mode, 'antigravity')}</b> })}
    </DcRecord>
  )
}
