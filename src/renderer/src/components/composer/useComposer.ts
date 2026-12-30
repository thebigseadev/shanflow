// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import {
  useRef,
  useState,
  useEffect,
  type KeyboardEvent,
  type ClipboardEvent
} from 'react'
import { useStore } from '../../store'
import { sessionStatus, turnRunning } from '../../store/session-status'
import {
  asProjectId,
  type AgentEngine,
  type IsolationSetup,
  type PromptFile,
  type PromptImage,
  type SendMention
} from '@shared/protocol'
import { attachmentBlock, attachmentFromImage } from './image'
import { composerKey } from './composer-keys'
import { leadingTarget, expandAgentMentions, resolveTypedMention, type RichValue } from './mention'
import { useTriggerMenu } from './useTriggerMenu'
import { dropCommandWord, runTyped } from './app-commands'
import { usePromptHistory } from './usePromptHistory'
import { useAttachments } from './useAttachments'
import { useBrowserImage } from './useBrowserImage'
import { usePageNotes } from './usePageNotes'
import type { PastedImage } from './useAttachments'
import type { ComposerBlock, ComposerDoc, DocSeg, HeldFile, TerminalTag } from '../../store/types'
import { expandRefs, refIdsIn, stripUnknownRefs } from './tokens'
import { land, takeBack, type Landing, type Row } from './restore'
import { uniquifyName } from '@shared/uniquify'
import { isComposing } from '../lib/keyboard'
import { useEscape } from '../lib/overlay/escape'
import { chordLabel } from '../lib/chords'
import { pillEngine, pillMode } from './engine-models'
import { runStartFix, startFixKind } from '../newsession/StartFix'
import { startInFlight } from '../../store/slices/session-lifecycle'
import { draftChanged, flushDraft } from '../../store/saved-drafts'
import { REPLY_PLACEHOLDER } from '../engines/engine-copy'
import type { PillMenu } from './pill-menu'
import { type RichInputHandle } from './RichInput'
import { fileTagPath } from './file-tag'
import { openFileFromEvent } from '../lib/openFile'
import { trace } from '../lib/trace'
import { useT } from '../../i18n'
import { forgetNewWarm, warmNewThread, warmThread } from './warm-thread'

const log = trace('send')

const PASTE_FOLD_LINES = 24

const RESTORED_TINT_MS = 1200

const nextChipId = (species: 'q' | 'p' | 'm'): string => species + crypto.randomUUID()

type SendIntent = 'steer' | 'queue' | 'fresh'

interface SendPayload {
  wire: string
  images: PromptImage[] | undefined
  files: PromptFile[] | undefined
  held: HeldFile[] | undefined
  mention: SendMention | undefined
}

export interface NewSessionCtx {
  projectId: string
  isolation?: IsolationSetup | null | undefined
  engine?: AgentEngine | undefined
}

export function useComposer(newSession?: NewSessionCtx) {
  const t = useT()
  const newProjectId = newSession?.projectId
  const keyFor = (aid: string | null): string => (newSession ? 'new' : aid ?? '')
  const [text, setText] = useState(() => {
    const s = useStore.getState()
    return s.drafts[keyFor(s.activeId)] ?? ''
  })
  const rich = useRef<RichInputHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const composing = useRef(false)
  const textRef = useRef(text)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(blurTimer.current), [])

  const sendComposed = useStore((s) => s.sendComposed)
  const startSession = useStore((s) => s.startSession)
  const interrupt = useStore((s) => s.interrupt)
  const landing = useRef<Landing | null>(null)
  const stopPressed = useRef(false)
  const [pillMenu, setPillMenu] = useState<PillMenu>(null)
  const [peekId, setPeekId] = useState<string | null>(null)
  const [termPeek, setTermPeek] = useState<TerminalTag | null>(null)
  const cbarRef = useRef<HTMLDivElement>(null)
  const activeId = useStore((s) => s.activeId)
  const draftKey = keyFor(activeId)
  const setDraft = useStore((s) => s.setDraft)
  const setImageDraft = useStore((s) => s.setImageDraft)
  const setFileDraft = useStore((s) => s.setFileDraft)
  const setBlockDraft = useStore((s) => s.setBlockDraft)
  const pendingQuote = useStore((s) => s.pendingQuote)
  const clearPendingQuote = useStore((s) => s.clearPendingQuote)
  const pendingRestore = useStore((s) => s.pendingRestore)
  const clearPendingRestore = useStore((s) => s.clearPendingRestore)
  const status = useStore((s) => (activeId ? sessionStatus(s, activeId) : undefined))
  const mode = useStore(pillMode)
  const localRunning = useStore((s) => turnRunning(s, activeId))
  const engine = useStore(pillEngine)

  const { menu, hi, setHi, updateMenu, selectItem, closeMenu, matchSessions, refreshing } = useTriggerMenu(rich, newProjectId, engine, newSession?.isolation)
  const segsRef = useRef<DocSeg[]>([])
  const sync = (): string => {
    textRef.current = rich.current?.getValue().text ?? ''
    segsRef.current = rich.current?.snapshot() ?? []
    setText(textRef.current)
    return textRef.current
  }
  const pushText = (v: string): void => {
    rich.current?.setValue(v)
    sync()
  }
  const {
    attachments,
    files,
    imgError,
    liveRef: attachLive,
    fileLiveRef: fileLive,
    remove: removeAttachment,
    removeFile,
    load: loadAttachments,
    loadFiles,
    clear: clearAttachments,
    onPickFiles,
    pasteFiles,
    dropFiles,
    addFiles,
    staging
  } = useAttachments()
  useBrowserImage(addFiles)
  const pageNotes = usePageNotes(!!newSession)

  const [blocks, setBlocks] = useState<ComposerBlock[]>(() => {
    const s = useStore.getState()
    return s.blockDrafts[keyFor(s.activeId)] ?? []
  })
  const blocksLive = useRef(blocks)
  const applyBlocks = (next: ComposerBlock[]) => {
    blocksLive.current = next
    setBlocks(next)
  }
  const boxDoc = (): ComposerDoc => ({
    segs: segsRef.current,
    blocks: blocksLive.current,
    images: attachLive.current.map((a) => ({ mediaType: a.mediaType, data: a.data })),
    files: fileLive.current
  })
  const history = usePromptHistory({
    stash: () => ({ segs: rich.current?.snapshot() ?? [], blocks: blocksLive.current }),
    unstash: (d) => {
      rich.current?.setDoc(d.segs, d.blocks)
      sync()
    },
    setText: pushText
  })

  useEffect(() => {
    const s = useStore.getState()
    const seedBlocks = s.blockDrafts[draftKey] ?? []
    const seed = s.drafts[draftKey] ?? ''
    const saved = s.docDrafts[draftKey]
    if (saved?.text === seed) rich.current?.setDoc(saved.segs, seedBlocks)
    else rich.current?.setValue(stripUnknownRefs(seed, new Set(seedBlocks.map((b) => b.id))), seedBlocks)
    sync()
    const imgs = (s.imageDrafts[draftKey] ?? []).map(attachmentFromImage)
    loadAttachments(imgs)
    loadFiles(s.fileDrafts[draftKey] ?? [])
    applyBlocks(seedBlocks)
    history.reset()
    const parked = s.takeParkedRestore(draftKey)
    if (parked) s.restoreDoc(draftKey, parked)
    return () => {
      landing.current = null
      flushDraft()
      if (draftKey) {
        const doc = boxDoc()
        setDraft(draftKey, textRef.current)
        useStore.getState().setDocDraft(draftKey, textRef.current, doc.segs)
        setImageDraft(draftKey, doc.images)
        setFileDraft(draftKey, doc.files)
        setBlockDraft(draftKey, doc.blocks)
      }
    }
  }, [draftKey, setDraft, setImageDraft, setFileDraft])

  const saveSoon = (): void => {
    if (draftKey && !useStore.getState().pendingRestore) draftChanged(draftKey, boxDoc)
  }
  useEffect(saveSoon, [text, attachments, files, blocks])

  useEffect(() => {
    if (pendingQuote == null) return
    if (pendingQuote.text.trim()) {
      const block: ComposerBlock = { id: nextChipId('q'), kind: 'quote', text: pendingQuote.text }
      applyBlocks([...blocksLive.current, block])
      rich.current?.insertQuote(block)
      closeMenu()
    }
    clearPendingQuote()
  }, [pendingQuote, clearPendingQuote])

  const runCompose = useStore((st) => (!newProjectId && !st.smartRunPopup && st.smartRunCompose?.sessionId === st.activeId ? st.smartRunCompose : null))
  useEffect(() => {
    if (!runCompose) return
    const text = useStore.getState().takeSmartRunCompose()
    if (text) rich.current?.appendText(text)
  }, [runCompose])

  const pendingComposer = useStore((st) => st.pendingComposer)
  useEffect(() => {
    if (!pendingComposer) return
    if (pendingComposer === 'attach') fileInput.current?.click()
    else setPillMenu(pendingComposer)
    useStore.getState().clearPendingComposer()
  }, [pendingComposer])

  useEffect(() => {
    if (!pillMenu) return
    function onDoc(e: MouseEvent) {
      const t = e.target as Node
      if (cbarRef.current?.contains(t)) return
      if (t instanceof Element && t.closest('.pill-dropdown, .add-portal')) return
      setPillMenu(null)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [pillMenu])
  useEscape(!!pillMenu, () => setPillMenu(null))

  function handleInput() {
    clearTimeout(blurTimer.current)
    landing.current = null
    sync()
    if (newSession) warmNewThread(newSession)
    else if (activeId) warmThread(activeId)
    const live = termPeek && rich.current?.getValue().terminals?.some((t) => t.terminalId === termPeek.terminalId)
    if (termPeek && !live) setTermPeek(null)
    history.reset()
    if (composing.current) return
    if (convertTypedMention()) return
    updateMenu(rich.current?.textBeforeCaret() ?? '')
  }

  function unstageOrphans(live: ComposerBlock[]): void {
    for (const b of blocksLive.current) if (!live.includes(b) && b.media?.file) removeFile(b.media.file.id)
  }

  function convertTypedMention(): boolean {
    const r = rich.current
    if (!r || !activeId) return false
    const resolved = resolveTypedMention(r.caretTextNodeBefore(), matchSessions)
    if (!resolved) return false
    r.insertChip(resolved.token.length, resolved.chip)
    closeMenu()
    return true
  }

  const newViewBlocked = (): boolean => {
    const fix = newSession ? startFixKind(useStore.getState()) : null
    if (fix) runStartFix(fix)
    return !!fix
  }

  function sendOrQueue(): void {
    if (!staging && !newViewBlocked()) submitPrompt(localRunning ? 'queue' : 'fresh')
  }

  function steerIntoRunningTurn(): void {
    if (!staging && !newViewBlocked()) submitPrompt('steer')
  }

  function emptySend(typed: string, intent: SendIntent): boolean {
    if (typed.trim() || attachLive.current.length > 0 || fileLive.current.length > 0 || pageNotes) return false
    if (intent !== 'steer' && activeId) useStore.getState().enterExtensionAsk(activeId)
    return true
  }

  function submitPrompt(intent: SendIntent): void {
    const r = rich.current
    if (!r) return
    const value = r.getValue()
    const typed = value.text
    if (emptySend(typed, intent)) return
    if (interceptCommand(typed)) return
    const { projectTrusted, sessionTrusted } = useStore.getState()
    const trusted = newSession ? projectTrusted(newSession.projectId) : sessionTrusted(activeId!)
    if (trusted !== true) return submitOnTrust(trusted, intent)
    const live = liveBlocks(typed)
    const { wire, images, files: stagedFiles, held, mention } = buildPayload(value, live)
    const doc: ComposerDoc = {
      segs: r.snapshot(),
      blocks: live,
      images: attachLive.current.map((a) => ({ mediaType: a.mediaType, data: a.data })),
      files: fileLive.current
    }
    log('submit', {
      sid: activeId,
      intent,
      len: wire.length,
      images: images?.length ?? 0,
      files: stagedFiles?.length ?? 0,
      mention: mention ? (mention.id ? 'id' : 'name') : undefined,
      mode
    })
    const ns = newSession
    if (ns) {
      if (!ns.projectId || startInFlight()) return
      startSession(asProjectId(ns.projectId), wire, {
        isolation: ns.isolation ?? undefined,
        images,
        files: stagedFiles,
        held,
        doc,
        engine: ns.engine
      })
      forgetNewWarm()
    } else {
      const terminals = value.terminals
      const force = intent === 'steer'
      sendComposed({ sessionId: activeId!, text: wire, images, force, mention, files: stagedFiles, doc, terminals })
    }
    unstageOrphans(live)
    clearComposer()
    closeMenu()
    history.reset()
  }

  function submitOnTrust(trusted: Promise<boolean>, intent: SendIntent): void {
    void trusted.then((yes) => {
      if (yes && useStore.getState().activeId === activeId) submitPrompt(intent)
      else rich.current?.focus()
    })
  }

  function liveBlocks(text: string): ComposerBlock[] {
    const ids = new Set(refIdsIn(text))
    return blocksLive.current.filter((b) => ids.has(b.id))
  }

  function interceptCommand(typed: string): boolean {
    const app = runTyped(typed, engine, !newSession, (keep) => {
      const r = rich.current
      if (keep && r) {
        r.setDoc(dropCommandWord(r.snapshot()), blocks)
        if (draftKey) setDraft(draftKey, sync())
      } else clearTypedText(draftKey)
      closeMenu()
      history.reset()
    })
    if (app) log('app-command', { sid: activeId, name: app.name })
    return !!app
  }

  function buildPayload(value: RichValue, live: ComposerBlock[]): SendPayload {
    const byId = new Map(live.map((b) => [b.id, b]))
    const files = fileLive.current
    const inline = refIdsIn(value.text)
      .map((id) => byId.get(id)?.media)
      .filter((m) => !!m)
    const images: PromptImage[] = [
      ...attachLive.current.map((a) => ({ mediaType: a.mediaType, data: a.data })),
      ...inline.map((m) => ({ mediaType: m.mediaType, data: m.data }))
    ]
    const inlineFiles = inline.map((m) => m.file).filter((f) => !!f)
    const held = inline.map((m) => m.held).filter((h) => !!h)
    return {
      wire: expandRefs(expandAgentMentions(value.text), byId),
      images: images.length ? images : undefined,
      files: files.length || inlineFiles.length ? [...files, ...inlineFiles] : undefined,
      held: held.length ? held : undefined,
      mention: leadingTarget(value)
    }
  }

  function clearTypedText(scope: string): void {
    rich.current?.setValue('')
    sync()
    if (scope) setDraft(scope, '')
  }

  function clearComposer(): void {
    landing.current = null
    stopPressed.current = false
    setPeekId(null)
    setTermPeek(null)
    clearTypedText(draftKey)
    if (draftKey) {
      setImageDraft(draftKey, [])
      setFileDraft(draftKey, [])
      setBlockDraft(draftKey, [])
    }
    applyBlocks([])
    clearAttachments()
    saveSoon()
  }

  const row = (): Row => ({ blocks: blocksLive.current, images: attachLive.current, files: fileLive.current })
  const applyRow = (next: Row): void => {
    applyBlocks(next.blocks)
    loadAttachments(next.images)
    loadFiles(next.files)
    sync()
  }

  function applyRestore(doc: ComposerDoc, focus: boolean): void {
    const r = rich.current
    if (!r) return
    const landed = land(r, row(), doc, focus || stopPressed.current)
    stopPressed.current = false
    if (!landed) return
    applyRow(landed.row)
    history.reset()
    landing.current = landed.landing
    log('restore', { sid: activeId, segs: doc.segs.length, added: landed.landing.added.size })
    const { wrapper } = landed.landing
    setTimeout(() => r.unwrap(wrapper), RESTORED_TINT_MS)
  }

  useEffect(() => {
    const p = pendingRestore && useStore.getState().pendingRestore
    if (!p) return
    clearPendingRestore()
    applyRestore(p.doc, p.focus)
  }, [pendingRestore, clearPendingRestore])

  function undoRestore(): boolean {
    const r = rich.current
    const l = landing.current
    if (!r || !l) return false
    landing.current = null
    applyRow(takeBack(r, row(), l))
    log('restore-undo', { sid: activeId })
    return true
  }

  const peekBlock = (): ComposerBlock | null => {
    const att = attachments.find((a) => a.id === peekId)
    return blocks.find((b) => b.id === peekId) ?? (att ? attachmentBlock(att) : null)
  }

  function insertMediaRefs(imgs: PastedImage[]): void {
    const next = [...blocksLive.current]
    const taken = new Set(next.map((b) => b.media?.file?.name ?? b.media?.held?.name))
    for (const { attachment: a, file, held: raw } of imgs) {
      const held = raw && { ...raw, name: uniquifyName(raw.name, (n) => taken.has(n)) }
      if (held) taken.add(held.name)
      const block: ComposerBlock = {
        id: nextChipId('m'),
        kind: 'media',
        text: '',
        media: {
          mediaType: a.mediaType,
          data: a.data,
          bytes: Math.round((a.data.length * 3) / 4),
          width: a.width,
          height: a.height,
          file: file ?? undefined,
          held
        }
      }
      next.push(block)
      rich.current?.insertRef(block)
    }
    log('paste-media', {
      sid: activeId,
      count: imgs.length,
      staged: imgs.filter((i) => i.file).length,
      held: imgs.filter((i) => i.held).length
    })
    applyBlocks(next)
  }

  function onPaste(e: ClipboardEvent<HTMLDivElement>) {
    if (pasteFiles(e, insertMediaRefs)) return
    e.preventDefault()
    const pasted = e.clipboardData.getData('text/plain')
    if (!pasted) return
    const lines = pasted.split('\n').length
    if (lines > PASTE_FOLD_LINES) {
      log('long-paste', { sid: activeId, lines })
      const block: ComposerBlock = { id: nextChipId('p'), kind: 'paste', text: pasted }
      applyBlocks([...blocksLive.current, block])
      rich.current?.insertRef(block)
      return
    }
    rich.current?.insertText(pasted)
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (composing.current || isComposing(e)) return
    composerKey(e, {
      rich,
      menu,
      hi,
      setHi,
      selectItem,
      closeMenu,
      history,
      undoRestore,
      sendOrQueue,
      steer: steerIntoRunningTurn
    })
  }

  const placeholder = localRunning
    ? t('composer.placeholder.queue', { chord: chordLabel('steer') })
    : activeId
      ? REPLY_PLACEHOLDER[engine]
      : t('composer.placeholder.new')

  const editRef = (id: string, t: string): void => {
    const next = blocksLive.current.map((b) => (b.id === id ? { ...b, text: t } : b))
    applyBlocks(next)
    const b = next.find((x) => x.id === id)
    if (b) rich.current?.repaintRef(b)
  }
  const unfoldRef = (id: string): void => {
    rich.current?.replaceRef(id, blocksLive.current.find((b) => b.id === id)?.text ?? '')
    setPeekId(null)
  }
  const onSend = (): void => sendOrQueue()
  const onStop = (): void => {
    log('interrupt', { sid: activeId })
    stopPressed.current = true
    if (activeId) interrupt(activeId)
  }
  const onBlur = (): void => {
    blurTimer.current = setTimeout(() => closeMenu(), 120)
  }
  const onCompositionStart = (): void => {
    composing.current = true
  }
  const onCompositionEnd = (): void => {
    composing.current = false
    handleInput()
  }
  const openFilePicker = (): void => {
    fileInput.current?.click()
  }

  return {
    rich,
    cbarRef,
    fileInput,
    text,
    activeId,
    newSession: !!newSession,
    newProjectId,
    localRunning,
    placeholder,
    pillMenu,
    setPillMenu,
    picker: { menu, hi, setHi, selectItem, refreshing, matchSessions },
    attach: {
      images: attachments,
      files,
      error: imgError,
      staging,
      removeImage: removeAttachment,
      removeFile,
      dropFiles,
      onPickFiles,
      openFilePicker
    },
    refPeek: {
      block: peekBlock(),
      find: (id: string) => blocks.find((b) => b.id === id),
      open: (id: string) => {
        setTermPeek(null)
        setPeekId(id)
      },
      edit: editRef,
      unfold: unfoldRef,
      close: () => setPeekId(null)
    },
    peeking: !!(peekBlock() ?? termPeek),
    termPeek: {
      tag: termPeek,
      open: (tag: TerminalTag) => {
        setPeekId(null)
        setTermPeek(tag)
      },
      close: () => setTermPeek(null)
    },
    openFileTag: (tag: HTMLElement, e: { metaKey: boolean; ctrlKey: boolean }): void => openFileFromEvent(e, fileTagPath(tag, newSession)),
    handleInput,
    sync,
    onCaretClick: history.settle,
    onKey,
    onPaste,
    onBlur,
    onCompositionStart,
    onCompositionEnd,
    onSend,
    onStop,
    onUndo: undoRestore
  }
}

export type ComposerVM = ReturnType<typeof useComposer>
