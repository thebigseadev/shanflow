// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { FONT_SIZE_RANGE, type MicPermissionStatus } from '@shared/protocol'
import { VoiceLanguageSelect } from '../lib/VoiceLanguagePicker'
import { FS_STEPS, fsPctForStep, fsStepForPct } from '../../fontScale'
import { MC_DEFAULT_PCT, MC_MAX_PCT, MC_SLIDER_STEP_PCT } from '../../mutedContrast'
import { isMacPlatform } from '../lib/keyboard'
import { chordLabel } from '../lib/chords'
import { trace } from '../lib/trace'
import { THEMES } from './options'
import { CascadeNote, ContrastSlider, PxField, Seg, SettingRow, Switch, TsizeSlider } from './controls'

const log = trace('settings')

export function GeneralPanel() {
  const themePref = useStore((s) => s.themePref)
  const setThemePref = useStore((s) => s.setThemePref)
  const density = useStore((s) => s.density)
  const setDensity = useStore((s) => s.setDensity)
  const appFontScale = useStore((s) => s.appFontScale)
  const setAppFontScale = useStore((s) => s.setAppFontScale)
  const uiFontSize = useStore((s) => s.uiFontSize)
  const contentFontSize = useStore((s) => s.contentFontSize)
  const codeFontSize = useStore((s) => s.codeFontSize)
  const setFontSize = useStore((s) => s.setFontSize)
  const mutedTextContrast = useStore((s) => s.mutedTextContrast)
  const setMutedTextContrast = useStore((s) => s.setMutedTextContrast)
  const notifyOnNeedsYou = useStore((s) => s.notifyOnNeedsYou)
  const setNotifyOnNeedsYou = useStore((s) => s.setNotifyOnNeedsYou)
  const notifyOnTurnEnd = useStore((s) => s.notifyOnTurnEnd)
  const setNotifyOnTurnEnd = useStore((s) => s.setNotifyOnTurnEnd)
  const thinkingDisplay = useStore((s) => s.thinkingDisplay)
  const setThinkingDisplay = useStore((s) => s.setThinkingDisplay)
  const workedSections = useStore((s) => s.workedSections)
  const setWorkedSections = useStore((s) => s.setWorkedSections)
  const statusMark = useStore((s) => s.statusMark)
  const setStatusMark = useStore((s) => s.setStatusMark)
  const sessionEngineIcons = useStore((s) => s.sessionEngineIcons)
  const setSessionEngineIcons = useStore((s) => s.setSessionEngineIcons)
  const revealOpenedSession = useStore((s) => s.revealOpenedSession)
  const setRevealOpenedSession = useStore((s) => s.setRevealOpenedSession)
  const suggestNextSteps = useStore((s) => s.suggestNextSteps)
  const setSuggestNextSteps = useStore((s) => s.setSuggestNextSteps)
  const speechLanguage = useStore((s) => s.speechLanguage)
  const setSpeechLanguage = useStore((s) => s.setSpeechLanguage)
  const speechFallbackProvider = useStore((s) => s.speechFallbackProvider)
  const setSpeechFallbackProvider = useStore((s) => s.setSpeechFallbackProvider)
  const [micStatus, setMicStatus] = useState<MicPermissionStatus>('unknown')

  useEffect(() => {
    const refresh = () => {
      void window.api.getMicPermission().then(setMicStatus).catch(() => setMicStatus('unknown'))
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const write = <T,>(key: string, value: T, apply: (v: T) => void): void => {
    log('write', { scope: 'app', key, value })
    apply(value)
  }

  return (
    <>
      <SettingRow
        label="Theme"
        teach="Ink is the canonical face; Drafting paper is the daylight (light) face. System follows the OS."
      >
        <Seg
          ariaLabel="Theme"
          options={THEMES}
          value={themePref}
          onChange={(v) => write('themePref', v, setThemePref)}
        />
      </SettingRow>

      <SettingRow
        label="Density"
        teach="Compact tightens rows and controls for smaller screens; Comfortable is the roomier default."
      >
        <Seg
          ariaLabel="Density"
          options={[
            { value: 'comfortable' as const, label: 'Comfortable' },
            { value: 'compact' as const, label: 'Compact' }
          ]}
          value={density}
          onChange={(v) => write('density', v, setDensity)}
        />
      </SettingRow>

      <SettingRow label="Zoom" consq="Scales the whole app">
        <TsizeSlider
          ariaLabel="Zoom"
          step={fsStepForPct(appFontScale)}
          minStep={1}
          maxStep={FS_STEPS.length}
          readout={(step) => `${fsPctForStep(step)}%`}
          onStep={(step) => write('appFontScale', fsPctForStep(step), setAppFontScale)}
        />
      </SettingRow>

      <SettingRow label="UI font size" consq="Base size for the app">
        <PxField
          ariaLabel="UI font size"
          value={uiFontSize}
          {...FONT_SIZE_RANGE.uiFontSize}
          onPx={(px) => write('uiFontSize', px, (v) => setFontSize('uiFontSize', v))}
        />
      </SettingRow>

      <SettingRow label="Content font size" consq="Messages and documents">
        <PxField
          ariaLabel="Content font size"
          value={contentFontSize}
          {...FONT_SIZE_RANGE.contentFontSize}
          onPx={(px) => write('contentFontSize', px, (v) => setFontSize('contentFontSize', v))}
        />
      </SettingRow>

      <SettingRow label="Code font size" consq="Code, diffs and the terminal">
        <PxField
          ariaLabel="Code font size"
          value={codeFontSize}
          {...FONT_SIZE_RANGE.codeFontSize}
          onPx={(px) => write('codeFontSize', px, (v) => setFontSize('codeFontSize', v))}
        />
      </SettingRow>

      <SettingRow
        label="Muted text contrast"
        teach="Lifts secondary and tertiary text toward the primary ink so it stays readable in dim rooms and at low screen brightness. Applies to every window, in both themes."
      >
        <ContrastSlider
          ariaLabel="Muted text contrast"
          pct={mutedTextContrast}
          minPct={MC_DEFAULT_PCT}
          maxPct={MC_MAX_PCT}
          stepPct={MC_SLIDER_STEP_PCT}
          onPct={(pct) => write('mutedTextContrast', pct, setMutedTextContrast)}
        />
      </SettingRow>

      <SettingRow
        label="Status line mark"
        teach="Animated shows moving dots while the agent works and the app icon while it prints its result or waits on background. Still shows the app icon the whole time."
      >
        <Seg
          ariaLabel="Status line mark"
          options={[
            { value: 'animated' as const, label: 'Animated' },
            { value: 'still' as const, label: 'Still' }
          ]}
          value={statusMark}
          onChange={(v) => write('statusMark', v, setStatusMark)}
        />
      </SettingRow>

      <SettingRow
        label="Session engine icons"
        teach={`Shown when more than one engine is signed in. On hover: on the session you point at, or on all of them while you hold ${isMacPlatform() ? '⌥' : 'Alt'}.`}
      >
        <Seg
          ariaLabel="Session engine icons"
          options={[
            { value: 'hover' as const, label: 'On hover' },
            { value: 'always' as const, label: 'Always' }
          ]}
          value={sessionEngineIcons}
          onChange={(v) => write('sessionEngineIcons', v, setSessionEngineIcons)}
        />
      </SettingRow>

      <SettingRow label="Reveal opened session in the sidebar" teach={`When you open a session from Recent or ${chordLabel('palette')}`}>
        <Switch
          ariaLabel="Reveal opened session in the sidebar"
          on={revealOpenedSession}
          onChange={(v) => write('revealOpenedSession', v, setRevealOpenedSession)}
        />
      </SettingRow>

      <SettingRow
        label="Thinking lines"
        teach="How the agent’s reasoning shows in the thread. Hidden keeps only the live line while it thinks — no records stay, though leaving Hidden brings them back (display, not deletion). Lines you open by hand stay open, whatever this is set to. The quick control lives on the thread: hover any thinking line."
      >
        <Seg
          ariaLabel="Thinking lines"
          options={[
            { value: 'hidden' as const, label: 'Hidden' },
            { value: 'collapsed' as const, label: 'Collapsed' },
            { value: 'expanded' as const, label: 'Expanded' }
          ]}
          value={thinkingDisplay}
          onChange={(v) => write('thinkingDisplay', v, setThinkingDisplay)}
        />
      </SettingRow>

      <SettingRow
        label="Worked sections"
        teach="Once a turn has answered, its work folds under “Worked for…” or stays open. Every session starts this way. Opening or closing one “Worked for…” carries on through that session."
      >
        <Seg
          ariaLabel="Worked sections"
          options={[
            { value: 'collapsed' as const, label: 'Collapsed' },
            { value: 'expanded' as const, label: 'Expanded' }
          ]}
          value={workedSections}
          onChange={(v) => write('workedSections', v, setWorkedSections)}
        />
      </SettingRow>

      <SettingRow
        label="Suggest next steps"
        teach="When a turn finishes, the agent can suggest what to do next, with a button or two. “Hide next steps” on a suggestion turns this off."
      >
        <Switch
          ariaLabel="Suggest next steps"
          on={suggestNextSteps}
          onChange={(v) => write('suggestNextSteps', v, setSuggestNextSteps)}
        />
      </SettingRow>

      <SettingRow
        label="Notify when the agent needs you"
        teach="A system notification when the app is not in front of you and needs you: a run paused on a permission or question, or a plan limit almost used up. With it off, neither one notifies. The quiet badge in the rail stays on either way."
      >
        <Switch
          ariaLabel="Notify when the agent needs you"
          on={notifyOnNeedsYou}
          onChange={(v) => write('notifyOnNeedsYou', v, setNotifyOnNeedsYou)}
        />
      </SettingRow>

      <SettingRow
        label="Notify when a session finishes"
        teach="When another session finishes or fails its turn: a notice in the app while it's in front, a system notification when it isn't."
      >
        <Switch
          ariaLabel="Notify when a session finishes"
          on={notifyOnTurnEnd}
          onChange={(v) => write('notifyOnTurnEnd', v, setNotifyOnTurnEnd)}
        />
      </SettingRow>

      <SettingRow
        label="Voice language"
        teach="Default language used for speech-to-text transcription in the composer. Choose Auto-detect or pick a specific language."
      >
        <VoiceLanguageSelect
          ariaLabel="Voice language"
          value={speechLanguage}
          onChange={(code) => write('speechLanguage', code, setSpeechLanguage)}
        />
      </SettingRow>

      <SettingRow
        label="Voice fallback for Claude"
        teach="Codex uses OpenAI and Antigravity uses Google Gemini for voice transcription. Since Claude has no native audio API, choose which configured provider to use when Claude is active."
      >
        <Seg
          ariaLabel="Voice fallback for Claude"
          options={[
            { value: 'openai' as const, label: 'OpenAI' },
            { value: 'gemini' as const, label: 'Gemini' }
          ]}
          value={speechFallbackProvider ?? 'openai'}
          onChange={(v) => write('speechFallbackProvider', v, setSpeechFallbackProvider)}
        />
      </SettingRow>

      <SettingRow
        label="Microphone access"
        teach="Required for voice input in the composer. In dev builds on macOS, permission is listed under Electron or the terminal/IDE that launched the app."
      >
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            if (micStatus === 'not-determined' || micStatus === 'unknown') {
              void window.api.requestMicPermission().then((next) => {
                setMicStatus(next)
                if (next !== 'granted') void window.api.openMicPermissionSettings()
              })
            } else {
              void window.api.openMicPermissionSettings()
            }
          }}
        >
          {micStatus === 'granted'
            ? 'Granted · System Settings'
            : micStatus === 'denied' || micStatus === 'restricted'
              ? 'Denied · Open System Settings'
              : 'Request access'}
        </button>
      </SettingRow>

      <CascadeNote>
        <b>How settings cascade:</b> app defaults → project overrides → session overrides. The nearest
        value wins; everything else says “Inherit” and shows what it inherits.
      </CascadeNote>
    </>
  )
}
