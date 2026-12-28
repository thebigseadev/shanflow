// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
type Mods = { metaKey: boolean; ctrlKey: boolean }
type Keyed = { key: string; code: string }

export function isMacPlatform(): boolean {
  const p: unknown = (globalThis as { api?: { platform?: unknown } }).api?.platform
  return typeof p !== 'string' || p === 'darwin'
}

export const isWindowsPlatform = (): boolean => (globalThis as { api?: { platform?: unknown } }).api?.platform === 'win32'

export function isCmdOrCtrl(e: Mods): boolean {
  return isMacPlatform() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
}

export function keyLetter(e: Keyed): string {
  const k = e.key.toLowerCase()
  if (/^[a-z]$/.test(k)) return k
  const m = /^Key([A-Z])$/.exec(e.code)
  return m ? m[1]!.toLowerCase() : k
}

export function accelDigit(e: Keyed & { shiftKey: boolean }): number | undefined {
  const m = /^Digit([1-9])$/.exec(e.code)
  return m && !e.shiftKey ? Number(m[1]) : undefined
}

export function pickDigit(e: Keyed & Mods & { altKey: boolean }): number | undefined {
  if (e.metaKey || e.ctrlKey || e.altKey) return undefined
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
  return m ? Number(m[1]) : undefined
}

export function isComposing(e: { isComposing?: boolean; keyCode?: number; nativeEvent?: { isComposing?: boolean } }): boolean {
  return !!(e.isComposing || e.nativeEvent?.isComposing || e.keyCode === 229)
}

export function isAltGraph(e: { getModifierState?: (k: string) => boolean }): boolean {
  return !!e.getModifierState?.('AltGraph')
}

export function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
}

export function isFieldTarget(t: EventTarget | null): boolean {
  return isEditableTarget(t) || (t as HTMLElement | null)?.tagName === 'SELECT'
}
