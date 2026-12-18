// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export function frontmatterField(text: string, key: 'name' | 'description'): string | undefined {
  const v = new RegExp(`${key}:\\s*(.+)`).exec(/^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '')?.[1]
  return v?.trim().replace(/^["']|["']$/g, '')
}

export function skillDescription(text: string): string {
  return ((frontmatterField(text, 'description') ?? '').split(/\\n|\. /)[0] ?? '').slice(0, 110)
}
