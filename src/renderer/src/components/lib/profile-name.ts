// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import type { ActionCard, BrowserProfile } from '@shared/protocol'
import { useStore } from '../../store'

export interface ShownProfile {
  name: string
  inline: string | undefined
  full: string
  numbered: boolean
}

type Reading = 'again' | 'once' | 'off'

const NONE: BrowserProfile[] = []
const NO_NAMES: Record<string, string> = {}

function shownProfile(p: BrowserProfile, all: readonly BrowserProfile[], own: Record<string, string>): ShownProfile {
  const plain = (one: BrowserProfile): string => one.name ?? own[one.id] ?? one.browser ?? one.label
  const twin = all.some((o) => o.id !== p.id && o.browser === p.browser && plain(o).toLowerCase() === plain(p).toLowerCase())
  const numbered = twin && !p.name
  const known = p.name ?? own[p.id]
  const name = known ?? (numbered ? p.label : plain(p))
  const inline = known && p.browser && !known.startsWith(p.browser) ? (numbered ? p.label : p.browser) : undefined
  return { name, inline, full: inline ? `${inline} · ${name}` : name, numbered }
}

function useNames(reading: Reading): { all: readonly BrowserProfile[]; shown: (profile: BrowserProfile) => ShownProfile } {
  const wanted = reading !== 'off'
  const all = useStore((s) => (wanted && s.chromeExtension?.profiles) || NONE)
  const own = useStore((s) => (wanted ? s.browserOwnNames : NO_NAMES))
  const unread = useStore((s) => wanted && s.chromeExtension === null)
  const hydrate = useStore((s) => s.hydrateChromeExtension)
  const readNames = useStore((s) => s.hydrateBrowserOwnNames)
  const known = all.map((p) => p.name ?? p.id).join()
  useEffect(() => {
    if (unread) void hydrate()
  }, [unread, hydrate])
  useEffect(() => {
    if (known) void readNames(known, reading === 'again')
  }, [known, reading, readNames])
  return { all, shown: (profile) => shownProfile(profile, all, own) }
}

export const useShownProfiles = (): ((profile: BrowserProfile) => ShownProfile) => useNames('again').shown

export function useShownLabel(wanted: boolean): (label: string) => string {
  const { all, shown } = useNames(wanted ? 'once' : 'off')
  return (label) => {
    const profile = all.find((p) => p.label === label)
    return profile ? shown(profile).full : label
  }
}

export function useShownStep<T extends { role: string; card?: ActionCard } | undefined>(item: T): T {
  const id = item?.card?.browserProfile
  const { all, shown } = useNames(id ? 'once' : 'off')
  const profile = all.find((p) => p.id === id)
  return profile ? { ...item!, card: { ...item!.card!, name: shown(profile).full } } : item
}
