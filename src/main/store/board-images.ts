// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BoardAnswerImage, BoardImage, PromptImage } from '@shared/protocol'
import { imageMime } from '@shared/file-lang'

function imageFile(mediaType: string): string {
  const file = `${crypto.randomUUID()}.${mediaType.replace('image/', '')}`
  if (imageMime(file) !== mediaType) throw new Error(`Not an image: ${mediaType}`)
  return file
}

export function readBoardImage(path: string): PromptImage | undefined {
  const mediaType = imageMime(path)
  return mediaType && existsSync(path) ? { mediaType, data: readFileSync(path, 'base64') } : undefined
}

export function writeBoardImages(folder: string, images: readonly BoardAnswerImage[]): BoardImage[] {
  const drawn = images.map(({ name, mediaType, data }) => ({ file: imageFile(mediaType), name, pixels: Buffer.from(data, 'base64') }))
  if (drawn.length) mkdirSync(folder, { recursive: true })
  return drawn.map(({ file, name, pixels }) => {
    writeFileSync(join(folder, file), pixels)
    return { file, name, size: pixels.length }
  })
}

export function deleteBoardImages(folder: string, images?: readonly BoardImage[]): void {
  const paths = images ? images.map(({ file }) => join(folder, file)) : [folder]
  for (const path of paths) rmSync(path, { recursive: true, force: true })
}
