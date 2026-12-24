// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SendOutcome } from '@shared/protocol'

export function outcomeSaid(outcome: SendOutcome, name: string, paused: boolean, why?: string): string {
  switch (outcome) {
    case 'steered':
      return `Steered into "${name}"'s running turn — it reads this at its next pause.`
    case 'started':
      return `Delivered to "${name}" — it was idle, so this started a new turn.`
    case 'held':
      return `Held for "${name}" — the user stopped it; it gets this when they resume it.`
    case 'cantSteer':
      return `Queued for "${name}" — its engine can't take a message mid-turn; it goes in when the current turn ends.`
    case 'queued':
      return paused
        ? `Queued for "${name}" — its queue is paused; will deliver when resumed.${why ? ` ${why}` : ''}`
        : `Queued for "${name}" — it's busy; will deliver when its current turn finishes.`
  }
}
