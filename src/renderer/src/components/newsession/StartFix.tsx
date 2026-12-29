// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import type { State } from '../../store/types'
import type { AgentEngine, ExternalEngine } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import { ANTHROPIC_KEY_REFUSED_TITLE, CODEX_SIGN_IN_TITLE } from '@shared/sign-in-title'
import { engineNeed } from '../../store/engine-ready'
import { claudeKeyRefused } from '../../store/sign-in-state'
import { newEngineView, newViewEngine, startBlocked } from '../composer/engine-models'
import { BUTTON, checkKindFor } from '../engines/engine-copy'
import { agyOutdated, engineReason } from '../engines/engine-words'
import { keyTip } from '../lib/chords'
import { trace } from '../lib/trace'
import type { MessageKey } from '@shared/i18n'
import { getT } from '../../i18n'

const log = trace('app')

type Fix = 'sign-in' | 'key' | 'settings' | 'check' | 'update'
export type StartFixKind = `${AgentEngine}-${Fix}`

export function startFixKind(s: State): StartFixKind | null {
  if (!s.activeId && engineNeed(s, newViewEngine(s)) === 'sign-in') return `${newViewEngine(s)}-sign-in`
  if (!s.activeId && newViewEngine(s) === 'claude' && claudeKeyRefused(s)) return 'claude-key'
  const engine = newEngineView(s)
  if (!engine || !startBlocked(s)) return null
  const auth = s.engineAuth[engine]!
  const state = auth.state
  if (agyOutdated(auth)) return `${engine}-update`
  const fix: Fix = state === 'unsupported' ? 'settings' : state === 'cant-start' ? 'check' : engine === 'codex' ? 'key' : 'check'
  return `${engine}-${fix}`
}

function parse(kind: StartFixKind): [ExternalEngine, Fix] {
  const at = kind.indexOf('-')
  return [kind.slice(0, at) as ExternalEngine, kind.slice(at + 1) as Fix]
}

const LABEL: Record<Fix, MessageKey> = {
  'sign-in': 'chrome.startFix.signIn',
  key: 'chrome.engine.useAnotherKey',
  settings: 'chrome.engine.button.settings',
  check: 'chrome.engine.button.check',
  update: 'chrome.startFix.update'
}

function tipFor(kind: StartFixKind, s: State): string {
  const [engine, fix] = parse(kind)
  if (fix === 'sign-in') return getT()('chrome.startFix.notSignedIn', { engine: ENGINE_NAME[engine] })
  if (fix === 'key') return `${kind === 'claude-key' ? ANTHROPIC_KEY_REFUSED_TITLE : getT()(CODEX_SIGN_IN_TITLE.key)}.`
  return (engineReason(s.engineAuth[engine]!) ?? '').replace(/`/g, '')
}

function act(kind: StartFixKind, s: State): void {
  const [engine, fix] = parse(kind)
  if (fix === 'sign-in') return s.openSignIn('new-session', { engine })
  if (kind === 'claude-key') return s.openKeyForm('new-session')
  if (fix === 'key') return s.openSignIn('new-session', { engine: 'codex', tab: 'apiKey' })
  if (fix === 'settings') return s.openSettings(engine)
  if (!s.engineChecking[engine]) void s.checkEngineAgain(checkKindFor(s.engineAuth[engine]?.state, engine), engine)
}

export function runStartFix(kind: StartFixKind): void {
  log('start-fix', { kind })
  act(kind, useStore.getState())
}

export function StartFixSeat({ kind }: { kind: StartFixKind }) {
  const tip = useStore((s) => tipFor(kind, s))
  const checking = useStore((s) => (kind.endsWith('-check') || kind.endsWith('-update')) && !!s.engineChecking[parse(kind)[0]])
  return (
    <button
      type="button"
      className="start-fix"
      data-tip={tip}
      {...keyTip('send')}
      disabled={checking}
      onClick={() => runStartFix(kind)}
    >
      {checking ? (kind.endsWith('-update') ? getT()('chrome.engine.agy.updating') : BUTTON.checking) : getT()(LABEL[parse(kind)[1]])}
    </button>
  )
}
