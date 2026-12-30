// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
const ANSWER_WITHIN_MS = 2_000

let askAt = 0
let last
let note
let prepared

async function askApp($, ask) {
  try {
    const reply = await $.mcp.call('message-bus', 'compact_note', { ask }, { asApp: true })
    return JSON.parse(reply.content[0].text)
  } catch {
    return {}
  }
}

const inputOf = (usage) =>
  usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)

function keptFrom(messages, count) {
  let start = messages.length - count
  while (messages[start]?.toolResults?.length) start++
  return messages.slice(start)
}

const idsOf = (parts) => parts?.map((part) => part.tool_use_id)
const rowsOf = (messages) => messages.map((m) => JSON.stringify([m.role, m.text, idsOf(m.toolUses), idsOf(m.toolResults)])).sort()

function endsWith(messages, rows) {
  const tail = messages.slice(messages.length - rows.length)
  return rowsOf(tail).join() === rowsOf(rows).join()
}

function place(result, { line, text, kept }) {
  const head = result.messages?.[0]
  if (!head) return result
  const { handle: _engineCopy, ...summary } = head
  const [opening, ...rest] = summary.text.split('\n\n')
  const words = summary.text.includes(line) ? summary.text.replace(line, () => text) : [opening, text, ...rest].join('\n\n')
  return { ...result, messages: [{ ...summary, text: words }, ...kept] }
}

async function writeNote($, seen, tokens) {
  const mine = { seen, stop: new AbortController() }
  note = mine
  try {
    const usage = await $.session.usage({ breakdown: 'summary' })
    const plan = await askApp($, { step: 'due', tokens, compactsAt: usage.context.breakdown?.autoCompactThreshold })
    if (note !== mine) return
    askAt = plan.askAt ?? 0
    if (!plan.prompt) return
    const written = await $.model.fork({ prompt: plan.prompt }, { signal: mine.stop.signal })
    if (written.isAnswered) mine.text = written.text
    await askApp($, { step: 'done', ok: written.isAnswered, reason: written.reason, tokens: written.usage?.output_tokens })
  } catch (error) {
    await askApp($, { step: 'done', ok: false, reason: String(error) })
  } finally {
    if (note === mine && !mine.text) note = undefined
  }
}

async function* step($, e, next) {
  if (e.agentId !== undefined) return yield* next(e)
  const at = (await $.session.messages({ last: 1 }))[0]?.uuid
  const response = yield* next(e)
  if (!response.usage) return response
  const tokens = inputOf(response.usage)
  if (!note && last?.model === e.model && tokens >= askAt) void writeNote($, last.at, tokens)
  last = { model: e.model, at, tokens }
  return response
}

function drop(unfinished) {
  if (unfinished.text) return
  unfinished.stop.abort()
  if (note === unfinished) note = undefined
}

async function endTurn($, e, next) {
  if (e.agentId === undefined && note && !note.text) {
    const unfinished = note
    if (e.reason === 'answer') void askApp($, { step: 'pause' }).then(() => drop(unfinished))
    else drop(unfinished)
  }
  return next(e)
}

const isTheEnginesOwn = (e) => e.agentId !== undefined || e.trigger === 'precompute'

async function compact($, e, next) {
  if (isTheEnginesOwn(e)) return next(e)
  const ready = note
  note = undefined
  prepared = undefined
  askAt = 0
  if (!ready?.text || e.instructions) {
    ready?.stop.abort()
    return next(e)
  }
  const since = await $.session.messages({ after: ready.seen })
  if (!Array.isArray(since) || !endsWith(e.messages, since)) return next(e)
  const use = { step: 'use', tokens: last.tokens, note: ready.text, keep: since.length }
  const answer = await Promise.race([askApp($, use), $.clock.sleep(ANSWER_WITHIN_MS)])
  if (!answer?.handover) return next(e)
  prepared = { line: answer.line, text: ready.text, kept: keptFrom(e.messages, since.length) }
  const result = await next({ ...e, instructions: answer.handover })
  return place(result, prepared)
}

async function rescue($, e, next) {
  const compacted = next.called
  const again = await next(e)
  if (!compacted || isTheEnginesOwn(e)) return again
  if (!prepared) {
    const saved = await askApp($, { step: 'again' })
    if (saved.note) prepared = { line: saved.line, text: saved.note, kept: keptFrom(e.messages, saved.keep) }
  }
  return prepared ? place(again, prepared) : again
}

export function register(on) {
  on('turn.step', step)
  on('turn.complete', endTurn)
  on('session.compact', compact).catch(rescue)
}
