// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ComputerAppWarning } from '@shared/protocol'
import type { RunningApp } from '../../ports/computer'

interface WarningRule {
  warning: ComputerAppWarning
  ids: string[]
  idPrefixes?: string[]
  names: string[]
  namePrefixes?: string[]
}

const RULES: WarningRule[] = [
  {
    warning: 'passwords',
    ids: [
      'com.1password.1password',
      'com.agilebits.onepassword7',
      'com.bitwarden.desktop',
      'com.dashlane.dashlane',
      'org.keepassxc.keepassxc',
      'com.lastpass.lastpass',
      'me.proton.pass.electron',
      'in.sinew.enpass-desktop',
      'com.apple.keychainaccess',
      'com.apple.passwords',
      'com.sibersystems.roboformmac',
      'com.nordpass.macos.nordpass',
      'com.keepersecurity.passwordmanager',
      '1password.exe',
      'bitwarden.exe',
      'dashlane.exe',
      'keepassxc.exe',
      'keepass.exe',
      'lastpass.exe',
      'proton pass.exe',
      'enpass.exe',
      'roboform.exe',
      'nordpass.exe',
      'keeperpasswordmanager.exe'
    ],
    names: ['bitwarden', 'dashlane', 'keepassxc', 'keepass', 'lastpass', 'proton pass', 'enpass', 'keychain access', 'passwords', 'roboform', 'nordpass', 'keeper password manager'],
    namePrefixes: ['1password']
  },
  {
    warning: 'moves-money',
    ids: [
      'com.ledger.live',
      'io.trezor.trezorsuite',
      'io.atomicwallet',
      'org.bitcoinfoundation.bitcoin-qt',
      'com.sparrowwallet.sparrow',
      'org.monero-project.monero-wallet-gui',
      'cc.nault', // Nault, the Nano (XNO) wallet
      'com.binance.binancedesktop',
      'exodus.exe',
      'ledger live.exe',
      'ledger wallet.exe',
      'trezor suite.exe',
      'atomic wallet.exe',
      'bitcoin-qt.exe',
      'sparrow.exe',
      'monero-wallet-gui.exe',
      'nault.exe',
      'binance.exe',
      'okx.exe'
    ],
    idPrefixes: ['electrum-'],
    names: ['exodus', 'ledger live', 'ledger wallet', 'trezor suite', 'atomic wallet', 'bitcoin core', 'bitcoin-qt', 'sparrow', 'electrum', 'monero-wallet-gui', 'nault', 'binance', 'coinbase', 'okx', 'kraken', 'kraken desktop']
  },
  {
    warning: 'sign-in-codes',
    ids: ['io.ente.auth.mac', 'com.yubico.yubioath', 'ente auth.exe', 'ente_auth.exe', 'yubico authenticator.exe', 'authy desktop.exe'],
    names: ['ente auth', 'yubico authenticator', 'authy', 'authy desktop', 'google authenticator', 'microsoft authenticator', 'proton authenticator', 'step two']
  },
  {
    warning: 'signed-in-sites',
    ids: [
      'company.thebrowser.browser',
      'company.thebrowser.dia',
      'org.chromium.chromium',
      'app.zen-browser.zen',
      'com.kagi.kagimacos',
      'com.duckduckgo.macos.browser',
      'ai.perplexity.comet',
      'com.openai.atlas',
      'chrome.exe',
      'msedge.exe',
      'brave.exe',
      'firefox.exe',
      'arc.exe',
      'opera.exe',
      'vivaldi.exe',
      'zen.exe',
      'duckduckgo.exe',
      'comet.exe'
    ],
    idPrefixes: ['com.apple.safari', 'com.google.chrome', 'com.microsoft.edgemac', 'com.brave.browser', 'org.mozilla.firefox', 'com.operasoftware.opera', 'com.vivaldi.vivaldi'],
    names: ['safari', 'chromium', 'firefox', 'arc', 'dia', 'opera', 'vivaldi', 'zen', 'zen browser', 'orion', 'duckduckgo', 'comet', 'chatgpt atlas'],
    namePrefixes: ['google chrome', 'microsoft edge', 'brave browser']
  },
  {
    warning: 'system-settings',
    ids: ['com.apple.systempreferences', 'systemsettings.exe', 'control.exe', 'regedit.exe'],
    names: ['system settings', 'system preferences', 'settings', 'control panel', 'registry editor']
  },
  {
    warning: 'files',
    ids: ['com.apple.finder', 'com.cocoatech.pathfinder', 'explorer.exe'],
    idPrefixes: ['com.binarynights.forklift'],
    names: ['finder', 'path finder', 'forklift', 'file explorer', 'windows explorer', 'explorer']
  },
  {
    warning: 'runs-commands',
    ids: [
      'com.apple.terminal',
      'com.googlecode.iterm2',
      'com.mitchellh.ghostty',
      'net.kovidgoyal.kitty',
      'dev.warp.warp-stable',
      'org.alacritty',
      'io.alacritty',
      'com.github.wez.wezterm',
      'co.zeit.hyper',
      'org.tabby',
      'com.microsoft.vscode',
      'com.microsoft.vscodeinsiders',
      'com.visualstudio.code.oss',
      'com.vscodium',
      'com.todesktop.230313mzl4w4u92',
      'com.apple.dt.xcode',
      'com.apple.scripteditor2',
      'com.google.android.studio',
      'com.panic.nova',
      'windowsterminal.exe',
      'wt.exe',
      'cmd.exe',
      'powershell.exe',
      'pwsh.exe',
      'conhost.exe',
      'wsl.exe',
      'bash.exe',
      'mshta.exe',
      'wscript.exe',
      'cscript.exe',
      'mintty.exe',
      'alacritty.exe',
      'wezterm-gui.exe',
      'warp.exe',
      'code.exe',
      'code - insiders.exe',
      'vscodium.exe',
      'cursor.exe',
      'zed.exe',
      'devenv.exe',
      'sublime_text.exe',
      'idea64.exe',
      'pycharm64.exe',
      'webstorm64.exe',
      'goland64.exe',
      'rider64.exe',
      'clion64.exe',
      'phpstorm64.exe',
      'rubymine64.exe',
      'datagrip64.exe',
      'studio64.exe'
    ],
    idPrefixes: ['com.jetbrains.', 'dev.zed.', 'com.sublimetext.'],
    names: [
      'terminal',
      'iterm',
      'iterm2',
      'ghostty',
      'kitty',
      'warp',
      'alacritty',
      'wezterm',
      'hyper',
      'windows terminal',
      'command prompt',
      'windows powershell',
      'powershell',
      'visual studio code',
      'code',
      'vscodium',
      'cursor',
      'zed',
      'xcode',
      'script editor',
      'nova'
    ],
    namePrefixes: ['sublime text', 'intellij', 'pycharm', 'webstorm', 'goland', 'rider', 'clion', 'phpstorm', 'rubymine', 'datagrip', 'android studio', 'visual studio']
  }
]

const matchesId = (rule: WarningRule, id: string): boolean =>
  rule.ids.includes(id) || (rule.idPrefixes ?? []).some((p) => id.startsWith(p))

const matchesName = (rule: WarningRule, name: string): boolean =>
  rule.names.includes(name) || (rule.namePrefixes ?? []).some((p) => name.startsWith(p))

export function appWarning(app: RunningApp): ComputerAppWarning | undefined {
  const id = app.id.toLowerCase()
  const name = app.name.toLowerCase().trim()
  const ids = [id, `${id}.exe`, `${name}.exe`]
  return (RULES.find((r) => ids.some((i) => matchesId(r, i))) ?? RULES.find((r) => matchesName(r, name)))?.warning
}
