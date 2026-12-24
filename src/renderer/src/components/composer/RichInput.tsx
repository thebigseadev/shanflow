// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { forwardRef, useEffect, useImperativeHandle, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { serialize, type RichValue } from './mention'
import { buildAgentChip, buildFileRef, buildHashChip, buildRef, buildTermRef, hydrateRefs, paintRef, termTagOf } from './tokens'
import { caretToEnd, fillDoc, insertLine, insertWords, prependDoc, showLiveWords, snapshotDoc, takeBackRestored, unwrapRestored, type LiveWords } from './doc'
import { caretOnEdge, type Edge } from './caret-line'
import { tokenKey } from './token-keys'
import { caretText, deleteBeforeCaret, insertNodeAtCaret, insertPlainText } from './caret-edit'
import { buildBoardRef, type BoardRefLook } from './board-ref'
import { composerBoardResolver, openBoardAtItem } from './board-ref-store'
import { isComposing } from '../lib/keyboard'
import { useT } from '../../i18n'
import type { ComposerBlock, DocSeg, TerminalTag } from '../../store/types'
import { TEST_IDS } from '../../testids'

export interface ChipSpec {
  id?: string
  name: string
  typed?: boolean
  fuzzy?: boolean
}

export interface RichInputHandle {
  getValue(): RichValue
  setValue(text: string, refs?: ComposerBlock[]): void
  setDoc(segs: DocSeg[], refs: ComposerBlock[]): void
  focus(): void
  insertQuote(block: ComposerBlock): void
  isEmpty(): boolean
  caretOn(edge: Edge): boolean
  textBeforeCaret(): string
  caretTextNodeBefore(): string
  textAfterCaret(): string
  insertText(text: string): void
  appendText(text: string): void
  replaceBeforeCaret(deleteCount: number, text: string): void
  insertChip(deleteCount: number, chip: ChipSpec): void
  dropChips(chips: ChipSpec[]): void
  insertAgentChip(deleteCount: number, name: string): void
  insertFileRef(deleteCount: number, path: string, kind: 'file' | 'folder', root?: string): void
  insertTermRef(deleteCount: number, tag: TerminalTag): void
  insertBoardRef(deleteCount: number, look: BoardRefLook): void
  insertRef(block: ComposerBlock): void
  repaintRef(block: ComposerBlock): void
  replaceRef(id: string, text: string): boolean
  snapshot(): DocSeg[]
  prepend(segs: DocSeg[], blocks: ComposerBlock[], takeFocus: boolean): HTMLElement | null
  unwrap(wrapper: HTMLElement): void
  takeBack(wrapper: HTMLElement, nodes: ChildNode[]): void
  dictate(words: LiveWords): void
}

export interface RichInputProps {
  placeholder: string
  ariaControls?: string | undefined
  ariaExpanded: boolean
  ariaActiveDescendant?: string | undefined
  onInput(): void
  onKeyDown(e: KeyboardEvent<HTMLDivElement>): void
  onPaste(e: ClipboardEvent<HTMLDivElement>): void
  onRefClick(id: string): void
  onTermClick(tag: TerminalTag): void
  onCaretClick(): void
  onBlur(): void
  onCompositionStart(): void
  onCompositionEnd(): void
  onUndo(): boolean
}

export const RichInput = forwardRef<RichInputHandle, RichInputProps>(function RichInput(props, ref) {
  const t = useT()
  const elRef = useRef<HTMLDivElement>(null)
  const { onUndo } = props
  useEffect(() => {
    const el = elRef.current
    const undo = (e: InputEvent): void => {
      if (e.inputType.startsWith('format')) e.preventDefault()
      else if (e.inputType === 'historyUndo' && onUndo()) e.preventDefault()
    }
    el?.addEventListener('beforeinput', undo)
    return () => el?.removeEventListener('beforeinput', undo)
  }, [onUndo])
  const savedRange = useRef<Range | null>(null)
  useEffect(() => {
    const save = () => {
      const el = elRef.current
      const sel = window.getSelection()
      if (!el || !sel || !sel.rangeCount) return
      const range = sel.getRangeAt(0)
      if (el.contains(range.startContainer) && el.contains(range.endContainer)) {
        savedRange.current = range.cloneRange()
      }
    }
    document.addEventListener('selectionchange', save)
    return () => document.removeEventListener('selectionchange', save)
  }, [])

  function insertToken(deleteCount: number, token: HTMLElement): void {
    deleteBeforeCaret(deleteCount)
    insertNodeAtCaret(elRef.current, token)
    insertNodeAtCaret(elRef.current, document.createTextNode('\u00a0'))
    props.onInput()
  }

  useImperativeHandle(
    ref,
    (): RichInputHandle => ({
      getValue: () => (elRef.current ? serialize(elRef.current) : { text: '', mentions: [] }),
      setValue: (text, refs) => {
        const el = elRef.current
        if (!el) return
        el.textContent = ''
        hydrateRefs(el, text, new Map((refs ?? []).map((b) => [b.id, b])))
        caretToEnd(el)
      },
      setDoc: (segs, refs) => {
        if (elRef.current) fillDoc(elRef.current, segs, refs, composerBoardResolver())
      },
      focus: () => elRef.current?.focus(),
      insertQuote: (block) => {
        if (!elRef.current) return
        insertLine(elRef.current, savedRange.current, buildRef(block))
        props.onInput()
      },
      isEmpty: () => {
        const el = elRef.current
        if (!el) return true
        const { text, mentions } = serialize(el)
        return text.trim() === '' && mentions.length === 0
      },
      caretOn: (edge) =>
        !!elRef.current && caretOnEdge(elRef.current, edge, () => !caretText(elRef.current, edge === 'first' ? 'before' : 'after').includes('\n')),
      textBeforeCaret: () => caretText(elRef.current, 'before'),
      textAfterCaret: () => caretText(elRef.current, 'after'),
      caretTextNodeBefore: () => {
        const el = elRef.current
        const sel = window.getSelection()
        if (!el || !sel || !sel.rangeCount) return ''
        const { startContainer, startOffset } = sel.getRangeAt(0)
        if (!el.contains(startContainer) || startContainer.nodeType !== Node.TEXT_NODE) return ''
        return (startContainer.textContent ?? '').slice(0, startOffset)
      },
      insertText: (text) => {
        insertPlainText(elRef.current, text)
        props.onInput()
      },
      appendText: (text) => {
        const el = elRef.current
        if (!el) return
        el.focus()
        caretToEnd(el)
        insertPlainText(el, serialize(el).text.trim() ? `\n${text}` : text)
        props.onInput()
      },
      replaceBeforeCaret: (deleteCount, text) => {
        deleteBeforeCaret(deleteCount)
        insertPlainText(elRef.current, text)
        props.onInput()
      },
      insertChip: (deleteCount, chip) => insertToken(deleteCount, buildHashChip(chip)),
      dropChips: (chips) => {
        if (!elRef.current) return
        insertWords(elRef.current, savedRange.current, chips.map(buildHashChip))
        props.onInput()
      },
      insertAgentChip: (deleteCount, name) => insertToken(deleteCount, buildAgentChip(name)),
      insertFileRef: (deleteCount, path, kind, root) => insertToken(deleteCount, buildFileRef(path, kind, root)),
      insertTermRef: (deleteCount, tag) => insertToken(deleteCount, buildTermRef(tag)),
      insertBoardRef: (deleteCount, look) => insertToken(deleteCount, buildBoardRef(look)),
      insertRef: (block) => insertToken(0, buildRef(block)),
      repaintRef: (block) => {
        for (const n of elRef.current?.querySelectorAll('.iref') ?? []) {
          if (n instanceof HTMLElement && n.dataset.refId === block.id) paintRef(n, block)
        }
      },
      replaceRef: (id, text) => {
        const el = elRef.current
        const token = [...(el?.querySelectorAll('.iref') ?? [])].find(
          (n) => n instanceof HTMLElement && n.dataset.refId === id
        )
        if (!el || !token) return false
        const range = document.createRange()
        range.selectNode(token)
        range.deleteContents()
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
        insertPlainText(el, text)
        props.onInput()
        return true
      },
      snapshot: () => (elRef.current ? snapshotDoc(elRef.current) : []),
      prepend: (segs, blocks, takeFocus) =>
        elRef.current ? prependDoc(elRef.current, segs, blocks, { takeFocus, resolveBoard: composerBoardResolver() }) : null,
      unwrap: unwrapRestored,
      takeBack: takeBackRestored,
      dictate: (words) => void (elRef.current && showLiveWords(elRef.current, words))
    }),
    [props]
  )

  return (
    <div
      ref={elRef}
      className="ctext"
      data-testid={TEST_IDS.composerInput}
      contentEditable
      suppressContentEditableWarning
      role="combobox"
      aria-label={t('composer.input.label')}
      aria-multiline="true"
      aria-autocomplete="list"
      aria-expanded={props.ariaExpanded}
      aria-controls={props.ariaControls}
      aria-activedescendant={props.ariaActiveDescendant}
      data-placeholder={props.placeholder}
      onInput={(e) => {
        const el = e.currentTarget
        if (el.childNodes.length === 1 && el.firstChild?.nodeName === 'BR') el.replaceChildren()
        props.onInput()
      }}
      onMouseDown={(e) => {
        props.onCaretClick()
        if ((e.target as Element).closest?.(':is(.iref, .tref) .x')) e.preventDefault()
      }}
      onClick={(e) => {
        const tok = (e.target as Element).closest?.('.iref, .tref, .bref')
        if (!(tok instanceof HTMLElement)) return
        if (tok.classList.contains('bref')) return openBoardAtItem(Number(tok.dataset.number))
        if ((e.target as Element).closest('.x')) {
          tok.remove()
          props.onInput()
        } else if (tok.classList.contains('tref')) props.onTermClick(termTagOf(tok))
        else if (tok.dataset.refId) props.onRefClick(tok.dataset.refId)
      }}
      onKeyDown={(e) => {
        if (e.defaultPrevented || isComposing(e) || !elRef.current || !tokenKey(e, elRef.current, props.onInput)) props.onKeyDown(e)
      }}
      onPaste={props.onPaste}
      onBlur={props.onBlur}
      onCompositionStart={props.onCompositionStart}
      onCompositionEnd={props.onCompositionEnd}
    />
  )
})
