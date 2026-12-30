// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Token } from '../../../fileviewer/highlight'

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'select', 'function', 'time', '!'])
const OPENS_COMMAND = new Set(['if', 'then', 'else', 'elif', 'while', 'until', 'do', 'time', '!'])
const TAKES_IN = new Set(['for', 'select', 'case'])
const WRAPPERS = new Set(['sudo', 'env', 'xargs', 'nohup', 'exec', 'command', 'builtin', 'nice'])
const OPENERS = new Set(['{', '[', '[['])
const CLOSERS = new Set(['}', ']', ']]'])
const CONTROL = /^(?:&&|\|\||;;|\|&|[|;&()])/
const REDIRECT = /^(?:\d+|&)?(?:>>|>&|<&|>\||<>|>|<)(?:\d+|-)?/
const HEREDOC = /^<<-?/
const DELIMITER = /^(['"]?)([^\s'"|&;()<>]+)\1/
const VARIABLE = /^\$(?:[A-Za-z_]\w*|[0-9@*#?$!-])/
const WORD_END = /[\s|&;()<>]/

function quotedLength(s: string): number {
  if (s[0] === "'") return closeAt(s, 1, "'", false)
  if (s.startsWith("$'")) return closeAt(s, 2, "'", true)
  if (s[0] === '"') return closeAt(s, 1, '"', true)
  return 0
}

function closeAt(s: string, from: number, quote: string, escapes: boolean): number {
  for (let i = from; i < s.length; i++) {
    if (escapes && s[i] === '\\') i++
    else if (s[i] === quote) return i + 1
  }
  return s.length
}

class ShellScanner {
  private readonly out: Token[] = []
  private readonly heredocs: { delim: string; strip: boolean }[] = []
  private nextDoc = 0
  private brace = -1
  private i = 0
  private depth = 0
  private cmdPos = true
  private redirTarget = false
  private pendingIn = false

  public constructor(private readonly src: string) {}

  public scan(): Token[] {
    while (this.i < this.src.length) {
      const at = this.i
      this.step(this.src.slice(this.i))
      if (this.i === at) this.take(1)
    }
    return this.out
  }

  private take(n: number, cls = ''): void {
    this.out.push({ text: this.src.slice(this.i, this.i + n), cls })
    this.i += n
  }

  private step(s: string): void {
    if (s.startsWith('\\\n')) return this.take(2)
    if (s[0] === '\n') return this.newline()
    if (/^[^\S\n]/.test(s)) return this.take(/^[^\S\n]+/.exec(s)![0].length)
    if (s[0] === '#') return this.take(/^[^\n]*/.exec(s)![0].length, 'sy-com')
    if (s.startsWith('<<<')) return this.redirect('<<<')
    if (HEREDOC.test(s)) return this.heredoc(HEREDOC.exec(s)![0])
    if (/^[<>]\(/.test(s) || (s[0] === ')' && this.depth > 0)) return this.subshell(s[0] === ')')
    const redir = REDIRECT.exec(s)
    if (redir) return this.redirect(redir[0])
    const ctl = CONTROL.exec(s)
    if (ctl) return this.control(ctl[0])
    this.word()
  }

  private newline(): void {
    this.take(1)
    this.cmdPos = true
    this.redirTarget = false
    const doc = this.heredocs[this.nextDoc]
    if (!doc) return
    this.nextDoc++
    this.heredocBody(doc)
  }

  private variableLength(s: string): number {
    if (!s.startsWith('${')) return VARIABLE.exec(s)?.[0].length ?? 0
    if (this.brace < this.i) {
      const at = this.src.indexOf('}', this.i)
      this.brace = at < 0 ? Infinity : at
    }
    return this.brace === Infinity ? 0 : this.brace + 1 - this.i
  }

  private control(op: string): void {
    this.cmdPos = true
    this.redirTarget = false
    this.pendingIn = false
    this.take(op.length, 'sy-punct')
  }

  private redirect(op: string): void {
    this.redirTarget = !/&(?:\d+|-)$/.test(op)
    this.take(op.length, 'sy-punct')
  }

  private subshell(closing: boolean): void {
    this.depth += closing ? -1 : 1
    this.cmdPos = !closing
    this.take(closing ? 1 : 2, 'sy-punct')
  }

  private heredoc(op: string): void {
    this.take(op.length, 'sy-punct')
    const gap = /^[ \t]*/.exec(this.src.slice(this.i))![0].length
    if (gap) this.take(gap)
    const d = DELIMITER.exec(this.src.slice(this.i))
    if (!d) return
    this.heredocs.push({ delim: d[2]!, strip: op === '<<-' })
    this.take(d[0].length, 'sy-punct')
  }

  private heredocBody({ delim, strip }: { delim: string; strip: boolean }): void {
    let body = 0
    for (;;) {
      const nl = this.src.indexOf('\n', this.i + body)
      const end = nl === -1 ? this.src.length : nl
      const line = this.src.slice(this.i + body, end)
      if ((strip ? line.replace(/^\t+/, '') : line) === delim) {
        if (body) this.take(body)
        return this.take(line.length, 'sy-punct')
      }
      if (nl === -1) return this.take(this.src.length - this.i)
      body = nl + 1 - this.i
    }
  }

  private word(): void {
    const start = this.i
    const segs: Token[] = []
    let plain = ''
    const flush = (): void => {
      if (plain) segs.push({ text: plain, cls: '' })
      plain = ''
    }
    while (this.i < this.src.length) {
      const s = this.src.slice(this.i)
      if (WORD_END.test(s[0]!) || s.startsWith('$(')) break
      const q = quotedLength(s)
      const v = q ? 0 : this.variableLength(s)
      const n = q || v || (s[0] === '\\' ? Math.min(2, s.length) : 1)
      if (q || v) {
        flush()
        segs.push({ text: s.slice(0, n), cls: q ? 'sy-str' : 'sy-num' })
      } else plain += s.slice(0, n)
      this.i += n
    }
    flush()
    this.classify(segs, this.src.slice(start, this.i))
    if (this.src.startsWith('$(', this.i)) {
      this.depth++
      this.cmdPos = true
      this.take(2, 'sy-punct')
    }
  }

  private classify(segs: Token[], text: string): void {
    if (!text) return
    if (CLOSERS.has(text)) return this.emit(segs, 'sy-punct')
    if (this.redirTarget) {
      this.redirTarget = false
      return this.emit(segs, '')
    }
    if (this.pendingIn && text === 'in') {
      this.pendingIn = false
      return this.emit(segs, 'sy-kw')
    }
    if (!this.cmdPos) return this.emit(segs, text.startsWith('-') ? 'cmd-flag' : '')
    this.commandWord(segs, text)
  }

  private commandWord(segs: Token[], text: string): void {
    if (/^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/.test(text)) return this.emit(segs, '')
    if (OPENERS.has(text)) {
      this.cmdPos = text === '{'
      return this.emit(segs, 'sy-punct')
    }
    if (KEYWORDS.has(text)) {
      this.cmdPos = OPENS_COMMAND.has(text)
      this.pendingIn = TAKES_IN.has(text)
      return this.emit(segs, 'sy-kw')
    }
    this.cmdPos = WRAPPERS.has(text)
    this.emit(segs, 'sy-fn')
  }

  private emit(segs: Token[], cls: string): void {
    for (const t of segs) this.out.push({ text: t.text, cls: t.cls || cls })
  }
}

export function shellTokens(cmd: string): Token[] {
  return new ShellScanner(cmd).scan()
}

export const HIDDEN_INK = 'dc-hid'

export function cmdWords(tokens: Token[]): Array<string | Token[]> {
  const out: Array<string | Token[]> = []
  let word: Token[] = []
  const flush = (): void => {
    if (word.length) out.push(word)
    word = []
  }
  for (const t of tokens)
    for (const part of t.cls === HIDDEN_INK ? [t.text] : t.text.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s/.test(part)) {
        flush()
        out.push(part)
      } else word.push({ text: part, cls: t.cls })
    }
  flush()
  return out
}
