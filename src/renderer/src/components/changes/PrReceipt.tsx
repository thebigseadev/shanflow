// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CreatedRequest } from '@shared/protocol'
import { useT } from '../../i18n'
import { RequestRow } from '../requests/RequestRow'
import { requestLabel } from '../requests/requestLabel'

export function PrReceipt({ request }: { request: CreatedRequest | null }) {
  const t = useT()
  if (!request) return null
  return (
    <div className="pr-receipt">
      <span className="vh" role="status">
        {requestLabel(request, t)}
      </span>
      <RequestRow request={request} />
    </div>
  )
}
