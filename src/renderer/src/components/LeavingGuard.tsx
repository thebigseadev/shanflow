// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  of: string
  children: ReactNode
}

interface State {
  error: Error | null
  gaveUp: boolean
}

export class LeavingGuard extends Component<Props, State> {
  public override state: State = { error: null, gaveUp: false }
  private redrawn = false

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  public override componentDidUpdate(before: Props): void {
    if (before.of !== this.props.of) this.redrawn = false
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    if (this.redrawn) return this.setState({ gaveUp: true })
    console.error('render fault on leaving:', error, info.componentStack)
    this.redrawn = true
    this.setState({ error: null })
  }

  public override render(): ReactNode {
    const { error, gaveUp } = this.state
    if (gaveUp) throw error
    return error ? null : this.props.children
  }
}
