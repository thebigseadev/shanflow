// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { withCodes } from '@shared/card-values'
import type { PermissionDecision, PermissionRequest } from '@shared/protocol'
import { ENGINE_NAME } from '@shared/engines'
import { useStore, type ThreadItem } from '../../../store'
import { sessionEngineOf } from '../../../store/context-window'
import { useShownLabel } from '../../lib/profile-name'
import { trace } from '../../lib/trace'
import { Codes } from './HiddenCodes'
import { useT } from '../../../i18n'
import { ApprovalBody, CodesLine, DangerLine, PermAside } from './approval-bodies'
import { approvalTitle, dangerToConfirm, keyTip } from './approval-copy'
import { allowChoices, lineText, type ScopeItem } from './allow-choices'
import { AllowSplit } from './AllowSplit'
import { DcHead, DecisionCard } from './DecisionCard'
import { cardChoice, cardKeys } from './card-keys'
import { UnattendedLine } from './UnattendedLine'
import { TEST_IDS } from '../../../testids'
import { Button } from '../../controls'

const log = trace('thread')

type PermItem = Extract<ThreadItem, { role: 'permission' }>

function useShownRequest(request: PermissionRequest): PermissionRequest {
  const { approvalKind, browserProfile, summary, detail } = request
  const switches = approvalKind === 'browserProfile'
  const shown = useShownLabel(switches || !!browserProfile)
  if (switches) return { ...request, summary: shown(summary), detail: shown(detail) }
  return browserProfile ? { ...request, browserProfile: shown(browserProfile) } : request
}

export function EngineApproval({ item }: { item: PermItem }) {
  const t = useT()
  const answerStore = useStore((s) => s.answer)
  const engine = useStore((s) => sessionEngineOf(s, s.activeId))
  const request = useShownRequest(item.request)
  const answer = (decision: PermissionDecision): void => {
    log('permission-answer', { id: request.id, decision, kind: request.approvalKind })
    void answerStore(request.id, decision)
  }
  const split = (s: ScopeItem) => ({
    key: s.decision,
    label: s.label,
    line: s.line,
    apart: s.apart,
    pick: () => answer(s.decision)
  })
  const choices = allowChoices(request)

  const danger = dangerToConfirm(request)
  const why = request.autoUnchecked ? t('thread.approval.autoUnchecked') : (request.reason ?? request.escalationReason)
  return (
    <DecisionCard className="perm" data-testid={TEST_IDS.permissionCard} tone={danger ? 'danger' : undefined} aria-label={t('thread.approval.label')} {...cardKeys()}>
      <DcHead
        kind="shield"
        after={
          <>
            {request.approvalKind === 'browserScript' && (
              <span className="sub">
                <Codes text={request.summary} />
              </span>
            )}
            <PermAside request={request} />
          </>
        }
      >
        {approvalTitle(request, ENGINE_NAME[engine])}
      </DcHead>
      {why && (
        <div className="dc-note perm-why">
          <Codes text={why} />
        </div>
      )}
      <ApprovalBody request={request} />
      <CodesLine request={request} />
      <DangerLine danger={request.danger} />
      <UnattendedLine requestId={request.id} safe={t('thread.approval.denied')} />
      <div className="dc-acts perm-act">
        <AllowSplit
          primary={split(choices.primary)}
          items={choices.items.map(split)}
          primaryAttrs={{ ...keyTip(1, withCodes(lineText(choices.primary.line))), ...cardChoice(1) }}
        />
        <Button {...keyTip(2, t('common.deny'))} {...cardChoice(2, 'safe')} onClick={() => answer('deny')}>
          {t('common.deny')}
        </Button>
      </div>
    </DecisionCard>
  )
}
