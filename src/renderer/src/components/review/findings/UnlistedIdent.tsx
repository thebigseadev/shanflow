// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { leafName } from '../../lib/uniqueSuffix'
import { useT } from '../../../i18n'

export function UnlistedIdent({ path }: { path: string }) {
  const t = useT()
  return (
    <span className="fname" data-tip={path}>
      <span className="b">{leafName(path)}</span>
      <span className="kind">{t('review.file.notChanged')}</span>
    </span>
  )
}
