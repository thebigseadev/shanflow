// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ExtensionBrowser } from '@shared/protocol'
import type { T } from '../../i18n'

export const reopenLine = (t: T, browser: ExtensionBrowser | null | undefined): string =>
  browser ? t('settings.browser.ext.reopen', { browser }) : t('settings.browser.ext.reopenAny')
