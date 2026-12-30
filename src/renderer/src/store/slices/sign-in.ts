// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ClaudeRefusal, EngineState, UsageDimValue } from '@shared/protocol'
import { EXTERNAL_ENGINES } from '@shared/engines'
import type { Slice, StoreGet, StoreSet } from './kit'
import type { State } from '../types'
import { trace } from '../../components/lib/trace'
import { usage } from '../../usage'
import { claudeKeySaved, claudeSignedOut, signInNeed } from '../sign-in-state'

const api = window.api
const log = trace('store')

type SignOutFlags = { signOut?: true | undefined; switching?: true | undefined }
export type SignInTarget =
  | ({ engine: 'claude'; tab?: 'apiKey' | undefined; toPlan?: true | undefined } & SignOutFlags)
  | ({ engine: 'codex'; tab?: 'chatgpt' | 'apiKey' | undefined } & SignOutFlags)
  | ({ engine: 'antigravity'; verify?: true | undefined } & SignOutFlags)

export interface SignInSlice {
  claudeSignedIn: boolean | null
  codexFreshLogin: boolean
  codexKeyRejected: boolean
  claudeRefused: ClaudeRefusal | null
  signIn: SignInTarget | null
  keySheet: boolean
  keyStuck: boolean
  checkClaudeSignIn(recheck?: 'read'): Promise<boolean | null>
  markClaudeSignedIn(): void
  markCodexSignedIn(): void
  signOut(engine: 'claude' | 'codex'): Promise<boolean>
  openSignIn(entry: UsageDimValue<'entry'>, target?: SignInTarget): void
  closeSignIn(): void
  openKeyForm(entry: UsageDimValue<'entry'>): void
  closeKeySheet(): void
  dropClaudeKey(): Promise<boolean>
}

const signedIn = (set: StoreSet, get: StoreGet, email?: string, fresh = false): void => {
  const { claudeSignedIn: was, authError } = get()
  const shown = get().account.claude?.email
  set((s) => ({
    claudeSignedIn: true,
    authError: null,
    claudeRefused: s.claudeRefused === 'org-ended' ? null : s.claudeRefused,
    signIn: s.signIn?.engine === 'claude' && !s.signIn.signOut && !s.signIn.toPlan ? null : s.signIn
  }))
  if (!fresh && was !== false && !authError && !(email && shown && email !== shown)) return
  void get().refreshAccount()
  api
    .getSupportedModels()
    .then((models) => {
      if (models.length > 0) get().setSupportedModels(models)
      return get().refreshAccount()
    })
    .catch((err: unknown) => log.warn('getSupportedModels-failed', { err: String(err) }))
}

let inFlight: Promise<boolean | null> | null = null

export const createSignInSlice: Slice<SignInSlice> = (set, get) => ({
  claudeSignedIn: null,
  codexFreshLogin: false,
  codexKeyRejected: false,
  claudeRefused: null,
  signIn: null,
  keySheet: false,
  keyStuck: false,

  checkClaudeSignIn: (recheck) => {
    inFlight ??= Promise.resolve()
      .then(() => api.getClaudeSignIn(recheck))
      .then((r) => {
        if (!r) return null
        if (r.signedIn) signedIn(set, get, r.email)
        else set({ claudeSignedIn: false })
        return r.signedIn
      })
      .catch((err: unknown) => {
        log.warn('getClaudeSignIn-failed', { err: String(err) })
        return null
      })
      .finally(() => (inFlight = null))
    return inFlight
  },

  markClaudeSignedIn: () => signedIn(set, get, undefined, true),
  markCodexSignedIn: () => {
    set({ codexFreshLogin: true, codexKeyRejected: false, signIn: null })
    void get().loadEngineAuth('read')
  },
  signOut: async (engine) => {
    const out = await (engine === 'claude' ? api.signOutClaude() : api.signOutCodex()).catch((err: unknown) => {
      log.warn('signOut-failed', { engine, err: String(err) })
      return false
    })
    if (engine === 'claude' && out) set({ claudeSignedIn: false })
    if (engine === 'codex') await get().loadEngineAuth('read', 'codex')
    return out
  },
  openSignIn: (entry, target = { engine: 'claude' }) => {
    if (!('signOut' in target)) usage.count('signIn.opened', { engine: target.engine, need: signInNeed(get(), target.engine), entry })
    set({ signIn: target, keyStuck: false })
  },
  closeSignIn: () => {
    set({ signIn: null })
    void get().checkClaudeSignIn()
    void get().loadEngineAuth('read')
  },
  openKeyForm: (entry) => {
    if (claudeSignedOut(get()) && !claudeKeySaved(get())) get().openSignIn(entry, { engine: 'claude', tab: 'apiKey' })
    else set({ keySheet: true })
  },
  closeKeySheet: () => set({ keySheet: false }),
  dropClaudeKey: async () => {
    const dropped = await get()
      .clearProviderKey('claude')
      .then(() => true)
      .catch((err: unknown) => {
        log.warn('dropClaudeKey-failed', { err: String(err) })
        return false
      })
    set({ keyStuck: !dropped })
    if (dropped) get().closeSignIn()
    return dropped
  }
})

const REREAD: ReadonlySet<EngineState | undefined> = new Set(['signed-out', 'rejected', 'unknown'])

const awaitsClaudeSignIn = (s: State): boolean =>
  s.signIn?.engine === 'claude' ? !s.signIn.signOut : claudeSignedOut(s) && !claudeKeySaved(s)

let unwatch: (() => void) | null = null

export function watchSignIn(get: StoreGet): void {
  unwatch?.()
  void get().checkClaudeSignIn('read')
  void get().loadEngineAuth('read')
  const onFocus = (): void => {
    if (awaitsClaudeSignIn(get())) void get().checkClaudeSignIn()
    if (EXTERNAL_ENGINES.some((e) => REREAD.has(get().engineAuth[e]?.state))) void get().loadEngineAuth('read')
    else if (get().engineAuth.codex?.state === 'ready') void get().loadEngineAuth('read', 'codex')
  }
  window.addEventListener('focus', onFocus)
  unwatch = () => window.removeEventListener('focus', onFocus)
}
