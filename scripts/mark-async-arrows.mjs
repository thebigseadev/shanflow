// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import Module from 'node:module'
import { parseAst } from 'vite'

const COMPILE = 'const script = new vm.Script(dummyCode, {'

export function asyncArrowStarts(bundle) {
  const code = Module.wrap(bundle)
  const starts = []
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (typeof node?.type !== 'string') return
    if (node.type === 'ArrowFunctionExpression' && node.async) starts.push(node.start)
    for (const child of Object.values(node)) if (child && typeof child === 'object') visit(child)
  }
  visit(parseAst(code))
  starts.sort((a, b) => a - b)
  if (starts.some((at) => !code.startsWith('async', at))) throw new Error('an async arrow is not where the parser says')
  return starts
}

export function markLoader(loader, starts) {
  if (loader.split(COMPILE).length !== 2) throw new Error("electron-vite's bytecode loader has changed")
  const mark = `  if (length > 1) {
    let marked = "", end = 0;
    for (const at of ${JSON.stringify(starts)}) {
      marked += dummyCode.slice(end, at) + "async(";
      end = at + 6;
    }
    dummyCode = marked + dummyCode.slice(end);
  }
`
  return loader.replace(`  ${COMPILE}`, () => `${mark}  ${COMPILE}`)
}
