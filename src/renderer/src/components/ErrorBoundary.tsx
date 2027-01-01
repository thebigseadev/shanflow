// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { trace } from './lib/trace'
import { getT } from '../i18n'

const log = trace('app')

interface Props {
  children: ReactNode
  of?: string | null | undefined
  frame?: ((message: ReactNode) => ReactNode) | undefined
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  public override state: { error: Error | null } = { error: null }

  public static getDerivedStateFromError(error: Error) {
    return { error }
  }

  public override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('thread render fault:', error, info.componentStack)
    log.error('render-fault', error?.message ?? String(error))
  }

  public override componentDidUpdate(before: Props) {
    if (this.state.error && before.of !== this.props.of) this.setState({ error: null })
  }

  public override render() {
    const { children, frame } = this.props
    if (!this.state.error) return children
    const message = (
      <div className="render-fault">
        <p>{getT()('chrome.error.view')}</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          {getT()('chrome.error.tryAgain')}
        </button>
      </div>
    )
    return frame ? frame(message) : message
  }
}
