// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useImperativeHandle, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type Ref } from 'react'
import { caretToEnd, focusEditor, showLiveWords } from '../composer/doc'
import { serialize } from '../composer/mention'
import type { DictatedField } from '../composer/dictation/useListening'

export interface AsideFieldHandle extends DictatedField {
  focus(): void
}

interface Props {
  ref: Ref<AsideFieldHandle>
  value: string
  placeholder: string
  label: string
  onText(text: string): string
  onKeyDown(e: KeyboardEvent<HTMLDivElement>): void
  onPaste(e: ClipboardEvent<HTMLDivElement>): void
}

function show(el: HTMLElement, text: string): void {
  if (serialize(el).text === text) return
  el.textContent = text
  if (document.activeElement === el) caretToEnd(el)
}

export function AsideField({ ref, value, placeholder, label, onText, onKeyDown, onPaste }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => show(box.current!, value), [value])
  useImperativeHandle(
    ref,
    () => ({
      focus: () => focusEditor(box.current!),
      getValue: () => serialize(box.current!),
      dictate: (words) => showLiveWords(box.current!, words)
    }),
    []
  )
  return (
    <div
      ref={box}
      className="ctext"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder}
      onInput={(e) => {
        const el = e.currentTarget
        if (el.childNodes.length === 1 && el.firstChild!.nodeName === 'BR') el.replaceChildren()
        show(el, onText(serialize(el).text))
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
    />
  )
}
