// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import type { PromptImage } from '@shared/protocol'
import { useStore } from '../../store'
import type { Aside, AsideQuote } from '../../store/types'
import { inFlight, waitingLookup } from '../../store/aside-model'
import { isComposing } from '../lib/keyboard'
import { collectFiles } from '../composer/collectFiles'
import { readImage } from '../composer/image'
import { DictationEnd } from '../composer/dictation/DictationEnd'
import { DictationLine } from '../composer/dictation/DictationSeat'
import { useDictation } from '../composer/dictation/useDictation'
import { Send, Stop } from '../icons'
import { ENTER, ownKeyTip } from '../lib/keyHint'
import { openInlineFromEvent } from '../lib/openFile'
import { imageDoc, imageName } from '../thread/prose/inlineDoc'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { AsideField, type AsideFieldHandle } from './AsideField'

const log = trace('app')
const FRESH = /^\s*\/(?:side|btw)\b\s*/

const imageUrl = (im: PromptImage): string => `data:${im.mediaType};base64,${im.data}`

function useAddImages(): (files: File[]) => boolean {
  const add = useStore((s) => s.addAsideImages)
  return (files) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return false
    void Promise.all(imgs.map(readImage)).then((read) =>
      add(read.flatMap((a) => (a ? [{ mediaType: a.mediaType, data: a.data }] : [])))
    )
    return true
  }
}

function Thumbs({ images }: { images: PromptImage[] }) {
  const t = useT()
  const remove = useStore((s) => s.removeAsideImage)
  return (
    <div className="attachments">
      {images.map((im, i) => (
        <div
          className="thumb"
          key={i}
          style={{ backgroundImage: `url(${imageUrl(im)})` }}
          onClick={(e) => openInlineFromEvent(e, imageName(imageUrl(im)), imageDoc(imageUrl(im)))}
        >
          <button
            type="button"
            className="rm"
            data-tip={t('common.remove')}
            aria-label={t('thread.aside.removeImage')}
            onClick={(e) => {
              e.stopPropagation()
              remove(i)
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}

interface SeatProps {
  sessionId: string
  aside: Aside | undefined
  recording: boolean
  ready: boolean
  onSend: () => void
}

function SendSeat({ sessionId, aside, recording, ready, onSend }: SeatProps) {
  const stopAside = useStore((s) => s.stopAside)
  const t = useT()
  const answering = !!inFlight(aside)
  if (answering && !recording)
    return (
      <button className="action-btn stopping" onClick={() => stopAside(sessionId, aside!.id)} aria-label={t('common.stop')} data-tip={t('common.stop')}>
        <Stop />
      </button>
    )
  return (
    <button className="action-btn" onClick={onSend} aria-label={t('thread.aside.ask')} data-tip={t('thread.aside.ask')} {...ownKeyTip(ENTER)} disabled={!ready || answering}>
      <Send />
    </button>
  )
}

function SimpleToggle({ sessionId, aside }: { sessionId: string; aside: Aside | undefined }) {
  const last = useStore((s) => s.asideSimple)
  const toggle = useStore((s) => s.toggleAsideSimple)
  const t = useT()
  const on = aside ? !!aside.simple : last
  return (
    <button
      className="simple"
      aria-pressed={on}
      aria-label={t('thread.aside.simpleLabel')}
      data-tip={t('thread.aside.simpleTip')}
      onClick={() => toggle(sessionId)}
    >
      {t('thread.aside.simple')}
    </button>
  )
}

function Attach({ quote }: { quote: AsideQuote }) {
  const clearAsideAttach = useStore((s) => s.clearAsideAttach)
  const t = useT()
  return (
    <div className="attach">
      <span className="a-body">
        <span className="a-text">{quote.text}</span>
      </span>
      <button className="a-x" onClick={clearAsideAttach} aria-label={t('common.remove')} data-tip={t('common.remove')}>
        ✕
      </button>
    </div>
  )
}

export function AsideFoot({ sessionId, aside, quote }: { sessionId: string; aside: Aside | undefined; quote: AsideQuote | undefined }) {
  const draft = useStore((s) => s.asides[sessionId]?.draft ?? '')
  const images = useStore((s) => s.asides[sessionId]?.draftImages)
  const addImages = useAddImages()
  const setAsideDraft = useStore((s) => s.setAsideDraft)
  const submitAside = useStore((s) => s.submitAside)
  const openNewAside = useStore((s) => s.openNewAside)
  const answer = useStore((s) => s.answerAsideLookup)
  const rich = useRef<AsideFieldHandle>(null)
  const cbarRef = useRef<HTMLDivElement>(null)
  const t = useT()

  useEffect(() => {
    rich.current!.focus()
  }, [aside?.id, quote])

  const onText = (v: string): string => {
    const fresh = FRESH.exec(v)
    if (fresh) {
      log('aside-fresh', { sessionId, via: 'slash' })
      if (aside) openNewAside()
      v = v.slice(fresh[0].length)
    }
    setAsideDraft(v)
    return v
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Enter' || e.shiftKey || isComposing(e)) return
    e.preventDefault()
    const card = waitingLookup(aside)
    if (card && !draft.trim() && !images?.length) return answer(sessionId, card.id, 'session')
    log('aside-ask', { sessionId, verb: aside ? 'followup' : 'new', hasAttach: !!quote, images: images?.length ?? 0 })
    submitAside(sessionId)
  }

  const onPaste = (e: ClipboardEvent<HTMLDivElement>): void => {
    if (addImages(collectFiles(e.clipboardData))) e.preventDefault()
  }

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    if (addImages(collectFiles(e.dataTransfer))) e.preventDefault()
  }

  const sync = (): void => {
    if (rich.current) onText(rich.current.getValue().text)
  }
  const dict = useDictation({ rich, cbarRef, text: draft, sync, onKey, onSend: () => submitAside(sessionId) }, 'side', aside?.id)
  const recording = dict.phase !== 'off'
  const placeholder = t(aside ? 'thread.aside.followUp' : quote ? 'thread.aside.askAboutThis' : 'thread.aside.askAboutSession')

  return (
    <div className="aside-foot">
      <div className="cbox" onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
        {quote && <Attach quote={quote} />}
        {!!images?.length && <Thumbs images={images} />}
        <AsideField
          ref={rich}
          value={draft}
          placeholder={recording ? t('composer.dictation.listening') : placeholder}
          label={t('thread.aside.askLabel')}
          onText={onText}
          onKeyDown={dict.onKey}
          onPaste={onPaste}
        />
        <DictationLine d={dict} />
        <div
          className="cbar"
          ref={cbarRef}
          onMouseDown={(e) => {
            if (!(e.target as Element).closest('button')) return
            e.preventDefault()
            rich.current!.focus()
          }}
        >
          {!recording && <SimpleToggle sessionId={sessionId} aside={aside} />}
          <DictationEnd d={dict}>
            <SendSeat sessionId={sessionId} aside={aside} recording={recording} ready={!!draft.trim() || !!images?.length} onSend={dict.onSend} />
          </DictationEnd>
        </div>
      </div>
    </div>
  )
}
