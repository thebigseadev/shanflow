// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { syncSpawnMount } from './stream-spawn'
import { trace } from '../../lib/trace'

const log = trace('thread')

type Draw = typeof import('./formula-draw').drawFormula

const FONTS = ['1em KaTeX_Main', 'italic 1em KaTeX_Math']

let ready: { draw: Draw } | undefined
let loading: Promise<{ draw: Draw }> | undefined

async function loadDrawing(): Promise<{ draw: Draw }> {
  const { drawFormula } = await import('./formula-draw')
  await Promise.all(FONTS.map((font) => document.fonts.load(font)))
  ready = { draw: drawFormula }
  return ready
}

const whenReady = (): Promise<{ draw: Draw }> => (loading ??= loadDrawing())

function useDraw(): Draw | undefined {
  const [drawing, setDrawing] = useState(() => ready)
  useEffect(() => {
    if (drawing) return
    whenReady().then(setDrawing).catch((err) => log.error('formula-load', { err: String(err) }))
  }, [])
  return drawing?.draw
}

interface FormulaProps {
  node?: unknown
  className?: string
  style?: CSSProperties
  'data-formula': string
  'data-own-line'?: string
  'data-sa'?: string
  'data-dur'?: string
}

export const Formula = memo(function Formula({ node: _node, className, ...rest }: FormulaProps) {
  const draw = useDraw()
  const raw = rest['data-formula']
  const ownLine = rest['data-own-line'] !== undefined
  const html = useMemo(() => draw?.(raw, ownLine) ?? null, [draw, raw, ownLine])
  const Tag = ownLine ? 'div' : 'span'
  const attrs = { ...rest, ref: syncSpawnMount, className: `formula${html ? '' : ' as-written'}${className ? ` ${className}` : ''}` }
  return html ? <Tag {...attrs} dangerouslySetInnerHTML={{ __html: html }} /> : <Tag {...attrs}>{raw}</Tag>
})
