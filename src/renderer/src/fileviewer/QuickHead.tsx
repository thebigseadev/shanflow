// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import { Check, Close, Copy, CopyPath, Folder, PopOut } from '../components/icons'
import { ENTER, ESC, ownKeyTip } from '../components/lib/keyHint'
import { useCopyFeedback } from '../components/lib/clipboard'
import { useT } from '../i18n'

export function QuickHead({
  title,
  actions,
  copyText,
  write,
  copyPath,
  toFiles,
  onOpen,
  onClose
}: {
  title: ReactNode
  actions?: ReactNode | undefined
  copyText?: (() => string) | undefined
  write?: ((text: string) => Promise<boolean>) | undefined
  copyPath?: string | undefined
  toFiles: boolean
  onOpen: () => void
  onClose?: (() => void) | undefined
}): React.JSX.Element {
  const t = useT()
  return (
    <div className="qv-head">
      {title}
      <span className="qv-acts">
        {actions}
        {copyText && <CopyIcon key={`text:${copyPath}`} name={t('files.quick.copy')} get={copyText} write={write} icon={<Copy />} />}
        {copyPath && <CopyIcon key={`path:${copyPath}`} name={t('files.quick.copyPath')} get={() => copyPath} icon={<CopyPath />} />}
        <button
          className="qv-ico"
          data-tip={t(toFiles ? 'thread.file.openInFiles' : 'files.quick.openWindow.tip')}
          {...ownKeyTip(ENTER)}
          aria-label={t(toFiles ? 'thread.file.openInFiles' : 'files.quick.openWindow.label')}
          onClick={onOpen}
        >
          {toFiles ? <Folder /> : <PopOut />}
        </button>
        {onClose && (
          <button className="qv-ico" data-tip={t('common.close')} {...ownKeyTip(ESC)} aria-label={t('common.close')} onClick={onClose}>
            <Close />
          </button>
        )}
      </span>
    </div>
  )
}

interface CopyIconProps {
  name: string
  get: () => string
  write?: ((text: string) => Promise<boolean>) | undefined
  icon: ReactNode
}

function CopyIcon({ name, get, write, icon }: CopyIconProps): React.JSX.Element {
  const t = useT()
  const { copied, copy } = useCopyFeedback(get, undefined, write)
  const tip = copied ? t('common.copied') : name
  return (
    <button className="qv-ico" data-tip={tip} aria-label={tip} onClick={copy}>
      {copied ? <Check /> : icon}
    </button>
  )
}
