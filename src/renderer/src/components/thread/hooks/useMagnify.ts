// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { useStore, type ThreadItem } from '../../../store'
import { assistantText, group } from '../blocks'
import { isComposing } from '../../lib/keyboard'
import { useThreadEngine, useThreadSession } from '../thread-engine'
import { shownThreadItems } from './useThreadBlocks'
import { ANSWER_LABEL } from '../../engines/engine-copy'
import { useT } from '../../../i18n'

const INTERACTIVE = 'button, a, input, textarea, select, summary, [role="button"]'
const HOLD_MS = 500
const DRIFT_PX = 8
const RC_MS = 450

export interface MagMessage {
  who: 'user' | 'assistant'
  text: string
  id: string
}

export function magnifiableMessages(items: ThreadItem[]): MagMessage[] {
  const out: MagMessage[] = []
  for (const b of group(items)) {
    if (b.kind === 'user') {
      if (b.item.text.trim()) out.push({ who: 'user', text: b.item.text, id: b.item.id })
    } else {
      const text = assistantText(b.items)
      if (text.trim()) out.push({ who: 'assistant', text, id: b.items[0]!.id })
    }
  }
  return out
}

export function magnifyStep(
  list: MagMessage[],
  currentId: string | undefined,
  d: number
): MagMessage | undefined {
  const i = currentId ? list.findIndex((m) => m.id === currentId) : -1
  return list[i === -1 ? (d > 0 ? 0 : list.length - 1) : i + d]
}

export function useMagnify(who: 'user' | 'assistant', getText: () => string, getId: () => string) {
  const glanceMessages = useStore((s) => s.glanceMessages)
  const sessionId = useThreadSession()
  const engine = useThreadEngine()
  const t = useT()
  const timer = useRef<number | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const rcAt = useRef(0)

  const open = () => {
    const here: MagMessage = { who, text: getText(), id: getId() }
    if (!here.text.trim()) return
    const s = useStore.getState()
    const thread = magnifiableMessages(shownThreadItems(s.threads[sessionId] ?? [], s.tasks[sessionId]))
    const byId = thread.findIndex((m) => m.id === here.id)
    const at = byId >= 0 ? byId : thread.findIndex((m) => m.who === here.who && m.text === here.text)
    const list = at < 0 ? [here] : thread
    const label = (m: MagMessage) => `${m.who === 'user' ? t('thread.magnify.yourPrompt') : ANSWER_LABEL[engine]}.md`
    glanceMessages(list.map((m) => ({ id: m.id, text: m.text, label: label(m), reply: m.who === 'assistant' })), Math.max(at, 0))
  }
  const cancel = () => {
    if (timer.current != null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
  }
  useEffect(() => cancel, [])

  return {
    role: 'article',
    tabIndex: -1,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest(INTERACTIVE)) return
      origin.current = { x: e.clientX, y: e.clientY }
      timer.current = window.setTimeout(() => {
        timer.current = null
        open()
      }, HOLD_MS)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (
        timer.current != null &&
        Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > DRIFT_PX
      )
        cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      if (e.timeStamp - rcAt.current <= RC_MS) {
        e.preventDefault()
        rcAt.current = 0
        open()
        return
      }
      rcAt.current = e.timeStamp
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const plain = !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)
      if (e.key === ' ' && plain && e.target === e.currentTarget && !e.defaultPrevented && !isComposing(e)) {
        e.preventDefault()
        open()
      }
    }
  }
}
