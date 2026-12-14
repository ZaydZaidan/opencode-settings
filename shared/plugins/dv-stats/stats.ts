/**
 * Pure session accounting mirroring DeepSeek Harness (`dsh`) exactly.
 *
 * Source of truth (deepseek-ai/deepseek-harness @ bb6cdc3):
 *   - `@deepseek-ai/dsh-session-stats` projection (turns/steps/wall times)
 *   - `@deepseek-ai/dsh-token-meter` `tokenUsage` + `contextPressure` projections
 *   - `StatsPills` / `ContextMeter` display folds + `token-format.ts` formatters
 *     in `packages/client/ui-chat` and `packages/client/ui-conversation`
 *
 * dsh accounting (host projections over the durable session log):
 *
 *   turns        distinct turns carrying at least one closed step (`step/end`)
 *   steps        closed steps (`step/end` events: completed, failed, cancelled)
 *   llmMs        summed step/start -> assistant/message over assembled steps
 *   toolMs       summed tool/call -> tool/result over matched callId pairs
 *   ttftMs       SUMMED step/start -> first non-empty delta, over ttftSteps
 *                (display averages: ttftMs / ttftSteps, see StatsPills)
 *   decodeMs     summed first-token -> assistant/message over steps that also
 *   decodeTokens report provider output tokens (same steps)
 *   tok/s        decodeTokens / decodeMs — an aggregate ratio, never a
 *                per-step average (StatsPills `decodeSpeed`)
 *
 *   prompt       input + cache.read + cache.write   (dsh `billedInputTokens`)
 *   output       dsh collapses reasoning into `outputTokens` (a subset).
 *                OpenCode reports visible `output` and `reasoning` as
 *                disjoint buckets (verified against the local store: rows
 *                exist with output < reasoning), so the dsh-analogous output
 *                is output + reasoning.
 *   total        prompt + output
 *   cache %      cache.read / prompt, formatted by dsh `formatCacheHitPercent`
 *                (a partial hit never rounds up to 100%)
 *
 * Context occupancy follows dsh `contextOccupancy`: percent =
 * min(100, round(used / window * 100)), used = projectedTokens ??
 * pressureTokens. OpenCode exposes no surface projection, so used is the
 * provider pressure sample (newest closed step's prompt) — dsh's own
 * fallback when no projected value is served. The meter therefore steps
 * forward on the next usage report instead of moving with appends/compaction.
 *
 * OpenCode mapping deviations (data-model limits, kept explicit):
 *   - OpenCode persists no step/end or turn ids, so a closed assistant
 *     message (completed/finish/error) is the step, turn boundaries are
 *     reconstructed from user-message order, and a step cancelled before
 *     its message assembled leaves no row to count (dsh counts it via
 *     `step/end`). Provider-error steps DO persist (finish=error) and count.
 *   - Retries are separate assistant messages in OpenCode, so a retried
 *     step's TTFT starts at the retried message, not the original step
 *     start (dsh keeps the first attempt's first token across a retry).
 *   - Token totals prefer the server-maintained session aggregate (the
 *     analog of dsh's `tokenUsage` projection), falling back to folding the
 *     loaded messages.
 */

export type TokenUsage = {
  input: number
  output: number
  reasoning: number
  cache: { read: number; write: number }
}

export type Stats = {
  sessionID: string
  model: string
  running: boolean
  turns: number
  steps: number
  toolCalls: number
  messages: number
  compactions: number
  tokens: TokenUsage
  /** dsh `billedInputTokens`: uncached input + cache read + cache write. */
  billedInput: number
  /** dsh `outputTokens` analog: visible output + reasoning (disjoint in OpenCode). */
  outputTotal: number
  /** billedInput + outputTotal (dsh UsagePill total). */
  total: number
  /** Cache-read share of billed input; null until the first usage report. */
  cacheHit: number | null
  /** dsh's honest cache-hit text (never rounds a partial hit up to 100%). */
  cacheText: string | null
  /** Aggregate decode speed: decodeTokens / (decodeMs / 1000). */
  tps: number
  /** Summed first-token latency over ttftSteps (dsh projection semantics). */
  ttftMs: number
  /** Steps carrying a recorded first token. */
  ttftSteps: number
  /** Display average: ttftMs / ttftSteps (StatsPills dialog row). */
  ttftAvgMs: number
  llmMs: number
  toolMs: number
  decodeMs: number
  decodeTokens: number
  lastStepMs: number
  lastDecodeMs: number
  /** Newest provider-reported prompt size (dsh `pressureTokens`). */
  pressureTokens: number
  contextLimit: number
  contextPct: number
  contextKnown: boolean
  cost: number
}

export type FoldInput = {
  sessionID: string
  messages: readonly any[]
  /** Server-maintained cumulative usage (session aggregate), when available. */
  sessionTokens?: any
  sessionCost?: number
  /** Fallback model ref when no assistant message carries one (session model). */
  modelRef?: any
  /** Model catalog: plain array (TUI) or paginated output `{data}` (server client). */
  models: readonly any[] | { data: readonly any[] }
  running?: boolean
}

const zero = (): TokenUsage => ({
  input: 0,
  output: 0,
  reasoning: 0,
  cache: { read: 0, write: 0 },
})

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0
}

function readUsage(value: any): TokenUsage {
  const cache = value?.cache ?? {}
  return {
    input: num(value?.input),
    output: num(value?.output),
    reasoning: num(value?.reasoning),
    cache: { read: num(cache.read), write: num(cache.write) },
  }
}

function addUsage(target: TokenUsage, value: TokenUsage): void {
  target.input += value.input
  target.output += value.output
  target.reasoning += value.reasoning
  target.cache.read += value.cache.read
  target.cache.write += value.cache.write
}

function sumPrompt(tokens: TokenUsage): number {
  return tokens.input + tokens.cache.read + tokens.cache.write
}

function sumOutput(tokens: TokenUsage): number {
  return tokens.output + tokens.reasoning
}

function usageEmpty(tokens: TokenUsage): boolean {
  return sumPrompt(tokens) + sumOutput(tokens) === 0
}

/**
 * dsh counts a step when its `step/end` lands. OpenCode has no separate step
 * row in the message store, so a closed assistant message is the step; a
 * running message (no completion, finish or error yet) is still open.
 */
function isClosedStep(message: any): boolean {
  const time = message?.time ?? {}
  return time.completed != null || message?.finish != null || message?.error != null
}

function modelHit(models: readonly any[], ref: any): any {
  if (!ref || !Array.isArray(models)) return undefined
  return models.find(
    (model) => model.providerID === ref.providerID && (model.id === ref.id || model.modelID === ref.id),
  )
}

/**
 * The TUI's model list is a plain array; the server client's is a paginated
 * envelope. Accept every envelope layer seen in the wild — a present-but-
 * object `data` must unwrap (or degrade to []) instead of reaching .find.
 */
function normalizeModels(input: any): readonly any[] {
  if (Array.isArray(input)) return input
  if (Array.isArray(input?.data)) return input.data
  if (Array.isArray(input?.data?.items)) return input.data.items
  if (Array.isArray(input?.data?.models)) return input.data.models
  if (Array.isArray(input?.items)) return input.items
  if (Array.isArray(input?.models)) return input.models
  return []
}

function modelName(models: readonly any[], ref: any): string {
  if (!ref) return "unknown"
  return modelHit(models, ref)?.name ?? ref.id ?? "unknown"
}

function modelLimit(models: readonly any[], ref: any): number {
  return num(modelHit(models, ref)?.limit?.context)
}

/**
 * The model list can briefly be empty while a client re-renders. Keep the last
 * limit seen for a route so the context chip never flashes 0%.
 */
const limitCache = new Map<string, number>()

function resolveLimit(models: readonly any[], ref: any): number {
  const key = ref ? `${ref.providerID}/${ref.id}` : "unknown"
  const limit = modelLimit(models, ref)
  if (limit > 0) {
    limitCache.set(key, limit)
    return limit
  }
  return limitCache.get(key) ?? 0
}

/**
 * Newest provider-reported prompt size, scanning backwards past the running
 * step (which has no `tokens` until its usage report arrives). This is dsh's
 * `contextPressure.pressureTokens`; OpenCode exposes no projected surface, so
 * the pressure reading is the honest fallback the dsh meter itself uses.
 */
function latestPrompt(messages: readonly any[]): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.type !== "assistant" || !message.tokens) continue
    // Only a closed step carries a final provider usage report; a running
    // step's partial tokens must never move the meter.
    if (!isClosedStep(message)) continue
    const prompt = sumPrompt(readUsage(message.tokens))
    if (prompt > 0) return prompt
  }
  return 0
}

/** dsh `formatDuration`: 45.2s below a minute, 2m 42s from there. */
export function fmtDuration(ms: number): string {
  const seconds = Math.max(0, ms) / 1000
  if (seconds < 60) return `${Math.round(seconds * 10) / 10}s`
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}m ${whole % 60}s`
}

/**
 * dsh `formatTokens` (token-format.ts): exact below 1K, one decimal K/M from
 * 100 up the scaled value rounds whole. There is no B scale in dsh; values
 * past a billion render in M (e.g. 2500M). Locale suffixes are K/M here.
 */
export function fmtTokens(value: number): string {
  const scaled = (candidate: number) =>
    candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10)
  if (value < 1_000) return String(value)
  if (value < 1_000_000) return `${scaled(value / 1_000)}K`
  return `${scaled(value / 1_000_000)}M`
}

/**
 * dsh `formatExactTokens`: unrounded digits grouped in threes. The finite /
 * positive guard only covers inputs dsh's callers never pass (non-counts);
 * for the safe-integer counts dsh passes this is byte-identical.
 */
export function fmtExact(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
  const digits = String(safe)
  let grouped = ""
  for (let end = digits.length; end > 0; end -= 3) {
    grouped = digits.slice(Math.max(0, end - 3), end) + (grouped ? `,${grouped}` : "")
  }
  return grouped || "0"
}

/** dsh `formatTokensPerSecond`: whole from ten up, one decimal below. */
export function fmtTps(value: number): string {
  const clamped = Math.max(0, Number.isFinite(value) ? value : 0)
  return clamped >= 10 ? String(Math.round(clamped)) : String(Math.round(clamped * 10) / 10)
}

export function fmtPct(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "0%"
  return `${+value.toFixed(digits)}%`
}

/** OpenCode-side extra (dsh base shows no money figure): session cost. */
export function fmtCost(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0"
  if (value < 0.01) return `$${value.toFixed(4)}`
  if (value < 1) return `$${value.toFixed(3)}`
  return `$${value.toFixed(2)}`
}

export function contextBar(pct: number, width = 24): string {
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)))
  return "█".repeat(filled) + "░".repeat(width - filled)
}

/** Round a cache-read ratio to exact percentage units, ties up. */
function roundedPercentUnits(cacheRead: number, denominator: number, decimalPlaces: number): number {
  const scale = (decimalPlaces === 0 ? 1 : 10) * 100
  const doubledScale = scale * 2
  const quotient = Math.floor(denominator / doubledScale)
  const remainder = denominator % doubledScale
  let lower = 0
  let upper = scale
  while (lower < upper) {
    const candidate = Math.floor((lower + upper + 1) / 2)
    const factor = candidate * 2 - 1
    if (cacheRead >= factor * quotient + Math.ceil((factor * remainder) / doubledScale)) lower = candidate
    else upper = candidate - 1
  }
  return lower
}

function displayPercentUnits(units: number, decimalPlaces: number): string {
  if (decimalPlaces === 0) return String(units)
  const whole = Math.floor(units / 10)
  const tenths = units % 10
  return tenths === 0 ? String(whole) : `${whole}.${tenths}`
}

/**
 * Port of dsh `formatCacheHitPercent`: integer text when that stays below
 * 100, otherwise just enough decimals to avoid claiming a full cache hit.
 * Returns null when no prompt input is billed.
 */
export function fmtCacheHit(cacheRead: number, prompt: number, decimalPlaces = 0): string | null {
  if (prompt <= 0) return null
  const read = Math.max(0, Math.min(cacheRead, prompt))
  const missed = prompt - read
  if (missed === 0) return "100"
  const units = roundedPercentUnits(read, prompt, decimalPlaces)
  if (units < (decimalPlaces === 0 ? 100 : 1_000)) return displayPercentUnits(units, decimalPlaces)
  let places = 1
  let gap = missed * 200
  const tens = Math.floor(prompt / 10)
  while (gap <= tens) {
    gap *= 10
    places += 1
  }
  const ones = prompt % 10
  let loss = 5
  for (let candidate = 1; candidate < 5; candidate += 1) {
    const factor = candidate * 2 + 1
    const threshold = factor * tens + Math.floor((factor * ones) / 10)
    if (gap <= threshold) {
      loss = candidate
      break
    }
  }
  return `99.${"9".repeat(places - 1)}${10 - loss}`
}

/**
 * The one fold behind every surface (TUI widget, `/usage` server command):
 * dsh's whole-log projections replayed over OpenCode's message store.
 */
export function foldStats(input: FoldInput): Stats {
  const { sessionID } = input
  const messages: readonly any[] = input.messages ?? []
  const assistants = messages.filter((message) => message?.type === "assistant")

  // Turns and closed steps, folded the same way dsh folds `step/end` events.
  // Consecutive user messages stay in one turn; a turn only counts once one
  // of its steps has closed.
  let turns = 0
  let turnOpen = false
  let turnClosed = false
  let steps = 0
  let toolCalls = 0
  let compactions = 0
  let llmMs = 0
  let toolMs = 0
  let ttftTotal = 0
  let ttftSteps = 0
  let decodeMs = 0
  let decodeTokens = 0
  let lastStepMs = 0
  let lastDecodeMs = 0

  for (const message of messages) {
    if (message?.type === "user") {
      if (turnOpen && turnClosed) turns += 1
      turnOpen = true
      turnClosed = false
      continue
    }
    if (message?.type === "compaction") compactions += 1
    if (message?.type !== "assistant") continue

    const closed = isClosedStep(message)
    if (!closed) continue
    steps += 1
    if (!turnOpen) turnOpen = true
    turnClosed = true

    const time = message.time ?? {}
    const started = num(time.created)
    const firstToken = num(time.firstToken)
    const completed = num(time.completed)
    const usage = message.tokens ? readUsage(message.tokens) : undefined

    if (started > 0 && completed > 0) {
      const duration = Math.max(0, completed - started)
      llmMs += duration
      lastStepMs = duration
    }
    if (started > 0 && firstToken > 0) {
      ttftTotal += Math.max(0, firstToken - started)
      ttftSteps += 1
    }
    // dsh only books decode time on steps that actually report provider
    // output usage; otherwise the time would be counted against zero tokens.
    if (firstToken > 0 && completed > 0 && usage) {
      const duration = Math.max(0, completed - firstToken)
      decodeMs += duration
      decodeTokens += sumOutput(usage)
      lastDecodeMs = duration
    }

    for (const part of message.content ?? []) {
      if (part?.type !== "tool") continue
      toolCalls += 1
      const toolTime = part.time ?? {}
      // dsh starts the tool clock when the call is dispatched, not while the
      // model is still streaming its arguments. OpenCode records that moment
      // as `ran`; `created` is the fallback for logs written before it existed.
      const callStarted = num(toolTime.ran) || num(toolTime.created)
      const callEnded = num(toolTime.completed)
      if (callStarted > 0 && callEnded >= callStarted) toolMs += callEnded - callStarted
    }
  }
  if (turnOpen && turnClosed) turns += 1

  // Whole-log usage follows dsh's `tokenUsage` projection. The session
  // aggregate is OpenCode's own fold of the same samples; fall back to the
  // message sum only if it is not available yet.
  let tokens = input.sessionTokens ? readUsage(input.sessionTokens) : zero()
  if (usageEmpty(tokens)) {
    const folded = zero()
    for (const message of assistants) {
      if (message?.tokens) addUsage(folded, readUsage(message.tokens))
    }
    tokens = folded
  }

  const billedInput = sumPrompt(tokens)
  const outputTotal = sumOutput(tokens)
  const total = billedInput + outputTotal
  const cacheText = fmtCacheHit(tokens.cache.read, billedInput)
  const cacheHit = billedInput > 0 ? (tokens.cache.read / billedInput) * 100 : null
  const tps = decodeMs > 0 ? decodeTokens / (decodeMs / 1000) : 0

  const pressureTokens = latestPrompt(messages)
  const ref = assistants.at(-1)?.model ?? input.modelRef
  // The server client's model list is a paginated output ({location, data}),
  // the TUI's is a plain array; accept both so one fold serves both surfaces.
  const models: readonly any[] = normalizeModels(input.models)
  const contextLimit = resolveLimit(models, ref)
  const contextKnown = pressureTokens > 0 && contextLimit > 0
  const contextPct = contextKnown ? Math.min(100, Math.round((pressureTokens / contextLimit) * 100)) : 0

  return {
    sessionID,
    model: modelName(models, ref),
    running: input.running ?? false,
    turns,
    steps,
    toolCalls,
    messages: messages.length,
    compactions,
    tokens,
    billedInput,
    outputTotal,
    total,
    cacheHit,
    cacheText,
    tps,
    ttftMs: ttftTotal,
    ttftSteps,
    ttftAvgMs: ttftSteps > 0 ? ttftTotal / ttftSteps : 0,
    llmMs,
    toolMs,
    decodeMs,
    decodeTokens,
    lastStepMs,
    lastDecodeMs,
    pressureTokens,
    contextLimit,
    contextPct,
    contextKnown,
    cost: input.sessionCost ?? 0,
  }
}

/**
 * TUI adapter: `context` is the TUI plugin context. Kept loose so the widget
 * also works on patch releases where the generated client types gain fields.
 */
export function computeStats(context: any, sessionID: string, now: number): Stats {
  void now
  const session = context.data.session.get(sessionID)
  const messages: any[] = context.data.session.message.list(sessionID) ?? []
  const location = session?.location ?? context.location ?? context.data.location.default()
  const models: any[] = context.data.location.model.list(location) ?? []
  return foldStats({
    sessionID,
    messages,
    sessionTokens: session?.tokens,
    sessionCost: session?.cost,
    modelRef: session?.model,
    models,
    running: context.data.session.status(sessionID) === "running",
  })
}

/**
 * Plain-text rendering for clients without the TUI widget (the `/usage`
 * server command, so the figures also appear in the phone app's transcript).
 * The two header lines mirror dsh's StatsPills readings; the rows mirror the
 * pill dialogs (same fields, same gating), plus the ContextMeter reading and
 * the OpenCode-only cost as trailing extras.
 */
export function formatStatsText(stats: Stats): string {
  const lines: string[] = [stats.model]

  if (stats.steps === 0 && stats.total === 0) {
    lines.push("No closed steps yet — usage appears after the first reply.")
    return lines.join("\n")
  }

  // Activity pill: counts, then speed when decode timing exists.
  const activity: string[] = [`${stats.turns} turns`, `${stats.steps} steps`]
  if (stats.decodeMs > 0) activity.push(`${fmtTps(stats.tps)} tok/s`)
  lines.push(activity.join(" · "))

  // Usage pill: whole-log total, then cache hit when billed input exists.
  if (stats.total > 0) {
    const usage = [`${fmtTokens(stats.total)} tok`]
    if (stats.cacheText) usage.push(`Cache hit ${stats.cacheText}%`)
    lines.push(usage.join(" · "))
  }

  lines.push("")
  if (stats.llmMs > 0) lines.push(`LLM time ${fmtDuration(stats.llmMs)}`)
  if (stats.toolMs > 0) lines.push(`Tool time ${fmtDuration(stats.toolMs)}`)
  if (stats.ttftSteps > 0) lines.push(`Time to first token ${fmtDuration(stats.ttftAvgMs)}`)
  if (stats.decodeMs > 0) lines.push(`Speed ${fmtTps(stats.tps)} tok/s`)

  if (stats.cacheText) lines.push(`Cache hit ${stats.cacheText}%`)
  lines.push(`Input ${fmtExact(stats.tokens.input)} tok`)
  lines.push(`Cache read ${fmtExact(stats.tokens.cache.read)} tok`)
  if (stats.tokens.cache.write !== 0) lines.push(`Cache write ${fmtExact(stats.tokens.cache.write)} tok`)
  lines.push(`Output ${fmtExact(stats.outputTotal)} tok`)
  if (stats.tokens.reasoning > 0) {
    lines.push(`Reasoning (subset of output) ${fmtExact(stats.tokens.reasoning)} tok`)
  }

  if (stats.contextKnown) {
    lines.push(
      `Context ${stats.contextPct}% (~${fmtTokens(stats.pressureTokens)} / ${fmtTokens(stats.contextLimit)})`,
    )
  }
  lines.push(`Cost ${fmtCost(stats.cost)}`)

  return lines.join("\n")
}
