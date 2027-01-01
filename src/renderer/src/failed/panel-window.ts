// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readLook } from './look'
import { button, draw, make } from './message'

let failed = false

export async function panelWindowFailed(error: unknown, ground: 'panel' | 'card' = 'panel'): Promise<void> {
  reportError(error)
  if (failed) return
  failed = true
  const look = await readLook()
  draw(look, ground, [make('p', 'alone', look.words.panel)], [button('again', look.words.again, () => location.reload())])
}
