// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Fragment } from 'react'
import type { Token } from '../../../fileviewer/highlight'
import { DiffText } from '../../diff/diffTokens'
import { cmdWords } from './shellTokens'

export function CmdWords({ tokens }: { tokens: Token[] }) {
  return cmdWords(tokens).map((word, i) =>
    typeof word === 'string' ? (
      <Fragment key={i}>{word}</Fragment>
    ) : (
      <span key={i} className="cmd-w">
        <DiffText tokens={word} />
      </span>
    )
  )
}
