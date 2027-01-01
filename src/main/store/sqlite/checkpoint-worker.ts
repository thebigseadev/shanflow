// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { workerData } from 'node:worker_threads'
import { checkpoint } from './checkpoint'

checkpoint(workerData as string)
