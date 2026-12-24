// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import forkedYaml from './forked-folder.yaml'
import { definePromptFile } from './loader'

const P = definePromptFile(forkedYaml, 'forked-folder')

export const forkedFolderNote = (at: { folder: string; branch: string; from: string }): string => P.render('note', at)
