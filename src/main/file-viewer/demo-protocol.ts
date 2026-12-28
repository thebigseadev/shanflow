// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createHash } from 'node:crypto'
import { session, webContents, type CustomScheme, type Session } from 'electron'
import { readFileSync, statSync } from 'fs'
import { dirname, extname, relative, sep } from 'path'
import { CHANNELS, type DemoMount } from '@shared/protocol'
import { canonicalPath } from '../allowed-root'
import { isWithin } from '../platform/is-within'
import { resolveWithin } from './file-viewer'

export const DEMO_SCHEME = 'demo'
export const DEMO_PARTITION = 'demo'

const MAX_BYTES = 10 * 1024 * 1024

const DEMO_CSP =
  "default-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; " +
  "style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

const CONTENT_TYPE: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  map: 'application/json',
  txt: 'text/plain'
}

function contentType(path: string): string {
  return CONTENT_TYPE[extname(path).slice(1).toLowerCase()] ?? 'application/octet-stream'
}

export const demoScheme: CustomScheme = {
  scheme: DEMO_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true }
}

const mounted = new Map<string, string>()
let contained: Session | null = null
let offline: Promise<void> | undefined

export function demoSession(): Session {
  if (contained) return contained
  const ses = session.fromPartition(DEMO_PARTITION)
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !isDemoUrl(details.url) }))
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.protocol.handle(DEMO_SCHEME, answer)
  offline = ses.setProxy({ mode: 'fixed_servers', proxyRules: '127.0.0.1:1', proxyBypassRules: '<-loopback>' })
  contained = ses
  return ses
}

export const isDemoSession = (ses: Session): boolean => ses === contained
export const isDemoUrl = (url: string): boolean => url.startsWith(`${DEMO_SCHEME}://`)

export async function mountDemo(fileAbsPath: string, roots: string[]): Promise<Omit<DemoMount, 'canOpen'>> {
  demoSession()
  await offline
  const file = canonicalPath(fileAbsPath)
  const root = roots.map(canonicalPath).find((r) => isWithin(r, file)) ?? dirname(file)
  const host = createHash('sha256').update(root).digest('hex').slice(0, 16)
  mounted.set(host, root)
  const rel = relative(root, file) || 'index.html'
  return { url: `${DEMO_SCHEME}://${host}/${rel.split(sep).map(encodeURIComponent).join('/')}`, tooBig: tooBig(file) }
}

const pageOf = ({ host, pathname }: URL): string => `${DEMO_SCHEME}://${host}${pathname}`.replace(/[;,]/g, encodeURIComponent)

function tellIfMissing(page: string, refused: { 'blocked-uri': string; 'effective-directive': string }): void {
  if (!/^(http|ws)s?:/.test(refused['blocked-uri']) || refused['effective-directive'] === 'form-action') return
  for (const guest of webContents.getAllWebContents()) {
    const shown = isDemoSession(guest.session) && guest.getURL()
    if (shown && pageOf(new URL(shown)) === page) guest.hostWebContents?.send(CHANNELS.demoBlocked, guest.id)
  }
}

async function answer(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (request.method !== 'POST') return serve(url)
  tellIfMissing(pageOf(url), JSON.parse(await request.text())['csp-report'])
  return new Response(null, { status: 204 })
}

function serve(url: URL): Response {
  const policy = `${DEMO_CSP}; report-uri ${pageOf(url)}`
  const notFound = (): Response => new Response('not found', { status: 404, headers: { 'content-security-policy': policy } })
  const root = mounted.get(url.host)
  const abs = root && resolveWithin(root, decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html')
  if (!abs || !isWithin(root, canonicalPath(abs))) return notFound()
  try {
    if (tooBig(abs)) return new Response('too large', { status: 413 })
    return new Response(readFileSync(abs), {
      headers: { 'content-type': contentType(abs), 'content-security-policy': policy, 'cache-control': 'no-store' }
    })
  } catch {
    return notFound()
  }
}

const tooBig = (file: string): boolean => (statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES
