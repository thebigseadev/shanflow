// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { hiddenLabel, hidesText, shownParts } from '@shared/card-values'
import { useT } from '../../../i18n'

export function Codes({ text }: { text: string }) {
  return shownParts(text).map((part, i) =>
    typeof part === 'string' ? (
      part
    ) : (
      <span key={i} className="dc-hid">
        {hiddenLabel(part)}
      </span>
    )
  )
}

export function WarnMark() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <path d="M8 1.6L1 14h14L8 1.6zM8 6.4v3.1M8 11.6v.1" />
    </svg>
  )
}

export function HiddenNote({ of }: { of: unknown }) {
  const t = useT()
  if (!hidesText(of)) return null
  return (
    <div className="dc-note marked">
      <WarnMark />
      {t('thread.approval.hiddenCodes')}
    </div>
  )
}
