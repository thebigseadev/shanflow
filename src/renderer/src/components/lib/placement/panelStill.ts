// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useLayoutEffect, type RefObject } from 'react'

let still = false

export const panelStill = (): boolean => still

export const setPanelStill = (on: boolean): void => {
  still = on
}

export function useStillFrame(frame: RefObject<HTMLElement | null>, shown: unknown): void {
  useLayoutEffect(() => {
    if (still) frame.current?.setAttribute('data-still', '')
  }, [frame, shown])
}

function settleNow(el: HTMLElement): void {
  el.style.transition = 'none'
  el.getBoundingClientRect()
  el.style.transition = ''
}

export function useStillRail(rail: RefObject<HTMLElement | null>, away: boolean): void {
  useLayoutEffect(() => {
    if (still && rail.current) settleNow(rail.current)
  }, [rail, away])
}
