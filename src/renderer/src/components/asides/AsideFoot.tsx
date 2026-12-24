// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import type { PromptImage } from '@shared/protocol'
import { useStore } from '../../store'
import type { Aside, AsideQuote } from '../../store/types'
import { inFlight, waitingLookup } from '../../store/aside-model'
import { isComposing } from '../lib/keyboard'
import { collectFiles } from '../composer/collectFiles'
import { readImage } from '../composer/image'
import { ENTER, ownKeyTip } from '../lib/keyHint'
import { openInlineFromEvent } from '../lib/openFile'
import { imageDoc, imageName } from '../thread/prose/inlineDoc'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'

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

function SendButton({ sessionId, aside, ready }: { sessionId: string; aside: Aside | undefined; ready: boolean }) {
  const submitAside = useStore((s) => s.submitAside)
  const stopAside = useStore((s) => s.stopAside)
  const t = useT()
  if (aside && inFlight(aside))
    return (
      <button className="send-btn stop" onClick={() => stopAside(sessionId, aside.id)} aria-label={t('common.stop')} data-tip={t('common.stop')}>
        <i className="sq" />
      </button>
    )
  return (
    <button className="send-btn" onClick={() => submitAside(sessionId)} aria-label={t('thread.aside.ask')} data-tip={t('thread.aside.ask')} {...ownKeyTip(ENTER)} disabled={!ready}>
      <svg viewBox="0 0 16 16" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 13V4M4.5 7.5L8 4l3.5 3.5" />
      </svg>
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
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const t = useT()

  useEffect(() => {
    inputRef.current?.focus()
  }, [aside?.id, quote])

  const onChange = (v: string): void => {
    const fresh = FRESH.exec(v)
    if (fresh) {
      log('aside-fresh', { sessionId, via: 'slash' })
      if (aside) openNewAside()
      v = v.slice(fresh[0].length)
    }
    setAsideDraft(v)
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key !== 'Enter' || e.shiftKey || isComposing(e)) return
    e.preventDefault()
    const card = waitingLookup(aside)
    if (card && !draft.trim() && !images?.length) return answer(sessionId, card.id, 'session')
    log('aside-ask', { sessionId, verb: aside ? 'followup' : 'new', hasAttach: !!quote, images: images?.length ?? 0 })
    submitAside(sessionId)
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    if (addImages(collectFiles(e.clipboardData))) e.preventDefault()
  }

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    if (addImages(collectFiles(e.dataTransfer))) e.preventDefault()
  }

  return (
    <div className="aside-foot">
      <div className="composer-inner" onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
        {quote && <Attach quote={quote} />}
        {!!images?.length && <Thumbs images={images} />}
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          placeholder={t(aside ? 'thread.aside.followUp' : quote ? 'thread.aside.askAboutThis' : 'thread.aside.askAboutSession')}
          aria-label={t('thread.aside.askLabel')}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
        />
        <div className="bar">
          <SimpleToggle sessionId={sessionId} aside={aside} />
          <SendButton sessionId={sessionId} aside={aside} ready={!!draft.trim() || !!images?.length} />
        </div>
      </div>
    </div>
  )
}
