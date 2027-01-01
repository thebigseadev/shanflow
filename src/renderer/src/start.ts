// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { windowFailed } from './failed/window'
import './index.css'

import('./main').catch(windowFailed)
