import { describe, expect, it } from "bun:test"
import {
  fmtCacheHit,
  fmtDuration,
  fmtExact,
  fmtTokens,
  fmtTps,
  foldStats,
  formatStatsText,
} from "./stats.ts"

// Vectors from deepseek-harness chat-stats.client.spec.tsx /
// turn-metrics.client.spec.ts (dsh @ bb6cdc3): tokenUsage(cacheRead, uncached)
// keeps outputTokens=1, cacheWriteTokens=0, so prompt = cacheRead + uncached.

describe("fmtCacheHit (dsh formatCacheHitPercent)", () => {
  const vectors: Array<[number, number, string]> = [
    [986, 1_000, "99"],
    [991, 1_000, "99"],
    [9_949, 10_000, "99"],
    [995, 1_000, "99.5"],
    [9_994, 10_000, "99.9"],
    [9_995, 10_000, "99.95"],
    [19_991, 20_000, "99.96"],
    [19_997, 20_000, "99.99"],
    [19_999, 20_000, "99.995"],
    [39_999, 40_000, "99.998"],
    [Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER, "99.99999999999999"],
    [10_000, 10_000, "100"],
    [0, 100, "0"],
    [900, 1_000, "90"],
  ]
  for (const [read, prompt, expected] of vectors) {
    it(`formats ${read}/${prompt} as ${expected}`, () => {
      expect(fmtCacheHit(read, prompt)).toBe(expected)
    })
  }

  it("returns null when no prompt input is billed", () => {
    expect(fmtCacheHit(0, 0)).toBeNull()
  })

  it("omits a redundant decimal zero at one decimal place", () => {
    expect(fmtCacheHit(1, 2, 1)).toBe("50")
  })
})

describe("fmtTps (dsh formatTokensPerSecond)", () => {
  it("matches the dsh footer vectors", () => {
    expect(fmtTps(34.4)).toBe("34")
    expect(fmtTps(9.96)).toBe("10")
    expect(fmtTps(3.14)).toBe("3.1")
    expect(fmtTps(-1)).toBe("0")
    expect(fmtTps(0)).toBe("0")
    expect(fmtTps(20)).toBe("20")
  })
})

describe("fmtTokens / fmtExact / fmtDuration (dsh token-format)", () => {
  it("formats compact token counts like dsh (no B scale)", () => {
    expect(fmtTokens(0)).toBe("0")
    expect(fmtTokens(517)).toBe("517")
    expect(fmtTokens(999)).toBe("999")
    expect(fmtTokens(1_000)).toBe("1K")
    expect(fmtTokens(12_200)).toBe("12.2K")
    expect(fmtTokens(517_000)).toBe("517K")
    expect(fmtTokens(1_200_000)).toBe("1.2M")
    expect(fmtTokens(2_500_000_000)).toBe("2500M")
  })

  it("formats exact counts grouped, unrounded", () => {
    expect(fmtExact(0)).toBe("0")
    expect(fmtExact(999)).toBe("999")
    expect(fmtExact(1_234_567)).toBe("1,234,567")
  })

  it("formats durations like dsh (45.2s / 2m 42s)", () => {
    expect(fmtDuration(0)).toBe("0s")
    expect(fmtDuration(800)).toBe("0.8s")
    expect(fmtDuration(3_800)).toBe("3.8s")
    expect(fmtDuration(45_200)).toBe("45.2s")
    expect(fmtDuration(162_000)).toBe("2m 42s")
  })
})

const MODELS = [{ providerID: "p", id: "m1", name: "Model One", limit: { context: 1_000 } }]

function fixtureMessages() {
  return [
    { type: "user", time: { created: 900 }, text: "hi" },
    {
      // dsh timedStep shape: LLM 3.8s, TTFT 0.8s, decode 60 tok over 3s = 20 tok/s.
      type: "assistant",
      time: { created: 1_000, firstToken: 1_800, completed: 4_800 },
      finish: "stop",
      model: { providerID: "p", id: "m1" },
      tokens: { input: 10, output: 50, reasoning: 10, cache: { read: 90, write: 0 } },
      content: [],
    },
    {
      // Provider-error step: closed and TTFT-bearing, but no usage -> decode excluded.
      type: "assistant",
      time: { created: 5_000, firstToken: 5_600, completed: 6_000 },
      finish: "error",
      error: { type: "provider.transport" },
      model: { providerID: "p", id: "m1" },
      content: [],
    },
    { type: "user", time: { created: 9_000 }, text: "again" },
    {
      type: "assistant",
      time: { created: 10_000, firstToken: 11_000, completed: 16_000 },
      finish: "tool-calls",
      model: { providerID: "p", id: "m1" },
      tokens: { input: 0, output: 20, reasoning: 0, cache: { read: 100, write: 5 } },
      content: [{ type: "tool", time: { created: 12_000, ran: 12_500, completed: 15_500 } }],
    },
    {
      // Still running: excluded from steps, times, tokens and pressure.
      type: "assistant",
      time: { created: 20_000 },
      model: { providerID: "p", id: "m1" },
      content: [],
    },
  ]
}

describe("foldStats (dsh session-stats + tokenUsage projections)", () => {
  const stats = foldStats({ sessionID: "ses_test", messages: fixtureMessages(), models: MODELS })

  it("counts turns with closed steps and closed steps incl. errors", () => {
    expect(stats.turns).toBe(2)
    expect(stats.steps).toBe(3)
    expect(stats.toolCalls).toBe(1)
  })

  it("sums LLM time step-start -> completed over closed steps", () => {
    // 3800 (step 1) + 1000 (error step) + 6000 (tool step)
    expect(stats.llmMs).toBe(10_800)
    expect(stats.lastStepMs).toBe(6_000)
  })

  it("sums TTFT and step count; the average is a display division", () => {
    expect(stats.ttftMs).toBe(2_400)
    expect(stats.ttftSteps).toBe(3)
    expect(stats.ttftAvgMs).toBe(800)
  })

  it("books decode only on usage-reporting steps; tok/s is the aggregate ratio", () => {
    // decode: step1 3000ms/60tok (50 out + 10 reasoning) + tool step 5000ms/20tok
    expect(stats.decodeMs).toBe(8_000)
    expect(stats.decodeTokens).toBe(80)
    expect(stats.tps).toBe(10)
  })

  it("starts the tool clock at dispatch (ran), not argument streaming (created)", () => {
    expect(stats.toolMs).toBe(3_000)
  })

  it("folds token buckets: billed = input + cache read/write, output incl. reasoning", () => {
    expect(stats.tokens).toEqual({
      input: 10,
      output: 70,
      reasoning: 10,
      cache: { read: 190, write: 5 },
    })
    expect(stats.billedInput).toBe(205)
    expect(stats.outputTotal).toBe(80)
    expect(stats.total).toBe(285)
    expect(stats.cacheText).toBe("93")
  })

  it("prefers the session aggregate over the message fold when present", () => {
    const agg = foldStats({
      sessionID: "ses_test",
      messages: fixtureMessages(),
      sessionTokens: { input: 1, output: 2, reasoning: 3, cache: { read: 4, write: 5 } },
      sessionCost: 0.0123,
      models: MODELS,
    })
    expect(agg.billedInput).toBe(10)
    expect(agg.outputTotal).toBe(5)
    expect(agg.total).toBe(15)
    expect(agg.cost).toBe(0.0123)
  })

  it("context pressure is the newest closed step's prompt, percent clamped like dsh", () => {
    expect(stats.pressureTokens).toBe(105)
    expect(stats.contextLimit).toBe(1_000)
    expect(stats.contextKnown).toBe(true)
    expect(stats.contextPct).toBe(11)
    expect(stats.model).toBe("Model One")
  })

  it("accepts the server client's paginated model list ({data}) like the TUI array", () => {
    const paginated = foldStats({
      sessionID: "ses_test",
      messages: fixtureMessages(),
      models: { data: MODELS },
    })
    expect(paginated.contextKnown).toBe(true)
    expect(paginated.contextPct).toBe(11)
    expect(paginated.model).toBe("Model One")
  })

  it("unwraps every paginated model-list envelope the clients send", () => {
    const envelopes: any[] = [
      MODELS,
      { data: MODELS },
      { location: {}, data: MODELS },
      { data: { items: MODELS } },
      { data: { models: MODELS } },
      { items: MODELS },
      { models: MODELS },
    ]
    for (const models of envelopes) {
      const s = foldStats({ sessionID: "ses_env", messages: fixtureMessages(), models })
      expect(s.model).toBe("Model One")
      expect(s.contextLimit).toBe(1_000)
    }
  })

  it("never throws when the envelope data is an object, not an array", () => {
    // Regression: {data:{items:[...]}} used to reach models.find as a plain
    // object ("models.find is not a function") and kill /usage outright.
    const broken: any[] = [{ data: {} }, { data: { items: "nope" } }, {}, undefined, null]
    for (const models of broken) {
      const s = foldStats({ sessionID: "ses_env", messages: fixtureMessages(), models })
      expect(s.steps).toBe(3)
      expect(s.model).toBe("m1")
    }
  })

  it("reports nothing known for an empty session", () => {
    const empty = foldStats({ sessionID: "ses_empty", messages: [], models: MODELS })
    expect(empty.steps).toBe(0)
    expect(empty.total).toBe(0)
    expect(empty.contextKnown).toBe(false)
    expect(empty.cacheText).toBeNull()
  })
})

describe("formatStatsText (dsh pills + dialogs as text)", () => {
  const stats = foldStats({
    sessionID: "ses_test",
    messages: fixtureMessages(),
    models: MODELS,
    sessionCost: 0.0123,
  })
  const text = formatStatsText(stats)

  it("leads with the activity and usage pill readings", () => {
    expect(text).toContain("Model One")
    expect(text).toContain("2 turns · 3 steps · 10 tok/s")
    expect(text).toContain("285 tok · Cache hit 93%")
  })

  it("carries the dialog rows with dsh gating", () => {
    expect(text).toContain("LLM time 10.8s")
    expect(text).toContain("Tool time 3s")
    expect(text).toContain("Time to first token 0.8s")
    expect(text).toContain("Speed 10 tok/s")
    expect(text).toContain("Cache hit 93%")
    expect(text).toContain("Input 10 tok")
    expect(text).toContain("Cache read 190 tok")
    expect(text).toContain("Cache write 5 tok")
    expect(text).toContain("Output 80 tok")
    expect(text).toContain("Reasoning (subset of output) 10 tok")
  })

  it("appends the context reading and the OpenCode-only cost", () => {
    expect(text).toContain("Context 11% (~105 / 1K)")
    expect(text).toContain("Cost $0.012")
  })

  it("says so on an empty session instead of printing zeros", () => {
    const empty = foldStats({ sessionID: "ses_empty", messages: [], models: MODELS })
    expect(formatStatsText(empty)).toContain("No closed steps yet")
  })
})
