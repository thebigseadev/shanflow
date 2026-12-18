import { describe, expect, it } from 'vitest'
import { matchProjects, projectFolderRef } from '../../../src/shared/conversation-ref'
import { mergeFileRefs } from '../../../src/renderer/src/components/composer/mention'
import type { Project } from '../../../src/shared/protocol'

const project = (id: string, name: string, path: string): Project =>
  ({ id, name, path, addedAt: 0, workspaceId: 'w' }) as unknown as Project

const projects = [
  project('p1', 'DMS', 'D:\\Works\\DMS'),
  project('p2', 'Đặt lịch', 'D:\\Works\\dat-lich'),
  project('p3', 'shanflow', 'D:\\Works\\shanflow'),
  project('p4', 'ai_learning_plan', 'D:\\Works\\ai_learning_plan')
]

describe('@ lists projects and folders the way the Claude app does', () => {
  it('P1 matches other projects by name or folder, ignoring accents, recent first', () => {
    const recent = new Map([['p4', 300], ['p1', 200], ['p2', 100]])
    const at = (id: string) => recent.get(id) ?? 0
    expect(matchProjects(projects, 'p3', '', at).map((p) => p.id)).toEqual(['p4', 'p1', 'p2'])
    expect(matchProjects(projects, 'p3', 'dat', at).map((p) => p.id)).toEqual(['p2'])
    expect(matchProjects(projects, undefined, 'shan', at).map((p) => p.id)).toEqual(['p3'])
    expect(matchProjects(projects, 'p3', 'learning', at, 1).map((p) => p.id)).toEqual(['p4'])
  })

  it('P2 turns a project path into a folder chip that points at the absolute path', () => {
    expect(projectFolderRef('D:\\Works\\DMS')).toEqual({ root: 'D:/Works', path: 'DMS/' })
    expect(projectFolderRef('/home/a/app/')).toEqual({ root: '/home/a', path: 'app/' })
    expect(projectFolderRef('D:\\')).toEqual({ root: undefined, path: 'D:/' })
  })

  it('P3 shows folders before files when nothing is typed after @', () => {
    const files = [{ path: 'a/x.zip' }, { path: 'b.py' }]
    const folders = [{ path: 'a/' }, { path: 'src/' }]
    expect(mergeFileRefs(files, folders, '').map((f) => f.path)).toEqual(['a/', 'src/', 'a/x.zip', 'b.py'])
    expect(mergeFileRefs(files, folders, 'src').map((f) => f.path)).toEqual(['src/', 'a/x.zip', 'b.py', 'a/'])
  })
})
