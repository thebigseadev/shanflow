// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { panelWindowFailed } from './failed/panel-window'
import './index.css'

import('./fileviewer').catch((error) => panelWindowFailed(error, 'card'))
