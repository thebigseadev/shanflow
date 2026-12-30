// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const ON: boolean = false

export const folderQuestionOn = (env: Record<string, string | undefined>): boolean => (env.E2E_FOLDER_QUESTION ? env.E2E_FOLDER_QUESTION === '1' : ON)
