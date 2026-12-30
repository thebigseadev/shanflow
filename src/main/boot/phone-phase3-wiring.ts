// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINE_IDS } from '@shared/engines'
import type { AgentEvent } from '@shared/protocol'
import { mainT } from '../i18n/main-translator'
import type { HandlerContext } from '../ipc/handler-context'
import { phase3Handlers, type Phase3Deps } from '../phone/phase3-handlers'
import { phase4Handlers } from '../phone/phase4-handlers'
import { sessionLabels } from '../phone/session-labels'
import type { PhoneHandlers, PhoneOnlyHandlers } from '../phone/rpc-router'

type Ctx = Pick<HandlerContext, 'manager' | 'projectStore' | 'settingsStore' | 'claudeSignIn' | 'codexEngine' | 'antigravityEngine' | 'supportedModels' | 'workspaceStore' | 'providers'>
type DesktopHandlers = Omit<PhoneHandlers, keyof PhoneOnlyHandlers>

export function withPhase3(desktop: () => DesktopHandlers, ctx: () => Ctx, emit: (e: AgentEvent) => void): () => PhoneHandlers {
  let all: PhoneHandlers | undefined
  return () =>
    (all ??= {
      ...desktop(),
      ...phoneSend(ctx()),
      ...phase3Handlers(phase3Deps(ctx(), desktop(), emit)),
      ...phase4(ctx(), emit),
      getSessionLabels: labels(ctx()),
      getWorkspaces: () => ctx().workspaceStore.listWorkspaces()
    })
}

export const phoneSend = (c: Pick<Ctx, 'manager'>): Pick<PhoneHandlers, 'sendPrompt'> => ({
  sendPrompt: (sessionId, prompt, { attachments, clientMsgId, steer } = {}) =>
    c.manager.engine.sendPrompt(sessionId, prompt, {}, { attachments, clientMsgId, delivery: steer ? 'steer' : 'queue', fromPhone: true })
})

function labels(c: Ctx): PhoneOnlyHandlers['getSessionLabels'] {
  return async (sessions) => {
    const t = mainT()
    return sessionLabels(sessions, { optionsOf: (s) => c.manager.optionsOf(s), models: await c.supportedModels(), t: (key, params) => t.t(key, params) })
  }
}

function phase3Deps(c: Ctx, h: DesktopHandlers, emit: (e: AgentEvent) => void): Phase3Deps {
  return {
    session: (id) => c.manager.listSessions().find((s) => s.id === id),
    project: (id) => c.projectStore.getProject(id),
    timeline: c.manager.timeline,
    appTier: () => c.settingsStore.getSettings(),
    modeOf: (s) => c.manager.permissionModeOf(s),
    engines: () => engines(c),
    newSessionEngine: () => c.settingsStore.getSettings().newSessionEngine,
    createSession: (projectId, engine) => c.manager.createSession(projectId, undefined, undefined, engine === 'claude' ? undefined : { engine }),
    sendPrompt: async (sessionId, prompt, clientMsgId) => h.sendPrompt(sessionId, prompt, { clientMsgId }),
    refreshed: () => emit({ type: 'sessions.refreshed' }),
    saveOptions: (id, options) => c.settingsStore.saveSessionOptions(id, options),
    models: () => c.supportedModels(),
    t: (key, params) => mainT().t(key, params)
  }
}

function phase4(c: Ctx, emit: (e: AgentEvent) => void): ReturnType<typeof phase4Handlers> {
  return phase4Handlers({
    session: (id) => c.manager.listSessions().find((s) => s.id === id),
    optionsOf: (s) => c.manager.optionsOf(s),
    models: () => c.supportedModels(),
    t: (key, params) => mainT().t(key, params),
    saveOptions: (id, patch) => c.settingsStore.saveSessionOptions(id, patch),
    setMode: (id, mode) => c.manager.setSessionMode(id, mode),
    running: (id) => c.manager.hasActiveTurn(id),
    emit
  })
}

async function engines(c: Ctx): ReturnType<Phase3Deps['engines']> {
  const claude = await c.claudeSignIn.status().catch(() => null)
  const external = { codex: c.codexEngine, antigravity: c.antigravityEngine }
  return Promise.all(
    ENGINE_IDS.map(async (engine) => {
      if (engine === 'claude') return { engine, installed: true, signedIn: !!claude?.signedIn || c.providers.hasKey('claude') }
      const state = (await external[engine]?.auth().catch(() => null))?.state
      return { engine, installed: !!state && state !== 'missing', signedIn: state === 'ready' }
    })
  )
}
