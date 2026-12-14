import { Plugin } from "@opencode/plugin"
import { foldStats, formatStatsText } from "./stats.ts"

/**
 * Server half of the dsh-style session statistics widget.
 *
 * The ambient widget is TUI-only (./tui export). This part registers the
 * `/usage` command so the same figures — computed by the same fold — can be
 * posted into the transcript on every client (CLI, desktop, web, phone app),
 * where the TUI widget cannot reach. The figures are posted as a user
 * message (prompt, steer delivery): synthetic messages are model-facing
 * injections that the TUI renders but the phone remote does not display —
 * on the phone only the agent's prose reaction showed. A user message
 * renders on every client; the trade-off is one short model step after it
 * (the agent may acknowledge the figures), while the block itself stays
 * verbatim plugin output, never model-generated numbers.
 *
 * Whole-log source: dsh folds the complete durable log, so counts must not
 * come from `ctx.session.context()` — that is the compacted context the model
 * sees, which drops pre-compaction steps after the first compaction. The v2
 * plugin API exposes no whole-log message list, so the command reads the
 * server's own store (`session_message` + `session_part`, read-only) beside
 * the session aggregate from `ctx.session.get()`. If the store is
 * unavailable it falls back to the context fold (window-scoped numbers) and
 * the header still carries the whole-log token aggregate.
 */
async function loadWholeLogMessages(sessionID: string): Promise<any[] | undefined> {
  try {
    const { Database } = (await import("bun:sqlite")) as any
    const { homedir } = await import("node:os")
    const { join } = await import("node:path")
    const dataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share")
    const db = new Database(join(dataHome, "opencode", "opencode.db"), { readonly: true })
    try {
      const rows = db
        .query("SELECT id, type, data FROM session_message WHERE session_id = ? ORDER BY seq")
        .all(sessionID) as Array<{ id: string; type: string; data: string }>
      const parts = new Map<string, any[]>()
      for (const part of db
        .query("SELECT message_id, data FROM session_part WHERE session_id = ? ORDER BY ordinal")
        .all(sessionID) as Array<{ message_id: string; data: string }>) {
        const list = parts.get(part.message_id) ?? []
        list.push(JSON.parse(part.data))
        parts.set(part.message_id, list)
      }
      return rows.map((row) => {
        const message = JSON.parse(row.data)
        message.id = row.id
        message.type = row.type
        if (row.type === "assistant") message.content = parts.get(row.id) ?? message.content ?? []
        return message
      })
    } finally {
      db.close()
    }
  } catch {
    return undefined
  }
}

export default Plugin.define({
  id: "dv.stats",
  async setup(ctx) {
    await ctx.command.transform((editor) => {
      editor.add({
        name: "usage",
        description:
          "Session usage, dsh-style: turns, steps, tok/s, TTFT, LLM/tool time, tokens, cache hit, context",
        execute: async ({ sessionID }) => {
          try {
            const [session, wholeLog, models] = await Promise.all([
              ctx.session.get({ sessionID }).catch(() => undefined),
              loadWholeLogMessages(sessionID),
              ctx.model.list().catch(() => []),
            ])
            const messages = wholeLog ?? (await ctx.session.context({ sessionID }))
            const stats = foldStats({
              sessionID,
              messages,
              sessionTokens: session?.tokens,
              sessionCost: session?.cost,
              modelRef: session?.model,
              models,
            })
            await ctx.session.prompt({
              sessionID,
              text: formatStatsText(stats),
              delivery: "steer",
            })
          } catch (error) {
            await ctx.session
              .prompt({
                sessionID,
                text: "dv-stats: failed to compute usage.",
                delivery: "steer",
              })
              .catch(() => {})
          }
        },
      })
    })
  },
})
