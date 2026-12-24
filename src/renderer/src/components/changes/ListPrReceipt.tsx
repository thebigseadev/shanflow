// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useStore } from '../../store'
import { prReceiptOf } from '../../store/slices/review-vcs'
import { PrReceipt } from './PrReceipt'

export const ListPrReceipt = () => <PrReceipt request={useStore(prReceiptOf)} />
