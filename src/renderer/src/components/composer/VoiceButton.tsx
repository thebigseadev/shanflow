// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createPortal } from 'react-dom'
import { speechLanguageBadge, speechLanguageEntry } from '@shared/speech'
import { useStore } from '../../store'
import { Mic, Stop } from '../icons'
import { VoiceLanguageMenu } from '../lib/VoiceLanguagePicker'
import { useDropdown } from './useDropdown'
import type { PillMenu } from './pill-menu'
import type { VoiceInputVM } from './useVoiceInput'

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

export function VoiceButton({
  voice,
  pillMenu,
  setPillMenu
}: {
  voice: VoiceInputVM
  pillMenu: PillMenu
  setPillMenu: (fn: (m: PillMenu) => PillMenu) => void
}) {
  const speechLanguage = useStore((s) => s.speechLanguage)
  const setSpeechLanguage = useStore((s) => s.setSpeechLanguage)
  const statusMark = useStore((s) => s.statusMark)
  const { triggerRef, style } = useDropdown(pillMenu === 'voice', 256)

  const isRecording = voice.phase === 'recording'
  const isBusy = voice.phase === 'requesting' || voice.phase === 'transcribing'
  const langEntry = speechLanguageEntry(speechLanguage)
  const badge = speechLanguageBadge(speechLanguage)

  const tip = isRecording
    ? 'Stop recording and transcribe (Esc to cancel)'
    : voice.phase === 'transcribing'
      ? 'Transcribing voice input…'
      : voice.phase === 'requesting'
        ? 'Requesting microphone permission…'
        : `Voice input (${langEntry.label})`

  return (
    <div className="voice-ctl">
      <button
        ref={triggerRef}
        type="button"
        className="voice-lang-btn"
        data-tip={`Voice language: ${langEntry.label}`}
        aria-label={`Voice language: ${langEntry.label}`}
        aria-haspopup="menu"
        aria-expanded={pillMenu === 'voice'}
        disabled={isRecording || isBusy}
        onClick={() => setPillMenu((m) => (m === 'voice' ? null : 'voice'))}
      >
        {badge}
      </button>
      <button
        type="button"
        className={`icon-btn voice-btn${isRecording ? ' recording' : ''}${isBusy ? ' busy' : ''}${statusMark === 'still' ? ' still' : ''}`}
        data-tip={tip}
        aria-label={tip}
        aria-pressed={isRecording}
        disabled={isBusy}
        onClick={() => {
          if (pillMenu === 'voice') setPillMenu(() => null)
          voice.toggle()
        }}
      >
        {isRecording ? (
          <>
            <Stop />
            <span className="voice-time">{formatElapsed(voice.elapsedSec)}</span>
          </>
        ) : voice.phase === 'transcribing' ? (
          <span className="voice-spin" aria-hidden="true" />
        ) : (
          <Mic />
        )}
      </button>
      {pillMenu === 'voice' &&
        style &&
        createPortal(
          <VoiceLanguageMenu
            value={speechLanguage}
            onSelect={setSpeechLanguage}
            onClose={() => setPillMenu(() => null)}
            style={style}
          />,
          document.body
        )}
    </div>
  )
}
