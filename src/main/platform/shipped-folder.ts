// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { join } from 'node:path'

export const shippedFolder = (name: string): string => join(app.isPackaged ? process.resourcesPath : app.getAppPath(), name)
