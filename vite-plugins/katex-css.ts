// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Plugin } from 'vite'

const FONT_FACE = /@font-face\{[^}]*\}/g
const OLDER_FONTS = /,url\([^)]*\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g

export function scopeKatexCss(css: string): string {
  const fonts = (css.match(FONT_FACE) ?? []).map((face) => face.replace(OLDER_FONTS, '')).join('\n')
  return `${fonts}\n.formula{${css.replace(FONT_FACE, '')}}`
}

export function katexCssPlugin(): Plugin {
  return {
    name: 'katex-css',
    enforce: 'pre',
    transform(code, id) {
      return /katex[\\/]dist[\\/]katex\.min\.css$/.test(id.split('?')[0]!) ? { code: scopeKatexCss(code), map: null } : null
    }
  }
}
