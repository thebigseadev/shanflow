// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { FONT_SIZE_RANGE, type MicPermissionStatus } from '@shared/protocol'
import { VoiceLanguageSelect } from '../lib/VoiceLanguagePicker'
import { FS_STEPS, fsPctForStep, fsStepForPct } from '../../fontScale'
import { MC_DEFAULT_PCT, MC_MAX_PCT, MC_SLIDER_STEP_PCT } from '../../mutedContrast'
import { isMacPlatform } from '../lib/keyboard'
import { chordLabel } from '../lib/chords'
import { useT } from '../../i18n'
import { trace } from '../lib/trace'
import { THEMES } from './options'
import { LanguageRow } from './LanguageRow'
import { richT } from '../../i18n/rich'
import { CascadeNote, ContrastSlider, PxField, SettingRow, TsizeSlider } from './controls'
import { Segmented, Switch } from '../controls'

const log = trace('settings')

export function GeneralPanel() {
  const t = useT()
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
  const showOutsideWorktrees = useStore((s) => s.showOutsideWorktrees)
  const setShowOutsideWorktrees = useStore((s) => s.setShowOutsideWorktrees)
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
      <LanguageRow />

      <SettingRow label={t('settings.general.theme.label')} teach={t('settings.general.theme.teach')}>
        <Segmented
          ariaLabel={t('settings.general.theme.label')}
          options={THEMES}
          value={themePref}
          onChange={(v) => write('themePref', v, setThemePref)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.density.label')} teach={t('settings.general.density.teach')}>
        <Segmented
          ariaLabel={t('settings.general.density.label')}
          options={[
            { value: 'comfortable' as const, label: t('settings.general.density.comfortable') },
            { value: 'compact' as const, label: t('settings.general.density.compact') }
          ]}
          value={density}
          onChange={(v) => write('density', v, setDensity)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.zoom.label')} consq={t('settings.general.zoom.consq')}>
        <TsizeSlider
          ariaLabel={t('settings.general.zoom.label')}
          step={fsStepForPct(appFontScale)}
          minStep={1}
          maxStep={FS_STEPS.length}
          readout={(step) => `${fsPctForStep(step)}%`}
          onStep={(step) => write('appFontScale', fsPctForStep(step), setAppFontScale)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.uiFont.label')} consq={t('settings.general.uiFont.consq')}>
        <PxField
          ariaLabel={t('settings.general.uiFont.label')}
          value={uiFontSize}
          {...FONT_SIZE_RANGE.uiFontSize}
          onPx={(px) => write('uiFontSize', px, (v) => setFontSize('uiFontSize', v))}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.contentFont.label')} consq={t('settings.general.contentFont.consq')}>
        <PxField
          ariaLabel={t('settings.general.contentFont.label')}
          value={contentFontSize}
          {...FONT_SIZE_RANGE.contentFontSize}
          onPx={(px) => write('contentFontSize', px, (v) => setFontSize('contentFontSize', v))}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.codeFont.label')} consq={t('settings.general.codeFont.consq')}>
        <PxField
          ariaLabel={t('settings.general.codeFont.label')}
          value={codeFontSize}
          {...FONT_SIZE_RANGE.codeFontSize}
          onPx={(px) => write('codeFontSize', px, (v) => setFontSize('codeFontSize', v))}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.contrast.label')} teach={t('settings.general.contrast.teach')}>
        <ContrastSlider
          ariaLabel={t('settings.general.contrast.label')}
          pct={mutedTextContrast}
          minPct={MC_DEFAULT_PCT}
          maxPct={MC_MAX_PCT}
          stepPct={MC_SLIDER_STEP_PCT}
          onPct={(pct) => write('mutedTextContrast', pct, setMutedTextContrast)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.statusMark.label')} teach={t('settings.general.statusMark.teach')}>
        <Segmented
          ariaLabel={t('settings.general.statusMark.label')}
          options={[
            { value: 'animated' as const, label: t('settings.general.statusMark.animated') },
            { value: 'still' as const, label: t('settings.general.statusMark.still') }
          ]}
          value={statusMark}
          onChange={(v) => write('statusMark', v, setStatusMark)}
        />
      </SettingRow>

      <SettingRow
        label={t('settings.general.engineIcons.label')}
        teach={t('settings.general.engineIcons.teach', { key: isMacPlatform() ? '⌥' : 'Alt' })}
      >
        <Segmented
          ariaLabel={t('settings.general.engineIcons.label')}
          options={[
            { value: 'hover' as const, label: t('settings.general.engineIcons.hover') },
            { value: 'always' as const, label: t('settings.general.engineIcons.always') }
          ]}
          value={sessionEngineIcons}
          onChange={(v) => write('sessionEngineIcons', v, setSessionEngineIcons)}
        />
      </SettingRow>

      <SettingRow
        label={t('settings.general.reveal.label')}
        teach={t('settings.general.reveal.teach', { chord: chordLabel('palette') })}
      >
        <Switch
          ariaLabel={t('settings.general.reveal.label')}
          on={revealOpenedSession}
          onChange={(v) => write('revealOpenedSession', v, setRevealOpenedSession)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.outsideWorktrees.label')} teach={t('settings.general.outsideWorktrees.teach')}>
        <Switch
          ariaLabel={t('settings.general.outsideWorktrees.label')}
          on={showOutsideWorktrees}
          onChange={(v) => write('showOutsideWorktrees', v, setShowOutsideWorktrees)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.thinking.label')} teach={t('settings.general.thinking.teach')}>
        <Segmented
          ariaLabel={t('settings.general.thinking.label')}
          options={[
            { value: 'hidden' as const, label: t('settings.general.thinking.hidden') },
            { value: 'collapsed' as const, label: t('settings.general.collapsed') },
            { value: 'expanded' as const, label: t('settings.general.expanded') }
          ]}
          value={thinkingDisplay}
          onChange={(v) => write('thinkingDisplay', v, setThinkingDisplay)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.worked.label')} teach={t('settings.general.worked.teach')}>
        <Segmented
          ariaLabel={t('settings.general.worked.label')}
          options={[
            { value: 'collapsed' as const, label: t('settings.general.collapsed') },
            { value: 'expanded' as const, label: t('settings.general.expanded') }
          ]}
          value={workedSections}
          onChange={(v) => write('workedSections', v, setWorkedSections)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.suggest.label')} teach={t('settings.general.suggest.teach')}>
        <Switch
          ariaLabel={t('settings.general.suggest.label')}
          on={suggestNextSteps}
          onChange={(v) => write('suggestNextSteps', v, setSuggestNextSteps)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.notifyNeeds.label')} teach={t('settings.general.notifyNeeds.teach')}>
        <Switch
          ariaLabel={t('settings.general.notifyNeeds.label')}
          on={notifyOnNeedsYou}
          onChange={(v) => write('notifyOnNeedsYou', v, setNotifyOnNeedsYou)}
        />
      </SettingRow>

      <SettingRow label={t('settings.general.notifyEnd.label')} teach={t('settings.general.notifyEnd.teach')}>
        <Switch
          ariaLabel={t('settings.general.notifyEnd.label')}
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
        <Segmented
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
        {richT(t, 'settings.general.cascade.body', { head: <b>{t('settings.general.cascade.head')}</b> })}
      </CascadeNote>
    </>
  )
}
