// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AppToolDef } from '../../ports'

export const LIST_SHAPE = {}

const WHEN = z
  .union([
    z.object({
      cron: z
        .string()
        .describe('A 5-field cron in local time (minute hour day-of-month month weekday), e.g. "0 9 * * 1-5" for weekdays at 9:00')
    }),
    z.object({ every_minutes: z.number().describe('Every this many minutes, 5 or more') }),
    z.object({ once_at: z.string().describe('Once, at this local date and time, e.g. "2026-11-12T15:30"') })
  ])
  .describe('When it runs: one of cron, every_minutes or once_at')

export const SAVE_SHAPE = {
  id: z.string().optional().describe('The id of the schedule to change. Leave it out to create a new one.'),
  name: z
    .string()
    .describe("A short name for the task (3-6 words) in the user's language, shown in the schedule list and on each run. A repeat shows its prompt instead."),
  prompt: z
    .string()
    .describe(
      "The full prompt each run gets. For a task, write it for someone who hasn't seen this conversation: what to do, where, and what done looks like."
    ),
  when: WHEN,
  target: z
    .enum(['new_session', 'this_session'])
    .describe('new_session: a task, with a new session for each run. this_session: a repeat, sent into this session.'),
  worktree: z
    .boolean()
    .optional()
    .describe(
      "Tasks only: true runs each one in a new git worktree of its own, apart from the user's working copy. Left out, a new task runs in the project folder and a change keeps its own."
    ),
  permission_mode: z
    .enum(['default', 'acceptEdits', 'plan'])
    .optional()
    .describe(
      "Tasks only: the runs' permission mode. Left out, a new task takes the project's current mode and a change keeps its own. In a run nobody is watching, an ask nobody answers is denied after a while and the run carries on."
    )
}

export const DELETE_SHAPE = { id: z.string().describe("The schedule's id, from list_schedules") }

export const SCHEDULE_TOOLS: readonly AppToolDef[] = [
  {
    name: 'list_schedules',
    description:
      "List the schedules you can change or delete: this project's scheduled tasks, and the prompts repeating in this session. Each has its id, kind (task: each run is a new session; repeat: the prompt is sent into this session), name, prompt, frequency, next run (local time), whether it's on, and how its last run ended.",
    shape: LIST_SHAPE,
    annotations: { title: 'List schedules', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'save_schedule',
    waitsOnUser: true,
    description:
      "Create a schedule, or change one (pass its id from list_schedules), when the user wants something at a set time or on a repeat. A background task is not a schedule: it runs now. A scheduled task (target new_session) runs its prompt in a new session of this project each time: every run starts fresh, with none of this conversation, so the prompt must stand on its own. A repeat (target this_session) sends the prompt into this session each time, and ends after 7 days. Schedules run only while the app is open: a task's run missed while it's closed runs once at the next launch, so tell the user. Nothing runs more often than every 5 minutes. The user confirms every save on a card; the result says whether it was saved (with its id and next run), declined, or refused and why.",
    shape: SAVE_SHAPE,
    annotations: { title: 'Save schedule', openWorldHint: false }
  },
  {
    name: 'delete_schedule',
    waitsOnUser: true,
    description:
      "Delete a schedule by its id from list_schedules. A repeat in this session stops at once. A task is deleted once the user confirms on a card; its runs are kept.",
    shape: DELETE_SHAPE,
    annotations: { title: 'Delete schedule', openWorldHint: false }
  }
]
