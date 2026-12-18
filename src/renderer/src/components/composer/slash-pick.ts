// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.

export interface PickedCommand {
  run?: unknown
  argumentHint?: string | undefined
  /** Picking the row fills in `/name ` for an argument instead of running it bare. */
  pickCompletes?: boolean | undefined
}

/** Whether picking an app command from the slash menu runs it now, or only fills it in. */
export function pickRuns(app: PickedCommand | undefined, complete?: boolean): boolean {
  if (!app?.run) return false
  return !((complete || app.pickCompletes) && app.argumentHint)
}

/** Fork targets with the other engines first, so the preselected row leaves the current engine. */
export function forkChoices<E extends string>(current: E, others: readonly E[]): E[] {
  return [...others.filter((e) => e !== current), current]
}
