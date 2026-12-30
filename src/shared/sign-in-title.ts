// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from './i18n'
import type { AuthReason } from './protocol'

export const CLAUDE_SIGNED_OUT_TITLE = 'Claude is signed out'
export const CLAUDE_TERMS_TITLE = 'Claude’s terms have changed'
export const CLAUDE_ORG_ENDED_TITLE = 'Your organization’s Claude sign-in ended'

export const ANTHROPIC_KEY_REFUSED_TITLE = 'Anthropic turned down the API key'
export const ANTHROPIC_KEY_MISSING_TITLE = 'This session needs an Anthropic API key'
export const ANTHROPIC_UNREACHABLE = 'Can’t reach Anthropic — check your connection.'
export const ANTHROPIC_KEY_OVERRIDDEN =
  'This session couldn’t use its API key. If a Claude settings file sets ANTHROPIC_AUTH_TOKEN, remove it there and send again.'

const CLAUDE_AUTH_TITLE: Partial<Record<AuthReason, string>> = {
  'terms': CLAUDE_TERMS_TITLE,
  'org-ended': CLAUDE_ORG_ENDED_TITLE,
  'rejected': ANTHROPIC_KEY_REFUSED_TITLE,
  'no-key': ANTHROPIC_KEY_MISSING_TITLE
}

export const claudeAuthTitle = (reason: AuthReason | undefined): string =>
  (reason && CLAUDE_AUTH_TITLE[reason]) ?? CLAUDE_SIGNED_OUT_TITLE
export const NO_CREDITS_TITLE = 'Your API account is out of credits'
export const PAST_DUE_TITLE = 'Claude can’t use your subscription'

export const subscriptionPastDue = (message: string): boolean => /can[’']t use your Claude subscription/i.test(message)

export type CodexSignInKind = 'signed-out' | 'expired' | 'key'

export const CODEX_SIGN_IN_TITLE: Record<CodexSignInKind, MessageKey> = {
  'signed-out': 'thread.signIn.codexSignedOut',
  'expired': 'thread.signIn.codexExpired',
  'key': 'thread.signIn.codexKeyTurnedDown'
}

export function codexSignInKind(reason: AuthReason | undefined, apiKeyLogin: boolean): CodexSignInKind | null {
  if (reason === 'signed-out') return 'signed-out'
  if (reason === 'expired') return 'expired'
  return reason === 'rejected' && apiKeyLogin ? 'key' : null
}

export const AGY_SIGN_IN_TITLE = 'Antigravity is signed out'
export const AGY_VERIFY_TITLE = 'Google needs to verify this account'
