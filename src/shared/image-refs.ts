// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const IMG_REF_RE = /\[Image:\s*source:\s*([^\]]+?)\s*\]/g

export function splitImageRefs(text: string): { paths: string[]; rest: string } {
  const paths: string[] = []
  let m: RegExpExecArray | null
  IMG_REF_RE.lastIndex = 0
  while ((m = IMG_REF_RE.exec(text))) if (m[1]) paths.push(m[1])
  return { paths, rest: text.replace(IMG_REF_RE, '').trim() }
}
