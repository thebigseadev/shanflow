// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { texOf } from './formula-source'

const COLOUR_IGNORED = {
  '\\color': '\\@firstoftwo{}{#1}',
  '\\textcolor': '\\@firstoftwo{#2}{#1}',
  '\\colorbox': '\\@firstoftwo{\\text{#2}}{#1}',
  '\\fcolorbox': '\\@firstoftwo{\\fbox{#3}}{#1#2}'
}

const refuse = (): never => {
  throw new Error('not in a reply')
}

export function drawFormula(raw: string, ownLine = false): string | null {
  try {
    return katex.renderToString(texOf(raw), {
      displayMode: ownLine,
      throwOnError: true,
      strict: 'ignore',
      trust: refuse,
      maxSize: 20,
      macros: { ...COLOUR_IGNORED }
    })
  } catch {
    return null
  }
}
