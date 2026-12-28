// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import DOMPurify from 'dompurify'

const SVG_ONLY = { USE_PROFILES: { svg: true, svgFilters: true }, RETURN_DOM_FRAGMENT: true } as const
const MERMAID_MOTION = ['edge-animation-frame', 'dash']

function confineStyles(style: Element, id: string): void {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(style.textContent)
  style.textContent = [...sheet.cssRules]
    .map((rule) => {
      if (rule instanceof CSSStyleRule) return `:where(#${id}):is(${rule.selectorText}), :where(#${id}) :is(${rule.selectorText}) { ${rule.style.cssText} }`
      return rule instanceof CSSKeyframesRule && MERMAID_MOTION.includes(rule.name) ? rule.cssText : ''
    })
    .join('\n')
}

export function sanitizeDiagram(svg: string, id: string): string {
  const drawing = DOMPurify.sanitize(svg, SVG_ONLY)!
  for (const style of drawing.querySelectorAll('style')) confineStyles(style, id)
  return drawing.firstElementChild!.outerHTML
}

export async function drawApart<T>(id: string, draw: (holder: Element) => Promise<T>): Promise<T> {
  const holder = document.createElement('div')
  holder.inert = true
  holder.style.cssText = 'position: fixed; inset: 0; z-index: -1; opacity: 0; contain: strict'
  const seen = new MutationObserver((changes) => {
    for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof HTMLStyleElement) confineStyles(node, id)
  })
  seen.observe(holder, { childList: true, subtree: true })
  document.body.append(holder)
  try {
    return await draw(holder)
  } finally {
    seen.disconnect()
    holder.remove()
  }
}

export function svgPicture(svg: string, color: string): string {
  const root = DOMPurify.sanitize(svg, SVG_ONLY)?.querySelector('svg')
  if (root && !root.hasAttribute('color')) root.setAttribute('color', color)
  return `data:image/svg+xml,${encodeURIComponent(root ? new XMLSerializer().serializeToString(root) : '')}`
}
