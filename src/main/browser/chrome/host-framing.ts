// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const MAX_FRAME = 64 * 1024 * 1024

export function frame(msg: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(msg), 'utf8')
  const head = Buffer.alloc(4)
  head.writeUInt32LE(body.length, 0)
  return Buffer.concat([head, body])
}

export class FrameReader {
  private chunks: Buffer[] = []
  private held = 0
  private needed = 4

  public push(chunk: Buffer): unknown[] {
    this.chunks.push(chunk)
    this.held += chunk.length
    if (this.held < this.needed) return []
    let buf = this.chunks.length === 1 ? chunk : Buffer.concat(this.chunks)
    const out: unknown[] = []
    this.needed = 4
    while (buf.length >= 4) {
      const len = buf.readUInt32LE(0)
      if (len > MAX_FRAME) throw new Error(`frame of ${len} bytes`)
      this.needed = 4 + len
      if (buf.length < this.needed) break
      out.push(parseJson(buf.subarray(4, this.needed).toString('utf8')))
      buf = buf.subarray(this.needed)
      this.needed = 4
    }
    this.chunks = [buf]
    this.held = buf.length
    return out
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
