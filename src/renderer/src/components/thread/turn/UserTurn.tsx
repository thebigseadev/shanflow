// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatClock } from '@shared/schedule-time'
import { useStore, type ThreadItem, absoluteTime, unsendPhase } from '../../../store'
import { turnRunning } from '../../../store/session-status'
import { Rewind, Mail, Code, RenderedPage, NestDown } from '../../icons'
import { InlineImage } from '../prose/InlineImage'
import { UserBubble } from '../prose/UserBubble'
import { splitImageRefs } from '@shared/image-refs'
import { foldTokens } from '../prose/userTokens'
import { FileChip } from '../../lib/FileChip'
import { IconCopyButton } from '../prose/CopyButton'
import { useMagnify } from '../hooks/useMagnify'
import { replySuffix } from '../reply-label'
import { ScheduledFrame } from './ScheduledFrame'
import { trace } from '../../lib/trace'
import { FactDot, Facts } from '../../lib/FactDot'
import { docZoom, layoutRect } from '../../../fontScale'
import { RewindConfirm, type PopAt } from './RewindConfirm'
import { PromptTime } from './PromptTime'
import { usePromptView, type ViewState } from './usePromptView'
import { PhoneVia } from '../PhoneVia'
import { useThreadSession } from '../thread-engine'
import type { NextReply } from './next-step'
import { parseFixMessage } from '@shared/code-review'
import { FixBody } from '../review/FixBubble'
import { useT } from '../../../i18n'
import { richT } from '../../../i18n/rich'

const log = trace('thread')

type UserItem = Extract<ThreadItem, { role: 'user' }>

const fromMsg = (item: UserItem): boolean => !!item.from && item.nest?.kind !== 'scheduled'

const userTurnClass = (item: UserItem, unsend: string | undefined): string =>
  ['turn user-turn', fromMsg(item) && 'from-msg', unsend].filter(Boolean).join(' ')

function FromTag({ item }: { item: UserItem }) {
  const t = useT()
  if (item.nest?.kind === 'scheduled') return <ScheduledFrame nest={item.nest} at={item.at} />
  if (item.nest?.kind === 'brief') return <StartedBy parentId={item.nest.parentId} parentTitle={item.nest.parentTitle} at={item.at} />
  if (!item.from) return null
  return (
    <div className="from-tag">
      <Mail />{' '}
      <span>
        {t('thread.user.messageFrom', { name: item.from.title })}
        {item.delivery && (
          <>
            <FactDot />
            <span className="how">{t(item.delivery === 'steered' ? 'thread.user.steeredIn' : 'thread.user.queued')}</span>
          </>
        )}
        {item.from.project && (
          <>
            <FactDot />
            {item.from.project}
          </>
        )}
        <Facts text={replySuffix(item.needsResponse)} />
      </span>
    </div>
  )
}

function StartedBy({ parentId, parentTitle, at }: { parentId: string; parentTitle: string; at?: number | undefined }) {
  const parent = useStore((s) => s.sessions.find((x) => x.id === parentId))
  const openSession = useStore((s) => s.openSession)
  const t = useT()
  const name = parent?.title ?? parentTitle
  return (
    <div className="from-tag brief">
      <NestDown />
      <span>
        {richT(t, 'thread.user.startedBy', {
          name: parent ? (
            <button type="button" data-tip={t('thread.nest.open', { name })} onClick={() => void openSession(parentId)}>
              {name}
            </button>
          ) : (
            name
          )
        })}
        {at !== undefined && (
          <span data-tip={absoluteTime(at)}>
            <FactDot />
            {formatClock(at)}
          </span>
        )}
      </span>
    </div>
  )
}

function ViewToggle({ formatted, onToggle }: ViewState) {
  const label = useT()(formatted ? 'thread.user.viewRaw' : 'thread.user.viewFormatted')
  return (
    <span className="ta-group">
      <button className="ta-btn" onClick={onToggle} aria-pressed={formatted} aria-label={label} data-tip={label}>
        {formatted ? <Code /> : <RenderedPage />}
      </button>
    </span>
  )
}

function confirmAt(btn: Element): PopAt {
  const r = layoutRect(btn.closest('.user-turn')!.querySelector('.prompt-block')!)
  return { top: r.bottom + 6, right: innerWidth / docZoom() - r.right }
}

function TurnActions({ item, view }: { item: UserItem; view: ViewState | undefined }) {
  const t = useT()
  const rewindTo = useStore((s) => s.rewindTo)
  const sid = useThreadSession()
  const running = useStore((s) => turnRunning(s, sid))
  const asked = useStore((s) => s.rewindAsk === item.id)
  const [rwAt, setRwAt] = useState<PopAt | null>(null)
  const rwBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!asked) return
    useStore.getState().askRewind(null)
    rwBtn.current!.closest('.user-turn')!.scrollIntoView({ block: 'nearest' })
    requestAnimationFrame(() => setRwAt(confirmAt(rwBtn.current!)))
  }, [asked])
  return (
    <div className="prompt-acts">
      {item.at && <PromptTime at={item.at} />}
      <PhoneVia id={item.id} className="ut-sent ut-via" />
      <span className={`ta-group${rwAt ? ' show' : ''}`}>
        <IconCopyButton
          className="ta-btn"
          label={t('thread.user.copyPrompt')}
          tip={t('thread.user.copyPrompt')}
          getText={() => item.text}
        />
        {item.checkpointUuid && !item.forgotten && (
          <button
            ref={rwBtn}
            className={`ta-btn${running ? ' held' : ''}`}
            onClick={(e) => {
              const at = confirmAt(e.currentTarget)
              setRwAt((open) => (open ? null : at))
            }}
            aria-label={t('thread.user.rewindHere')}
            aria-haspopup="dialog"
            aria-expanded={!!rwAt}
            data-tip={t('thread.user.rewindHere')}
          >
            <Rewind />
          </button>
        )}
      </span>
      {view && <ViewToggle {...view} />}
      {rwAt && (
        <RewindConfirm
          sid={sid}
          item={item}
          anchor={rwBtn}
          at={rwAt}
          onClose={() => setRwAt(null)}
          onRewind={(restore) => {
            setRwAt(null)
            log('rewind-to', { id: item.id, restore: !!restore })
            void rewindTo(sid, item.id, restore)
          }}
        />
      )}
    </div>
  )
}

function NextReplyBody({ reply }: { reply: NextReply }) {
  return (
    <>
      <div className="nq">
        <div>{reply.step.recap}</div>
        <div className="t">{reply.step.ask}</div>
      </div>
      <div className="nq-a">{reply.label}</div>
    </>
  )
}

function PageNotes({ item }: { item: UserItem }) {
  if (!item.pageNotes?.length) return null
  return (
    <ol className="pc-notes">
      {item.pageNotes.map((p) => (
        <li key={p.n}>
          <span className="pn-slot">
            <span className="pn-no">{p.n}</span>
          </span>
          <span>{p.note}</span>
        </li>
      ))}
    </ol>
  )
}

function specialBody(item: UserItem, reply: NextReply | undefined): { cls: string; body: ReactNode } | undefined {
  if (reply) return { cls: ' is-next', body: <NextReplyBody reply={reply} /> }
  const fix = parseFixMessage(item.text)
  return fix && { cls: ' is-fix', body: <FixBody head={fix.head} /> }
}

export const UserTurn = memo(function UserTurn({ item, reply }: { item: UserItem; reply?: NextReply | undefined }) {
  const magnify = useMagnify('user', () => item.text, () => item.id)
  const unsend = useStore((s) => unsendPhase(s, item.id))
  const { paths, rest } = splitImageRefs(item.text)
  const sent = item.images ?? []
  const { text, tokens } = foldTokens(rest, sent, item)
  const { raw, anchor, view } = usePromptView(item.id, text, tokens.some((t) => t.k === 'image' && t.path))
  const markdown = !item.doc && !raw
  const imgs = [
    ...sent.map((src) => ({ src })),
    ...paths.slice(sent.length).map((path) => ({ path }))
  ]

  const bubble = !!text || (!imgs.length && !item.pageNotes?.length)
  const special = specialBody(item, reply)
  return (
    <div
      className={userTurnClass(item, unsend)}
      data-turn-id={item.id}
    >
      <div className="utwrap">
        <FromTag item={item} />
        <div className="ub-row">
          <div className="prompt-block">
            {!!imgs.length && (
              <div className="pc-imgs">
                {imgs.map((im, i) => (
                  <InlineImage key={i} {...im} />
                ))}
              </div>
            )}
            <PageNotes item={item} />
            {!!item.attachedFiles?.length && (
              <div className="attachments file-chips">
                {item.attachedFiles.map((name, i) => (
                  <FileChip key={i} name={name} />
                ))}
              </div>
            )}
            {bubble && (
              <div className="ub-anchor" ref={anchor}>
                <div className={`user-bubble${special ? special.cls : markdown ? ' md' : ''}`} {...magnify}>
                  {item.title && <div className="ub-title">{item.title}</div>}
                  {special ? (
                    special.body
                  ) : (
                    <UserBubble text={text} terminals={item.terminalOutput} doc={item.doc} tokens={tokens} raw={raw} />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        <TurnActions item={item} view={special ? undefined : view} />
      </div>
    </div>
  )
},
(prev, next) => prev.item === next.item && prev.reply?.label === next.reply?.label)
