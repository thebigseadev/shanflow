// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import DOMPurify from 'dompurify'

const SVG_ONLY = { USE_PROFILES: { svg: true, svgFilters: true }, RETURN_DOM_FRAGMENT: true } as const
const MERMAID_MOTION = ['edge-animation-frame', 'dash']

const LABELS_AS_TEXT = { ...SVG_ONLY, ADD_TAGS: ['foreignobject'] }
const words = (list: string): string[] => list.split(' ')
const LABEL = {
  ALLOWED_TAGS: [
    ...words('#text div span p br strong em math semantics mrow mi mn mo mtext mspace mstyle mpadded mphantom menclose'),
    ...words('mfrac msqrt mroot msub msup msubsup munder mover munderover mtable mtr mtd')
  ],
  ALLOWED_ATTR: [
    ...words('class style display displaystyle scriptlevel mathvariant mathcolor mathbackground mathsize accent accentunder fence separator stretchy'),
    ...words('largeop lspace rspace minsize maxsize width height depth voffset linethickness notation'),
    ...words('columnalign columnlines columnspacing rowlines rowspacing')
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  RETURN_DOM_FRAGMENT: true as const
}
const LABEL_CLASSES = ['nodeLabel', 'edgeLabel', 'labelBkg', 'markdown-node-label']
const LABEL_STYLES = [
  ...words('display align-items justify-content vertical-align text-align white-space line-height'),
  ...words('width height max-width color font-family font-size font-style font-weight')
]

function confineStyles(style: Element, id: string, labels = false): void {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(style.textContent)
  style.textContent = [...sheet.cssRules]
    .map((rule) => {
      if (labels && rule instanceof CSSStyleRule && !rule.style.color) rule.style.color = rule.style.fill
      if (rule instanceof CSSStyleRule) return `:where(#${id}):is(${rule.selectorText}), :where(#${id}) :is(${rule.selectorText}) { ${rule.style.cssText} }`
      return rule instanceof CSSKeyframesRule && MERMAID_MOTION.includes(rule.name) ? rule.cssText : ''
    })
    .join('\n')
}

function cleanLabel(html: string): DocumentFragment {
  const label = DOMPurify.sanitize(html, LABEL)!
  for (const el of label.querySelectorAll('[class]')) {
    const kept = LABEL_CLASSES.filter((name) => el.classList.contains(name))
    if (kept.length) el.setAttribute('class', kept.join(' '))
    else el.removeAttribute('class')
  }
  for (const el of label.querySelectorAll('[style]')) {
    const given = document.createElement('i').style
    given.cssText = el.getAttribute('style')!
    const kept = LABEL_STYLES.filter((prop) => given.getPropertyValue(prop)).map((prop) => `${prop}: ${given.getPropertyValue(prop)};`)
    if (kept.length) el.setAttribute('style', kept.join(' '))
    else el.removeAttribute('style')
  }
  for (const wrapper of label.querySelectorAll('span:has(> math)')) wrapper.replaceWith(...wrapper.childNodes)
  return label
}

function cleanWithLabels(svg: string): DocumentFragment {
  const page = new DOMParser().parseFromString(svg, 'text/html')
  for (const label of page.querySelectorAll('foreignObject')) label.textContent = label.innerHTML
  const drawing = DOMPurify.sanitize(page.body.innerHTML, LABELS_AS_TEXT)!
  for (const label of drawing.querySelectorAll('foreignObject')) label.replaceChildren(cleanLabel(label.textContent))
  return drawing
}

export function sanitizeDiagram(svg: string, id: string, formulas = false): string {
  const drawing = formulas ? cleanWithLabels(svg) : DOMPurify.sanitize(svg, SVG_ONLY)!
  for (const style of drawing.querySelectorAll('style')) confineStyles(style, id, formulas)
  return drawing.firstElementChild!.outerHTML
}

export async function drawApart<T>(id: string, draw: (holder: HTMLElement) => Promise<T>): Promise<T> {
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
