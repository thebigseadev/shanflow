// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const EXTENSION_ID = 'iofeembagpaicippljkiaflpalfppndb'

export const STORE_EXTENSION_IDS = {
  chromeWebStore: 'kfglanondcemeaploakegialaafjnkjk',
  edgeAddons: 'hnaamillifjbaadjjfimhkbgpmefcnpk'
}

export const NATIVE_HOST_NAME = 'dev.shanflow.browser'

export const extensionIds = (): string[] => [EXTENSION_ID, STORE_EXTENSION_IDS.chromeWebStore, STORE_EXTENSION_IDS.edgeAddons].filter(Boolean)

export function extensionOrigins(): string[] {
  return extensionIds().map((id) => `chrome-extension://${id}/`)
}
