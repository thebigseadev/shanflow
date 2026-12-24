// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { appendFileSync, closeSync, fstatSync, openSync, readSync } from 'fs'

const NEWLINE = 0x0a

export function appendLines(path: string, lines: string): number {
  const fd = openSync(path, 'a+')
  try {
    const { size } = fstatSync(fd)
    const last = Buffer.alloc(1, NEWLINE)
    if (size > 0) readSync(fd, last, 0, 1, size - 1)
    const lead = last[0] === NEWLINE ? '' : '\n'
    appendFileSync(fd, lead + lines, 'utf8')
    return size + lead.length
  } finally {
    closeSync(fd)
  }
}
