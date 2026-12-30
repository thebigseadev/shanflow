// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { BoardItem, BoardNamed, BoardOutput, BoardOutputFound, GitCommit } from '@shared/protocol'
import { boardItemOutputs } from '@shared/board/board-outputs'
import { isSharePath } from '@shared/share-path'
import type { ChangesService } from '../ports/changes-service'

interface FoundPath {
  readonly path: string
  readonly kind: 'file' | 'dir'
}

export interface BoardFilePlaces {
  readonly projectFolder: string
  sessionFolder(sessionId: string): string | undefined
  findPath(path: string, folder: string): FoundPath | null
  isInside(path: string, folder: string): boolean
}

export interface BoardOutputPlaces extends BoardFilePlaces {
  readonly git: Pick<ChangesService, 'listBranches' | 'commitsNamed'>
}

type Found = Omit<BoardOutputFound, 'n'> | undefined

type Accepts = (found: FoundPath, folder: string) => boolean

function foundPath(places: BoardFilePlaces, by: string | undefined, path: string | undefined, accepts: Accepts): Found {
  if (!path) return undefined
  const session = by === undefined ? undefined : places.sessionFolder(by)
  for (const folder of session ? [places.projectFolder, session] : [places.projectFolder]) {
    const found = places.findPath(path, folder)
    if (found && accepts(found, folder)) return { path: found.path }
  }
  return undefined
}

const foundFile = (places: BoardFilePlaces, by: string | undefined, path: string | undefined): Found =>
  foundPath(places, by, path, (found, folder) => found.kind === 'file' && places.isInside(found.path, folder))

export const opensOnBoard = (places: BoardFilePlaces, by: string, path: string): boolean => !!foundFile(places, by, path)

const foundAnywhere = (places: BoardFilePlaces, by: string | undefined, path: string | undefined): Found => foundPath(places, by, path, () => true)

const inItsFolder = (found: Found): Found => found && { ...found, inFolder: true }

const MISSING = { missing: true } as const

const missingAt = ({ projectFolder }: BoardFilePlaces, path: string | undefined): Found =>
  !path || isSharePath(path) || isSharePath(projectFolder) ? undefined : MISSING

export async function findBoardNames(words: string[], places: BoardOutputPlaces): Promise<BoardNamed[]> {
  const commits = await places.git.commitsNamed(places.projectFolder, words)
  return words.flatMap((word) => {
    const commit = commits.get(word)
    const found = commit ? { commit } : foundFile(places, undefined, word)
    return found ? [{ word, ...found }] : []
  })
}

export async function findBoardOutputs(item: BoardItem, places: BoardOutputPlaces): Promise<BoardOutputFound[]> {
  const { git, projectFolder } = places
  const outputs = boardItemOutputs(item)
  const hashes = outputs.flatMap((output) => (output.kind === 'commit' ? [output.sha] : []))
  const [commits, branches] = await Promise.all([
    hashes.length ? git.commitsNamed(projectFolder, hashes) : new Map<string, GitCommit>(),
    outputs.some((output) => output.kind === 'branch' || output.kind === 'commit') ? git.listBranches(projectFolder) : []
  ])

  const missingInGit = branches.length > 0 ? MISSING : undefined
  const found = (output: BoardOutput): Found => {
    switch (output.kind) {
      case 'file':
        return foundFile(places, output.by, output.path) ?? inItsFolder(foundAnywhere(places, output.by, output.path)) ?? missingAt(places, output.path)
      case 'build':
        return foundAnywhere(places, output.by, output.path) ?? missingAt(places, output.path)
      case 'tests':
        return foundFile(places, output.by, output.source)
      case 'commit':
        return commits.has(output.sha) ? { commit: commits.get(output.sha) } : missingInGit
      case 'branch':
        return branches.some((branch) => branch.name === output.name) ? {} : missingInGit
      default:
        return undefined
    }
  }

  return outputs.flatMap((output) => {
    const what = found(output)
    return what ? [{ n: output.n, ...what }] : []
  })
}
