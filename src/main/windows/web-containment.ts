// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const RENDERER_HTML = new Set(['index.html', 'fileviewer.html', 'review.html', 'tool-window.html'])
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])

export function isSameAppDocument(current: string, target: string): boolean {
  try {
    const c = new URL(current)
    const t = new URL(target)
    return c.protocol === t.protocol && c.host === t.host && c.pathname === t.pathname
  } catch {
    return false
  }
}

export function isTrustedSenderUrl(
  url: string | undefined,
  isDev: boolean,
  devUrl: string | undefined
): boolean {
  if (!url) return false
  try {
    const u = new URL(url)
    if (isDev) {
      if (!devUrl) return false
      const d = new URL(devUrl)
      return u.protocol === d.protocol && u.host === d.host
    }
    if (u.protocol !== 'file:') return false
    const parts = u.pathname.split('/')
    const base = parts.at(-1)
    return parts.at(-2) === 'renderer' && !!base && RENDERER_HTML.has(base)
  } catch {
    return false
  }
}

export function isAllowedExternalUrl(url: string): boolean {
  try {
    return EXTERNAL_PROTOCOLS.has(new URL(url).protocol)
  } catch {
    return false
  }
}

export class CrashLoopTracker {
  private readonly hits: number[] = []
  public constructor(
    private readonly max = 3,
    private readonly windowMs = 60_000
  ) {}

  public clear(): void {
    this.hits.length = 0
  }

  public shouldReload(now: number): boolean {
    this.hits.push(now)
    while (this.hits.length > 0 && now - (this.hits[0] ?? now) > this.windowMs) this.hits.shift()
    return this.hits.length <= this.max
  }
}

export interface RendererMemory {
  workingSetKb: number
  peakKb: number
  privateKb: number | undefined
  at: number
}

type MetricRow = { pid: number; memory: { workingSetSize: number; peakWorkingSetSize: number; privateBytes?: number } }

export function pickRendererMemory(metrics: readonly MetricRow[], pid: number, at: number): RendererMemory | undefined {
  const m = metrics.find((p) => p.pid === pid)?.memory
  return m && { workingSetKb: m.workingSetSize, peakKb: m.peakWorkingSetSize, privateKb: m.privateBytes, at }
}

export function memoryNote(sample: RendererMemory | undefined, now: number): string {
  if (!sample) return 'mem=unsampled'
  const mb = (kb: number): number => Math.round(kb / 1024)
  const priv = sample.privateKb === undefined ? '' : ` private=${mb(sample.privateKb)}MB`
  return `mem=${mb(sample.workingSetKb)}MB peak=${mb(sample.peakKb)}MB${priv} age=${Math.round((now - sample.at) / 1000)}s`
}
