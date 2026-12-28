// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface FilePaths {
  asked: string
  real: string
}

const KEY_FILE = /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?(?:\.(?!pub$).*)?$|\.(?:pem|key|p8|p12|pfx|ppk|jks|keystore|kdbx)$/
const CREDENTIALS_FILE =
  /^(?:(?:credentials?|secrets?)(?:\.(?:json|ya?ml|toml|ini|csv|xml|txt))?|client_secret.*\.json|service[-_]?account.*\.json|_netrc|kubeconfig)$/
const SECRET_FILE = [KEY_FILE, CREDENTIALS_FILE]
const SECRET_DOT_FILE = /^\.(?:env(?!\.(?:example|sample|template)$)(?:\..*)?|netrc|npmrc|pypirc|pgpass|git-credentials)$/
const SECRET_FOLDER = /^\.(?:git|ssh|aws|azure|gcloud|gnupg|kube|docker|secrets)$/
const WINDOWS_SHORT_NAME = /^[^~]{1,6}~\d+(?:\.[^.]{0,3})?$/

export function scopeOf(file: FilePaths): string {
  if (readable(file, '')) return ''
  const names = namesOf(file.asked)
  const at = names.slice(0, -1).findLastIndex((name) => name.startsWith('.'))
  const folder = `${names.slice(0, at + 1).join('/')}/`
  return at >= 0 && !SECRET_FOLDER.test(names[at]!) && readable(file, folder) ? folder : file.asked
}

export function isSecretFile(path: string): boolean {
  const names = namesOf(path)
  return names.some((name) => SECRET_FOLDER.test(name)) || [...SECRET_FILE, SECRET_DOT_FILE].some((secret) => secret.test(names.at(-1)!))
}

export function readable({ asked, real }: FilePaths, scope: string): boolean {
  if (scope !== '' && asked === scope) return true
  return [asked, linked(real)].every((path) => ordinary(path) || (scope.endsWith('/') && within(path, scope)))
}

function within(path: string, folder: string): boolean {
  const names = namesOf(path)
  const above = namesOf(folder).slice(0, -1)
  return above.every((name, i) => name === names[i]) && ordinary(names.slice(above.length).join('/'))
}

function ordinary(path: string): boolean {
  const names = namesOf(path)
  return !names.some((name) => name.startsWith('.') || WINDOWS_SHORT_NAME.test(name)) && !SECRET_FILE.some((secret) => secret.test(names.at(-1)!))
}

const linked = (real: string): string => real.replace(/(^|[\\/])node_modules[\\/]\.[^\\/]+(?=[\\/])/g, '$1node_modules')

const namesOf = (path: string): string[] => path.toLowerCase().split(/[\\/]/).map((name) => name.replace(/::\$data$|(?<=[^. ])[. ]+$/, ''))
