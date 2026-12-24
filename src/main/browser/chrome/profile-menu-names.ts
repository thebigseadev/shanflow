// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
type Entry = Record<string, unknown>

interface Named {
  person: string
  local: string
  byDefault: boolean
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

export function menuNames(entries: Record<string, Entry>): Record<string, string> {
  const all = Object.entries(entries).map(([folder, entry]) => ({ folder, ...namedOf(entry) }))
  return Object.fromEntries(all.map((one) => [one.folder, shown(one, all.filter((other) => other !== one))]))
}

function namedOf(entry: Entry): Named {
  const text = (key: string): string => {
    const value = entry[key]
    return typeof value === 'string' ? value.trim() : ''
  }
  const company = text('enterprise_label')
  return {
    person: text('gaia_given_name') || text('gaia_name'),
    local: company || text('name'),
    byDefault: !company && entry['is_using_default_name'] === true
  }
}

function shown(one: Named, others: readonly Named[]): string {
  const { person, local, byDefault } = one
  if (!person) return local
  const alone = same(person, local) || !local || (byDefault && !others.some((other) => other.person === person && (other.byDefault || same(other.local, person))))
  return alone ? person : `${person} (${local})`
}
