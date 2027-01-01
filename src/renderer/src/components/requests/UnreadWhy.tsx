// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RequestHost, RequestsUnread } from '@shared/protocol'
import { copyText, useCopyFeedback } from '../lib/clipboard'
import { prHost } from '../review/reviewLogic'
import { useT } from '../../i18n'
import { OutGlyph } from './glyphs'
import type { Unread } from './useUnread'

const WHY_KEY = {
  'no-tool': 'chrome.requests.noTool',
  'signed-out': 'chrome.requests.signedOut',
  offline: 'chrome.requests.offline'
} as const satisfies Record<RequestsUnread, string>

const TOOL = {
  github: { name: 'gh', site: 'https://cli.github.com' },
  gitlab: { name: 'glab', site: 'https://docs.gitlab.com/cli' }
} as const satisfies Record<RequestHost, { name: string; site: string }>

function CopyCommand({ command }: { command: string }) {
  const t = useT()
  const { copied, copy } = useCopyFeedback(() => command, undefined, copyText)
  return (
    <button type="button" data-tip={command} onClick={copy}>
      {t(copied ? 'common.copied' : 'composer.run.step.copy')}
    </button>
  )
}

export function UnreadWhy({ unread: { host, hostname, why } }: { unread: Unread }) {
  const t = useT()
  const word = prHost(host === 'gitlab')
  const { name, site } = TOOL[host]
  return (
    <div className="rq-why">
      <span>{t(WHY_KEY[why], word)}</span>
      {why === 'signed-out' && <CopyCommand command={`${name} auth login --hostname ${hostname}`} />}
      {why === 'no-tool' && (
        <a href={site} target="_blank" rel="noreferrer">
          {t('chrome.requests.getTool', word)}
          <OutGlyph />
        </a>
      )}
    </div>
  )
}
