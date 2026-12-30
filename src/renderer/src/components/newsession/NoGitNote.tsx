// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { noGitPhrase } from '../lib/noGit'
import { useT } from '../../i18n'

export function NoGitNote({ elsewhere, error, busy, onInit }: { elsewhere: boolean; error: string | null; busy: boolean; onInit: () => void }) {
  const t = useT()
  return (
    <span className="wt-nogit">
      <span className="msg" data-tip={elsewhere ? t('chrome.git.elsewhereWhy') : undefined}>
        {error ?? noGitPhrase({ gitElsewhere: elsewhere }, t)}
      </span>
      {!elsewhere && (
        <button className="ghost init-git" disabled={busy} onClick={onInit}>
          {t('chrome.setup.initGit')}
        </button>
      )}
    </span>
  )
}
