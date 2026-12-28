// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isWindowsPlatform } from './keyboard'

function windowsPath(p: string): string {
  if (!isWindowsPlatform() || !/^[\\/]?[a-z]:[\\/]/i.test(p)) return p
  const [drive, ...names] = p.replace(/^[\\/]/, '').split(/[\\/]+/)
  const kept: string[] = []
  for (const name of names) {
    if (name === '..') kept.pop()
    else if (name !== '.') kept.push(name)
  }
  return `${drive}\\${kept.join('\\')}`
}

export function resolveViewerPath(projectPath: string | undefined, p: string, home?: string): string {
  return windowsPath(joinedPath(projectPath, p, home))
}

function joinedPath(projectPath: string | undefined, p: string, home?: string): string {
  if (home && /^~[\\/]/.test(p)) return home + p.slice(1)
  if (isAbsolutePath(p) || !projectPath) return p
  const win = /^[A-Za-z]:\\|^\\\\/.test(projectPath)
  return win ? `${projectPath.replace(/[\\/]+$/, '')}\\${p.replace(/\//g, '\\')}` : `${projectPath.replace(/\/+$/, '')}/${p}`
}

const slashed = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')

export function relativeTo(root: string, p: string): string | undefined {
  const r = slashed(root)
  const q = slashed(p)
  if (q === r) return ''
  return q.startsWith(`${r}/`) ? q.slice(r.length + 1) : undefined
}

export function isAbsolutePath(p: string): boolean {
  return p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\')
}

export function isHtmlPath(p: string): boolean {
  return /\.html?$/i.test(p)
}

export function isSvgPath(p: string): boolean {
  return /\.svg$/i.test(p)
}

export function isCsvPath(p: string): boolean {
  return /\.[ct]sv$/i.test(p)
}

export function isMermaidPath(p: string): boolean {
  return /\.(mmd|mermaid)$/i.test(p)
}
