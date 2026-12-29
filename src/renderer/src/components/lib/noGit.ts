// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ChangesSummary } from '@shared/protocol'
import type { T } from '../../i18n'

export const noGitPhrase = (git: { gitElsewhere?: boolean | undefined } | undefined, t: T): string =>
  t(git?.gitElsewhere ? 'chrome.git.elsewhere' : 'chrome.git.notRepo')

export const unreadableLine = (changes: ChangesSummary, t: T): string => t(changes.gitElsewhere ? 'chrome.git.elsewhereWhy' : 'review.empty.unreadable')
