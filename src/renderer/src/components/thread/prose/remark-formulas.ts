// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CompileContext, Extension as FromMarkdown, Token } from 'mdast-util-from-markdown'
import type { Code, Construct, Effects, Extension, State, TokenizeContext, TokenType } from 'micromark-util-types'
import type { MdastNode } from './remark-chat-breaks'
import { inLineEnd, isOpenInLine, isOpenOwnLine, ownLineEnd } from './formula-source'

const DOLLAR = 36
const BACKSLASH = 92
const LINE = 'formulaLine' as TokenType

type Next = State | undefined
type Found = { end: number; type: string } | undefined
type Find = (at: number) => Found

const isLineEnd = (code: Code): boolean => code !== null && code < -2
const isSpace = (code: Code): boolean => code === -2 || code === -1 || code === 32

function construct(own: boolean, find: Find): Construct {
  function tokenize(this: TokenizeContext, effects: Effects, ok: State, nok: State): State {
    let end = 0
    let type: TokenType
    const line = (code: Code): Next => {
      effects.enter(LINE)
      return inLine(code)
    }
    const nextLine = (code: Code): Next => (this.parser.lazy[this.now().line] ? nok(code) : line(code))
    const inLine = (code: Code): Next => {
      const done = this.now().offset === end
      if (!done && (code === null || (!own && isLineEnd(code)))) return nok(code)
      if (!done && !isLineEnd(code)) {
        effects.consume(code)
        return inLine
      }
      effects.exit(LINE)
      if (done) {
        effects.exit(type)
        return after(code)
      }
      effects.enter('lineEnding')
      effects.consume(code)
      effects.exit('lineEnding')
      return nextLine
    }
    const after = (code: Code): Next => {
      if (!own || !isSpace(code)) return ok(code)
      effects.enter('whitespace')
      return trailing(code)
    }
    const trailing = (code: Code): Next => {
      if (isSpace(code)) {
        effects.consume(code)
        return trailing
      }
      effects.exit('whitespace')
      return ok(code)
    }
    return (code) => {
      const found = find(this.now().offset)
      if (!found) return nok(code)
      const { interrupt } = this
      if (own && interrupt) return ok(code)
      end = found.end
      type = found.type as TokenType
      effects.enter(type)
      return line(code)
    }
  }
  return { concrete: own, tokenize }
}

function syntax(source: () => string, live: boolean): Extension {
  const own = construct(true, (at) => {
    const end = ownLineEnd(source(), at)
    if (end !== undefined) return { end, type: 'formulaOwnLine' }
    return live && isOpenOwnLine(source(), at) ? { end: source().length, type: 'formulaOpenOwnLine' } : undefined
  })
  const inLine = construct(false, (at) => {
    const end = inLineEnd(source(), at)
    if (end !== undefined) return { end, type: 'formulaInLine' }
    return live && isOpenInLine(source(), at) ? { end: source().length, type: 'formulaOpenInLine' } : undefined
  })
  return { flow: { [DOLLAR]: own, [BACKSLASH]: own }, text: { [DOLLAR]: inLine, [BACKSLASH]: inLine } }
}

interface FormulaNode extends MdastNode {
  data: { hName?: string; hProperties: Record<string, string> }
}

function addFormula(context: CompileContext, token: Token, own: Record<string, string>): void {
  const hProperties = { 'data-formula': context.sliceSerialize(token), ...own }
  const node: FormulaNode = { type: 'formula', data: { hName: 'x-formula', hProperties } }
  context.enter(node as never, token)
  context.exit(token)
}

function formulaInLine(this: CompileContext, token: Token): void {
  addFormula(this, token, {})
}

function formulaInScroller(this: CompileContext, token: Token): void {
  const stack = this.stack as MdastNode[]
  const at = stack.findLastIndex((n) => n.type === 'paragraph' || n.type === 'heading')
  const inItem = stack[at - 1]?.type === 'listItem' && stack[at]!.type === 'paragraph'
  if (at >= 0) (stack[at] as FormulaNode).data = { ...(inItem && { hName: 'div' }), hProperties: { className: 'has-formula' } }
  addFormula(this, token, {})
}

function formulaOwnLine(this: CompileContext, token: Token): void {
  addFormula(this, token, { 'data-own-line': '' })
}

function formulaOpenInLine(this: CompileContext, token: Token): void {
  this.enter({ type: 'text', value: this.sliceSerialize(token) }, token)
  this.exit(token)
}

function formulaOpenOwnLine(this: CompileContext, token: Token): void {
  this.enter({ type: 'paragraph', children: [] }, token)
  formulaOpenInLine.call(this, token)
  this.exit(token)
}

const TREE = { exit: { formulaInLine, formulaOwnLine, formulaOpenInLine, formulaOpenOwnLine } } as FromMarkdown
const SCROLLING_TREE = { exit: { ...TREE.exit, formulaInLine: formulaInScroller } } as FromMarkdown

interface Processor {
  data: () => { micromarkExtensions?: Extension[]; fromMarkdownExtensions?: FromMarkdown[] }
  parser: (text: string, file: unknown) => unknown
}

export function remarkFormulas(this: unknown, { live = false, copy = false }: { live?: boolean; copy?: boolean } = {}): void {
  const processor = this as Processor
  const parse = processor.parser
  let source = ''
  processor.parser = (text, file) => {
    source = text
    return parse(text, file)
  }
  const data = processor.data()
  ;(data.micromarkExtensions ??= []).push(syntax(() => source, live))
  ;(data.fromMarkdownExtensions ??= []).push(copy ? TREE : SCROLLING_TREE)
}
