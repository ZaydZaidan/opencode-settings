# dv-stats — dsh-style session usage for OpenCode

Session statistics with the metrics and calculation algorithms of DeepSeek
Harness (`dsh`), for OpenCode. One pure fold (`stats.ts`) feeds two surfaces:

- **TUI widget** (`tui.tsx`, `./tui` export): footer chips in the prompt
  (`N turns N steps · X tok/s · Y tok · Z% cache · W% ctx`), a `/stats`
  command-palette dialog with the full breakdown, and home-screen totals.
- **Server command** (`index.ts`): `/usage` computes the same figures on the
  server and posts them into the transcript as a user message (prompt,
  steer delivery), so they appear on every client — including the OpenCode
  phone app, which cannot run the TUI widget. Type `/usage` in the composer;
  the block is delivered at the next step boundary. (Synthetic messages were
  tried first: the TUI renders them, the phone remote does not display them,
  and they wake the model into commenting on the figures instead of showing
  them. The user-message channel renders everywhere; the agent may add a
  short acknowledgment after the block, but the block's numbers are always
  verbatim plugin output.)

## Metrics (dsh semantics)

Source of truth: `deepseek-ai/deepseek-harness` @ `bb6cdc3` —
`@deepseek-ai/dsh-session-stats` (projection.ts), `@deepseek-ai/dsh-token-meter`
(usage-projection.ts), `StatsPills.tsx` + `token-format.ts` (ui-chat),
`ContextMeter.tsx` + `context-occupancy.ts` (ui-conversation).

| Metric | Algorithm |
| --- | --- |
| turns | distinct turns carrying ≥1 closed step |
| steps | closed steps (completed, failed, cancelled alike) |
| LLM time | Σ step-start → assistant-message, over assembled steps |
| Tool time | Σ tool-call dispatch → tool-result, matched pairs |
| TTFT | Σ step-start → first token over steps carrying one; display = Σ / count |
| Decode (tok/s) | Σ output tokens / Σ decode time over steps that report output tokens — an aggregate ratio, never a per-step average |
| Billed input | uncached input + cache read + cache write |
| Output | provider output tokens (dsh folds reasoning in as a subset; OpenCode reports visible output and reasoning disjointly, so output + reasoning) |
| Total tokens | billed input + output |
| Cache hit | cache read / billed input, via dsh `formatCacheHitPercent` (a partial hit never rounds up to 100%) |
| Context % | min(100, round(pressure / window × 100)); pressure = newest provider prompt sample |

Formatters are ports of dsh's: `formatTokens` (exact <1K, K/M scaled, no B
scale), `formatExactTokens` (grouped, unrounded), `formatTokensPerSecond`
(whole ≥10, one decimal below), `formatDuration` (`45.2s`, `2m 42s`),
`formatCacheHitPercent`.

## OpenCode mapping deviations (explicit)

- OpenCode persists no `step/end` or turn ids: a closed assistant message
  (completed / finish / error) is the step, turns are reconstructed from
  user-message order, and a step cancelled before its message assembled
  leaves no row (dsh counts it). Provider-error steps persist and count.
- Retries are separate assistant messages, so a retried step's TTFT starts at
  the retried message (dsh keeps the first attempt's token across a retry).
- Whole-log counts need the full message store. The TUI reads it from its
  data layer; the server command reads `session_message`/`session_part`
  read-only from the server's own SQLite store (the v2 plugin API has no
  whole-log message list; `ctx.session.context()` is the compacted context
  and would undercount after the first compaction). If the store is
  unreadable it falls back to the context fold.
- Context occupancy uses dsh's pressure fallback: OpenCode exposes no
  surface projection, so there is no `projectedTokens` movement between
  usage reports (the meter steps forward on the next report instead of
  tracking appends/compaction live).
- Token totals prefer OpenCode's server-maintained session aggregate (the
  analog of dsh's `tokenUsage` projection), falling back to folding messages.
- Cost is an OpenCode-side extra (dsh base shows no money figure).

## Tests

`stats.test.ts` pins the formatters to dsh's own spec vectors
(`chat-stats.client.spec.tsx`, `turn-metrics.client.spec.ts`) and the fold to
hand-computed fixtures (error steps, running steps, dispatch-time tool
clock, paginated model list).

```sh
bun test stats.test.ts   # in this directory; any recent Bun works
```

Cross-checked against the local store by SQL: steps, LLM ms, TTFT sum/count,
decode ms/tokens and tool ms agree exactly with independent `json_extract`
aggregates over `session_message`/`session_part`.
