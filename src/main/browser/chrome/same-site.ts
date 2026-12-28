// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Cdp } from '../cdp/lease'

const LETS_GO = new Set(['keyUp', 'mouseReleased', 'Page.setInterceptFileChooserDialog', 'Runtime.disable'])

export function whileUsable(cdp: Cdp, check: () => void): Cdp {
  return {
    send: async <T>(method: string, params?: object): Promise<T> => {
      if (LETS_GO.has((params as { type?: string } | undefined)?.type ?? method)) return cdp.send<T>(method, params)
      check()
      const answer = await cdp.send<T>(method, params)
      if (!method.startsWith('Input.')) check()
      return answer
    }
  }
}
