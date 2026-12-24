// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SendCommand } from './protocol'

export function bareCommand(text: string): SendCommand | undefined {
  const typed = text.trim()
  if (typed === '/compact') return 'compact'
  return typed === '/clear' ? 'clear' : undefined
}

export function isBareCommand(text: string): boolean {
  return bareCommand(text) !== undefined
}

const LOOP = /^\s*\/loop(?=\s|$)/

export function isLoopCommand(text: string): boolean {
  return LOOP.test(text)
}

const CONFIG = /^\s*\/(?:config|settings)(?=\s|$)/

export function isConfigCommand(text: string): boolean {
  return CONFIG.test(text)
}

export function loopArgs(text: string): string {
  return text.replace(LOOP, '')
}
