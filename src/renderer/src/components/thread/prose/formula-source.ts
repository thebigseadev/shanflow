// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const NEXT_LINE = String.raw`\\?\n(?![ \t>\r]*(?:\n|$))`
const TO_DOLLARS = String.raw`(?:\\[^\x60\n]|[^\\$\x60\n]|\$(?!\$)|${NEXT_LINE})`
const TO_BRACKET = String.raw`(?:\\[^\]\x60\n]|[^\\\x60\n]|${NEXT_LINE})`
const TO_PAREN = String.raw`(?:\\[^)\x60\n]|[^\\\x60\n])`

const OWN_LINE = new RegExp(String.raw`(?:\$\$(${TO_DOLLARS}+)\$\$|\\\[(${TO_BRACKET}+)\\\])(?=[ \t]*(?:\r?\n|$))`, 'y')
const IN_PARENS = new RegExp(String.raw`\\\((${TO_PAREN}+)\\\)`, 'y')
const IN_DOLLARS = /(?<![\p{L}\p{N}$])\$\$((?:\\[^\x60\n]|[^\\$\x60\n]|\$(?!\$))+)\$\$(?![\p{L}\p{N}${(/])/uy
const IN_DOLLAR = /(?<![\p{L}\p{N}$])\$((?:\\[^\x60\n]|[^\\$\x60\n])+)\$(?![\p{L}\p{N}${(/])/uy
const OPEN_OWN_LINE = new RegExp(String.raw`(?:\$\$${TO_DOLLARS}*|\\\[${TO_BRACKET}*)\s*$`, 'y')
const OPEN_IN_LINE = new RegExp(String.raw`\\\(${TO_PAREN}*$`, 'y')
const BEFORE_OWN_LINE = /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(?=\$\$|\\\[)/gm

const SINGLE_LETTERS = /^\p{L}(?: *[-+*/<>] *(?:\p{L}|\d+(?:\.\d+)?))+$/u

const isTight = (tex: string): boolean => !/^[\s{]|\s$/.test(tex)

function looksLikeMaths(tex: string): boolean {
  if (/^\d/.test(tex)) return /[\\^]/.test(tex)
  return /[\\^_=]/.test(tex) || /^\p{L}\S*$/u.test(tex) || SINGLE_LETTERS.test(tex)
}

function matchAt(re: RegExp, src: string, at: number): RegExpExecArray | null {
  re.lastIndex = at
  return re.exec(src)
}

export function ownLineEnd(src: string, at: number): number | undefined {
  const found = matchAt(OWN_LINE, src, at)
  return found && (found[1] ?? found[2])!.trim() ? at + found[0].length : undefined
}

export function inLineEnd(src: string, at: number): number | undefined {
  const parens = matchAt(IN_PARENS, src, at)
  if (parens) return parens[1]!.trim() ? at + parens[0].length : undefined
  const double = matchAt(IN_DOLLARS, src, at)
  if (double) return isTight(double[1]!) ? at + double[0].length : undefined
  const single = matchAt(IN_DOLLAR, src, at)
  return single && isTight(single[1]!) && looksLikeMaths(single[1]!) ? at + single[0].length : undefined
}

export const isOpenOwnLine = (src: string, at: number): boolean => matchAt(OPEN_OWN_LINE, src, at) !== null

export const isOpenInLine = (src: string, at: number): boolean => matchAt(OPEN_IN_LINE, src, at) !== null

export function endsInOpenFormula(src: string): boolean {
  if (!src.includes('$$') && !src.includes('\\[')) return false
  const lastPart = src.slice(src.lastIndexOf('\n\n') + 1)
  return [...lastPart.matchAll(BEFORE_OWN_LINE)].some((m) => isOpenOwnLine(lastPart, m.index + m[0].length))
}

export function texOf(raw: string): string {
  return /^\$[^$]/.test(raw) ? raw.slice(1, -1) : raw.slice(2, -2)
}
