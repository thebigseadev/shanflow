// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { PromptImage } from '@shared/protocol'
import { CallError } from './call-error'
import { PHOTO_MAX_CHARS, PHOTO_MAX_SIDE, PHOTOS_MAX } from './wire'

const FRAME = new Set([0xc0, 0xc1, 0xc2])
const TABLES = new Set([0xc4, 0xdb, 0xdd, 0xfe])
const isApp = (marker: number): boolean => marker >= 0xe0 && marker <= 0xef

function jpegSize(b: Buffer): { width: number; height: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  let at = 2
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!
    if (FRAME.has(marker)) return { height: b.readUInt16BE(at + 5), width: b.readUInt16BE(at + 7) }
    if (!TABLES.has(marker) && !isApp(marker)) return null
    at += 2 + b.readUInt16BE(at + 2)
  }
  return null
}

const fits = (side: number): boolean => side > 0 && side <= PHOTO_MAX_SIDE

function photo(v: unknown): PromptImage {
  if (typeof v !== 'string' || v.length > PHOTO_MAX_CHARS) throw new CallError('bad-args', 'photo')
  const bytes = Buffer.from(v, 'base64')
  const data = bytes.toString('base64')
  const size = data === v ? jpegSize(bytes) : null
  if (!size || !fits(size.width) || !fits(size.height)) throw new CallError('bad-args', 'photo')
  return { mediaType: 'image/jpeg', data }
}

export function photosOf(v: unknown): PromptImage[] | undefined {
  if (v === undefined) return undefined
  if (!Array.isArray(v) || v.length < 1 || v.length > PHOTOS_MAX) throw new CallError('bad-args', 'photos')
  return v.map(photo)
}
