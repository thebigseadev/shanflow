// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { codexSignInLine } from '@shared/codex'
import { getT } from '../i18n'

export const taskSaid = (text: string): string => codexSignInLine(text, getT()) ?? text
