// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MessageKey } from './i18n'
import type { DangerKind } from './protocol'

export const DANGER_TEXT: Record<DangerKind, MessageKey> = {
  egress: 'thread.danger.egress',
  'reads-secrets': 'thread.danger.readsSecrets',
  'overwrites-disk': 'thread.danger.overwritesDisk',
  'runs-downloaded-code': 'thread.danger.runsDownloadedCode',
  'deletes-files': 'thread.danger.deletesFiles',
  'discards-work': 'thread.danger.discardsWork',
  'rewrites-history': 'thread.danger.rewritesHistory',
  'publishes-package': 'thread.danger.publishesPackage',
  'changes-server-data': 'thread.danger.changesServerData',
  'stops-processes': 'thread.danger.stopsProcesses',
  'changes-permissions': 'thread.danger.changesPermissions',
  'runs-as-root': 'thread.danger.runsAsRoot',
  'runs-as-admin': 'thread.danger.runsAsAdmin',
  'runs-remote-trigger': 'thread.danger.runsRemoteTrigger',
  'changes-design-project': 'thread.danger.changesDesignProject',
  'writes-outside-project': 'thread.danger.writesOutsideProject'
}
