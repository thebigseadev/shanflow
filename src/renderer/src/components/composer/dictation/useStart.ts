// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'

const api = window.api

export type Wanted = () => boolean

let newest: object | null = null

export function useStart() {
  const own = useRef<object | null>(null)

  const start = (steps: (wanted: Wanted) => Promise<void>): Promise<void> => {
    const mine = {}
    own.current = newest = mine
    const wanted = (): boolean => newest === mine
    return steps(wanted).finally(() => {
      if (wanted()) newest = null
    })
  }

  const callOff = (): boolean => {
    if (!newest || newest !== own.current) return false
    newest = null
    void api.cancelDictation()
    return true
  }

  return { start, callOff }
}
