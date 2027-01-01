// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { KeyboardEvent } from 'react'
import type { BoardStage } from '@shared/protocol'
import { BOARD_STAGE_WORDS_MAX } from '@shared/board/board-setup'
import { useT } from '../../i18n'
import { isComposing } from '../lib/keyboard'
import { keepOneParagraph } from '../lib/one-paragraph'

export interface BoardStageWordsProps {
  stage: BoardStage
  autoFocus: boolean
  onCommit: (text: string) => void
}

export function BoardStageWords({ stage: { name, description = '' }, autoFocus, onCommit }: BoardStageWordsProps) {
  const t = useT()
  const leaveByKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((e.key !== 'Enter' && e.key !== 'Escape') || isComposing(e)) return
    e.preventDefault()
    if (e.key === 'Escape') e.currentTarget.value = description
    e.currentTarget.closest('.bds-row')!.querySelector<HTMLElement>('.sx-more')!.focus()
  }
  return (
    <textarea
      className="field bds-words"
      rows={1}
      maxLength={BOARD_STAGE_WORDS_MAX}
      defaultValue={description}
      autoFocus={autoFocus}
      placeholder={t('board-settings.words')}
      aria-label={t('board-settings.wordsFor', { stage: name })}
      onInput={keepOneParagraph}
      onKeyDown={leaveByKey}
      onBlur={(e) => onCommit(e.currentTarget.value)}
    />
  )
}
