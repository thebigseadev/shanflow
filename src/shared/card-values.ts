// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const FILES_WITH_CHANGES = 20

export interface CallValue {
  name: string
  value: string
}

const CONTROLS: Record<string, string> = { b: '\b', f: '\f' }
const withRawControls = (json: string): string =>
  json.replace(/\\(?:u(00[01][0-9a-f])|(.))/g, (written, hex: string | undefined, short: string) =>
    hex ? String.fromCharCode(parseInt(hex, 16)) : (CONTROLS[short] ?? written)
  )

export const valueText = (value: unknown): string =>
  typeof value === 'string' ? value : withRawControls(JSON.stringify(value) ?? String(value))

export const callValues = (input: unknown): CallValue[] =>
  Object.entries((input ?? {}) as Record<string, unknown>).map(([name, value]) => ({ name, value: valueText(value) }))

export interface HiddenRun {
  code: string
  count: number
}

const PICTURE = String.raw`\p{Extended_Pictographic}\p{Emoji_Modifier}?[\uFE0E\uFE0F]?`
const JOINING_SCRIPTS = 'Arab Syrc Mong Deva Beng Guru Gujr Orya Taml Telu Knda Mlym Sinh Mymr Khmr'.split(' ')
const JOINS = `[${JOINING_SCRIPTS.map((script) => String.raw`\p{Script_Extensions=${script}}`).join('')}]`
const flagOf = (region: string): string =>
  String.raw`\u{1F3F4}${[...region].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join('')}\u{E007F}`
const ORDINARY = [
  ...['gbeng', 'gbsct', 'gbwls'].map(flagOf),
  String.raw`${PICTURE}(?:\u200D${PICTURE})*`,
  String.raw`[\d#*]\uFE0F\u20E3`,
  String.raw`(?<=${JOINS})[\u200C\u200D](?=${JOINS})`,
  String.raw`(?<=\p{Script=Han})[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`,
  String.raw`\r(?=\n|$)`,
  String.raw`[\n\t]`
].join('|')
const HIDDEN = new RegExp(String.raw`${ORDINARY}|([\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cc}\p{Zl}\p{Zp}])\1*`, 'gu')

const codeOf = (char: string): string => `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`

export function shownParts(text: string): (string | HiddenRun)[] {
  const parts: (string | HiddenRun)[] = []
  let at = 0
  for (const match of text.matchAll(HIDDEN)) {
    const [run, char] = match
    if (char === undefined) continue
    if (match.index > at) parts.push(text.slice(at, match.index))
    parts.push({ code: codeOf(char), count: run.length / char.length })
    at = match.index + run.length
  }
  if (at < text.length || !parts.length) parts.push(text.slice(at))
  return parts
}

export const hiddenLabel = ({ code, count }: HiddenRun): string => (count > 1 ? `${code} ×${count}` : code)

export const withCodes = (text: string): string =>
  shownParts(text)
    .map((part) => (typeof part === 'string' ? part : hiddenLabel(part)))
    .join('')

export function hidesText(shown: unknown): boolean {
  if (typeof shown === 'string') return shownParts(shown).some((part) => typeof part !== 'string')
  if (shown === null || typeof shown !== 'object') return false
  return Object.entries(shown).some(([name, value]) => hidesText(name) || hidesText(value))
}
