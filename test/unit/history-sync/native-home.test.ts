import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { MAX_ROLLOUT_DAY_DIRS, agyNativeHome, findCodexRollout, isSafeSessionId, resumeTerminalSpec } from '../../../src/main/session/native-home'

const TID = '01a2830d-7822-70f1-91a5-4ef8581d7910'

function tree(files: Record<string, string[]>): (dir: string) => string[] {
  return (dir) => files[dir] ?? []
}

describe('where a session lives in its own engine', () => {
  it('N1 finds a Codex rollout by thread id, newest day first', () => {
    const root = join('h', 'sessions')
    const list = tree({
      [root]: ['2026', 'notes.txt'],
      [join(root, '2026')]: ['11', '12'],
      [join(root, '2026', '12')]: ['16', '17'],
      [join(root, '2026', '12', '17')]: [`rollout-2026-12-17T15-10-27-${TID}.jsonl`],
      [join(root, '2026', '12', '16')]: [`rollout-2026-12-16T09-00-00-${TID}.jsonl`]
    })
    expect(findCodexRollout(root, TID, list)).toBe(join(root, '2026', '12', '17', `rollout-2026-12-17T15-10-27-${TID}.jsonl`))
    expect(findCodexRollout(root, 'ffffffff-0000-0000-0000-000000000000', list)).toBeUndefined()
  })

  it('N2 stops after the day-folder cap', () => {
    const root = 'r'
    const days = Array.from({ length: MAX_ROLLOUT_DAY_DIRS + 5 }, (_, i) => String(i + 1).padStart(4, '0'))
    const files: Record<string, string[]> = { [root]: ['2026'], [join(root, '2026')]: ['01'], [join(root, '2026', '01')]: days }
    files[join(root, '2026', '01', days[0]!)] = [`rollout-x-${TID}.jsonl`]
    expect(findCodexRollout(root, TID, tree(files))).toBeUndefined()
  })

  it('N3 only lets plain ids onto a command line', () => {
    expect(isSafeSessionId(TID)).toBe(true)
    expect(isSafeSessionId('abc & del *')).toBe(false)
    expect(isSafeSessionId('-rf')).toBe(false)
    expect(isSafeSessionId(undefined)).toBe(false)
    expect(resumeTerminalSpec('win32', 'C:\\p', { bin: 'claude', args: ['--resume', '$(x)'] })).toBeUndefined()
  })

  it('N4 opens a terminal that runs the resume command in the project folder', () => {
    const bin = "C:\\Users\\An O'Neil\\codex.exe"
    const win = resumeTerminalSpec('win32', 'D:\\Works\\app', { bin, args: ['resume', TID] })
    expect(win).toEqual({
      cmd: 'cmd',
      args: ['/c', 'start', '', 'powershell', '-NoExit', '-Command', `& 'C:\\Users\\An O''Neil\\codex.exe' resume ${TID}`],
      options: { cwd: 'D:\\Works\\app' }
    })
    const mac = resumeTerminalSpec('darwin', '/w/app', { bin: '/usr/local/bin/claude', args: ['--resume', TID] })
    expect(mac?.cmd).toBe('osascript')
    expect(mac?.args[1]).toContain(`cd '/w/app' && '/usr/local/bin/claude' --resume ${TID}`)
    expect(resumeTerminalSpec('linux', '/w/app', { bin: 'agy', args: ['--resume', TID] })?.args).toEqual([
      '-e',
      'sh',
      '-c',
      `cd '/w/app' && 'agy' --resume ${TID}; exec sh`
    ])
  })
})

describe('Antigravity conversation id behind a ShanFlow session', () => {
  it('N6 accepts flags such as --no-daemon after the id', () => {
    const spec = resumeTerminalSpec('win32', 'D:\\w', { bin: 'codex.exe', args: ['resume', TID, '--no-daemon'] })
    expect(spec?.args.at(-1)).toBe(`& 'codex.exe' resume ${TID} --no-daemon`)
  })

  it('N7 offers agy --resume only for conversations in the CLI store', () => {
    const cli = join('h', '.gemini', 'antigravity-cli')
    const ide = join('h', '.gemini', 'antigravity')
    const cid = 'd3538aa1-27b3-432b-a6d8-76c74f714053'
    const inCli = join(cli, 'conversations', `${cid}.db`)
    const inIde = join(ide, 'conversations', `${cid}.db`)
    expect(agyNativeHome(inCli, cli, 'agy.exe', cid)).toEqual({ file: inCli, resume: { bin: 'agy.exe', args: ['--resume', cid] } })
    expect(agyNativeHome(inIde, cli, 'agy.exe', cid)).toEqual({ file: inIde })
    expect(agyNativeHome(undefined, cli, 'agy.exe', cid)).toEqual({})
  })

  it('N5 maps an acp_ id to the agy conversation uuid', async () => {
    const { agyNativeId } = await import('../../../src/main/antigravity/acp/agy-imports')
    expect(agyNativeId('acp_d3538aa127b3432ba6d876c74f714053')).toBe('d3538aa1-27b3-432b-a6d8-76c74f714053')
    expect(agyNativeId('0643b0f1-210e-4dac-a6fd-9633dabdb7ea')).toBe('0643b0f1-210e-4dac-a6fd-9633dabdb7ea')
  })
})
