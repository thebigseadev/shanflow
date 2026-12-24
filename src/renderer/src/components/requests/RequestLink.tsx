// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AnchorHTMLAttributes } from 'react'
import type { OpenRequest } from '@shared/protocol'
import { useT } from '../../i18n'
import { OutGlyph } from './glyphs'
import { requestLabel } from './requestLabel'

type Props = { request: OpenRequest } & Pick<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'role' | 'onClick'>

export function RequestLink({ request, className = '', ...rest }: Props) {
  const t = useT()
  return (
    <a className={`rq-link ${className}`} href={request.url} target="_blank" rel="noreferrer" {...rest}>
      {requestLabel(request, t)}
      <OutGlyph />
    </a>
  )
}
