// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { copyReply } from '../components/thread/prose/copyReply'
import { useStore } from '../store'
import { browseHere } from '../store/slices/browser'
import { overlayAbove } from '../store/surface-ladder'
import { GlanceReader } from './GlanceReader'

export function useGlanceReader(): React.JSX.Element | null {
  const glance = useStore((s) => s.glance)
  const close = useStore((s) => s.closeGlance)
  const promote = useStore((s) => s.promoteGlance)
  const openWindow = useStore((s) => s.openGlanceWindow)
  const step = useStore((s) => s.glanceStep)
  const browse = useStore(browseHere)
  if (!glance) return null
  return (
    <GlanceReader
      path={glance.path}
      line={glance.line}
      inline={glance.inline}
      diff={glance.diff}
      copyReply={glance.inline?.reply ? copyReply : undefined}
      onWalk={glance.walk || glance.messages ? step : undefined}
      onOpenFiles={glance.inline ? undefined : promote}
      onOpenWindow={openWindow}
      onBrowse={browse}
      placement="popover"
      onClose={close}
      overlayAbove={() => overlayAbove(useStore.getState(), 'glance')}
    />
  )
}
