// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ScheduleService } from '../../schedule/schedule-service'

export type ScheduleSessionCore = Pick<
  ScheduleService,
  | 'loginChanged'
  | 'turnEnded'
  | 'sessionIdle'
  | 'sessionRemoved'
  | 'sessionArchived'
  | 'list'
  | 'runningIn'
  | 'view'
  | 'plan'
  | 'save'
  | 'delete'
  | 'endRepeat'
  | 'runNow'
>

export class ScheduleCoreRef {
  public current: ScheduleSessionCore | undefined
}
