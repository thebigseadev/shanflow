// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExtensionAskRecord } from '@shared/extension-ask'
import { useStore } from '../../../store'
import { useT } from '../../../i18n'
import { Button } from '../../controls'
import { ExtensionStoreButtons } from '../../browser/ExtensionStoreButtons'
import { ToolMark } from '../../icons'
import { useShownLabel } from '../../lib/profile-name'
import { DcHead, DecisionCard } from './DecisionCard'
import { cardChoice, cardKeys } from './card-keys'
import { BrowserProfileCard } from './BrowserProfileCard'

export function ExtensionAskCard({ sessionId }: { sessionId: string }) {
  const t = useT()
  const ask = useStore((s) => s.extensionAsks[sessionId])
  const press = useStore((s) => s.pressExtensionAsk)
  if (!ask) return null
  if (ask.about) return <BrowserProfileCard sessionId={sessionId} requestId={ask.ids[0]!} about={ask.about} />
  return (
    <div className="q-seat">
      <DecisionCard className="ext-ask" {...cardKeys()}>
        <DcHead kind="globe">{t('thread.extAsk.title')}</DcHead>
        <div className="dc-note">
          {ask.waiting ? <span className="crest">{t('thread.extAsk.waiting')}</span> : t('thread.extAsk.note')}
        </div>
        <div className="dc-acts">
          <Button
            variant="primary"
            tip={t('thread.extAsk.inAppTip')}
            {...cardChoice(1, 'safe')}
            onClick={() => press(sessionId, 'in-app')}
          >
            {t('thread.extAsk.inApp')}
          </Button>
          <ExtensionStoreButtons onOpen={(store) => press(sessionId, store)} />
        </div>
      </DecisionCard>
    </div>
  )
}

const RECORD_KEY = {
  connected: 'thread.extAsk.connected',
  'in-app': 'thread.extAsk.usedInApp'
} as const

export function ExtensionAskLine({ record }: { record: ExtensionAskRecord }) {
  const t = useT()
  const shown = useShownLabel(typeof record !== 'string')
  const text =
    typeof record === 'string'
      ? t(RECORD_KEY[record])
      : 'uses' in record
        ? t('thread.extAsk.uses', { name: shown(record.uses) })
        : t('thread.extAsk.profileConnected', { name: shown(record.connected) })
  return (
    <div className="act">
      <div className="act-h">
        <ToolMark kind="web" />
        <span className="act-target">{text}</span>
      </div>
    </div>
  )
}
