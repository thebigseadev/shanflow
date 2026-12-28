// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { AgentPage, AgentPageSet } from '../../ports'
import { pageSource } from '../cdp/page-reader'
import { browserError } from '../errors'
import { fileToUpload } from '../upload-files'
import { browserTool, never } from './context'
import { DESCRIPTION, PARAM, TITLE } from './descriptions'
import { TAB_ID } from './page-tools'

const pageOf = (set: AgentPageSet, tabId: string | undefined): AgentPage | null | undefined =>
  tabId === undefined ? set.current : [set.current, ...set.others].find((p) => p?.id === tabId)

export const fileUpload = browserTool({
  name: 'file_upload',
  description: DESCRIPTION.file_upload,
  shape: {
    paths: z.array(z.string()).min(1).describe(PARAM.paths),
    ref: z.string().describe(PARAM.fileRef),
    tabId: TAB_ID
  },
  annotations: { title: TITLE.file_upload, openWorldHint: false },
  planSafe: never,
  run: async (ctx, input, agent) => {
    const paths = (await Promise.all(input.paths.map(fileToUpload))).map((f) => f.path)
    const page = pageOf(agent.pages(ctx.sessionId, ctx.bypass), input.tabId)
    if (page && !(await ctx.askUpload({ host: pageSource(page.url), paths }, ctx.signal))) {
      throw browserError.uploadDeclined()
    }
    return { text: await agent.upload(ctx, input.tabId, input.ref, paths) }
  }
})
