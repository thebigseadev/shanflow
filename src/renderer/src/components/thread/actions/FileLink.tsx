// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { activateProps } from '../../lib/activate'
import { openFileFromEvent } from '../../lib/openFile'
import { fullWindowTip } from '../../lib/chords'
import { FileMenu } from '../prose/FileMenu'
import { useFileMenu } from '../prose/useFileMenu'

export { fullWindowTip }

export function FileLink({
  path,
  text,
  shown = text,
  className = 'act-openable',
  title
}: {
  path: string
  text: string
  shown?: ReactNode
  className?: string
  title?: string | undefined
}) {
  const menu = useFileMenu()
  return (
    <>
      <span
        className={className}
        {...activateProps((e) => openFileFromEvent(e, path))}
        data-tip={title ?? fullWindowTip(text)}
        onContextMenu={menu.onContextMenu}
      >
        {shown}
      </span>
      {menu.pos && <FileMenu path={path} pos={menu.pos} onClose={menu.close} />}
    </>
  )
}
