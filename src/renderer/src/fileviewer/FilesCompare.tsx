// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InAppPlacement } from '@shared/protocol'
import { useStore } from '../store'
import { SurfaceHead } from '../components/lib/placement/SurfaceHead'
import { MaximizeButton } from '../components/lib/placement/MaximizeButton'
import { useListStop } from '../components/lib/placement/ListStop'
import { CompareGlyph } from '../components/sidebar/menu-glyphs'
import { leafName } from '../components/lib/uniqueSuffix'
import { useGitFiles } from '../components/lib/useGitFiles'
import { useReaderPrefs } from '../components/review/TimePointReader'
import { BranchCompare, CompareTitle } from './BranchCompare'
import { FILES_RUNGS, useFilesPlacement } from './filesPlacement'
import { useT } from '../i18n'

export function FilesCompareReader({
  placement,
  path,
  branch,
  lead,
  slide,
  heading
}: {
  lead?: React.ReactNode
  slide?: React.ReactNode
  heading?: React.ReactNode
  placement: InAppPlacement
  path: string
  branch: string
}): React.JSX.Element {
  const t = useT()
  const hideFiles = useStore((s) => s.hideFiles)
  const browseFile = useStore((s) => s.browseFile)
  const onPlacement = useFilesPlacement()
  const prefs = useReaderPrefs()
  const git = useGitFiles()(path)
  const stamp = git ? `${git.changeType}${git.additions}:${git.deletions}` : ''
  const stop = useListStop()
  const narrow = !stop?.wide
  return (
    <div className={`glance-reader cmp-reader${narrow ? ' docked' : ''}`}>
      <SurfaceHead
        dock={narrow}
        lead={lead}
        title={heading ?? (
          <span className="cmp-head" data-tip={t('files.compare.tip', { path, branch })}>
            <CompareGlyph className="cmp-ico" />
            <CompareTitle name={leafName(path)} branch={branch} />
          </span>
        )}
        actions={
          !heading && stop && (stop.beside || stop.solo) && <MaximizeButton maximized={stop.solo} onToggle={() => stop.setSolo(!stop.solo)} />
        }
        placement={placement}
        allowedModes={FILES_RUNGS}
        onPlacement={onPlacement}
        switcherLabel={t('files.placement')}
        onClose={hideFiles}
        closeTitle={t('files.close')}
      />
      <div className="cmp-body-wrap">
        <BranchCompare path={path} branch={branch} stamp={stamp} prefs={prefs} onOpenAt={(line) => browseFile(path, line)} />
      </div>
      {slide}
    </div>
  )
}
