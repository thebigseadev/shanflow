// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SyntheticEvent } from 'react'

export function keepOneParagraph({ currentTarget: field }: SyntheticEvent<HTMLTextAreaElement>): void {
  if (!field.value.includes('\n')) return
  const cursor = field.selectionEnd
  field.value = field.value.replaceAll('\n', ' ')
  field.setSelectionRange(cursor, cursor)
}
