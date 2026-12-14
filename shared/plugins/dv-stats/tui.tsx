import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { Show, createMemo, createSignal } from "solid-js"
import {
  computeStats,
  contextBar,
  fmtCacheHit,
  fmtCost,
  fmtDuration,
  fmtExact,
  fmtPct,
  fmtTokens,
  fmtTps,
  type Stats,
} from "./stats.ts"

type Signals = {
  version: () => number
}

function useStats(sessionID: string | undefined, signals: Signals) {
  const context = usePlugin()
  return createMemo<Stats | undefined>(() => {
    signals.version()
    if (!sessionID) return undefined
    return computeStats(context, sessionID, Date.now())
  })
}

function cacheColor(value: number | null): string {
  if (value == null) return "#8b949e"
  if (value >= 60) return "#3fb950"
  if (value >= 25) return "#d29922"
  return "#8b949e"
}

function contextColor(value: number): string {
  if (value >= 75) return "#f85149"
  if (value >= 50) return "#d29922"
  return "#3fb950"
}

function Footer(props: {
  sessionID?: string
  showDetails: boolean
  version: () => number
  open: (sessionID: string) => void
}) {
  const context = usePlugin()
  const muted = () => context.theme.text.muted
  const base = () => context.theme.text.base
  const stats = useStats(props.sessionID, props)

  return (
    <Show when={stats()}>
      {(value) => (
        <box
          flexDirection="row"
          gap={1}
          flexShrink={0}
          onMouseUp={() => {
            if (props.sessionID) props.open(props.sessionID)
          }}
        >
          <Show when={value().steps > 0}>
            <text fg={value().running ? "#58a6ff" : muted()} wrapMode="none">
              {value().running ? "▶" : "⚡"}
            </text>
            <text fg={base()} wrapMode="none">{String(value().turns)}</text>
            <text fg={muted()} wrapMode="none">turns</text>
            <text fg={base()} wrapMode="none">{String(value().steps)}</text>
            <text fg={muted()} wrapMode="none">steps</text>
          </Show>
          <Show when={value().tps > 0}>
            <text fg={muted()} wrapMode="none">·</text>
            <text fg={base()} wrapMode="none">{fmtTps(value().tps)}</text>
            <text fg={muted()} wrapMode="none">tok/s</text>
          </Show>
          <Show when={value().total > 0}>
            <text fg={muted()} wrapMode="none">·</text>
            <text fg={base()} wrapMode="none">{fmtTokens(value().total)}</text>
            <text fg={muted()} wrapMode="none">tok</text>
          </Show>
          <Show when={value().cacheText}>
            <text fg={muted()} wrapMode="none">·</text>
            <text fg={cacheColor(value().cacheHit)} wrapMode="none">{`${value().cacheText}%`}</text>
            <text fg={muted()} wrapMode="none">cache</text>
          </Show>
          <Show when={props.showDetails && value().toolCalls > 0}>
            <text fg={muted()} wrapMode="none">·</text>
            <text fg={base()} wrapMode="none">{`${value().toolCalls} tools`}</text>
          </Show>
          <Show when={value().contextKnown}>
            <text fg={muted()} wrapMode="none">·</text>
            <text fg={contextColor(value().contextPct)} wrapMode="none">
              {fmtPct(value().contextPct)}
            </text>
            <text fg={muted()} wrapMode="none">ctx</text>
          </Show>
        </box>
      )}
    </Show>
  )
}

function StatRow(props: { label: string; value: string; accent?: string }) {
  const context = usePlugin()
  return (
    <box flexDirection="row" width="100%" justifyContent="space-between">
      <text fg={context.theme.text.muted} wrapMode="none">{props.label}</text>
      <text fg={props.accent ?? context.theme.text.base} wrapMode="none">{props.value}</text>
    </box>
  )
}

function Section(props: { title: string }) {
  const context = usePlugin()
  return <text fg={context.theme.text.muted}>{props.title}</text>
}

function Details(props: { sessionID: string } & Signals) {
  const context = usePlugin()
  const muted = () => context.theme.text.muted
  const base = () => context.theme.text.base
  const stats = useStats(props.sessionID, props)

  return (
    <Show when={stats()}>
      {(value) => {
        const tokens = value().tokens
        return (
          <box flexDirection="column" width="100%" gap={1}>
            <box flexDirection="row" width="100%" justifyContent="space-between">
              <text fg={base()} wrapMode="none">{value().model}</text>
              <text fg={value().running ? "#58a6ff" : muted()} wrapMode="none">
                {value().running ? "running" : "idle"}
              </text>
            </box>

            <box flexDirection="column" width="100%">
              <Section title="SESSION" />
              <StatRow label="Turns" value={String(value().turns)} />
              <StatRow label="Steps (closed)" value={String(value().steps)} />
              <StatRow label="Tool calls" value={String(value().toolCalls)} />
              <StatRow label="Messages" value={String(value().messages)} />
              <StatRow label="Compactions" value={String(value().compactions)} />
            </box>

            <box flexDirection="column" width="100%">
              <Section title="TOKENS" />
              <StatRow label="Total" value={`${fmtExact(value().total)} tok`} />
              <StatRow label="Uncached input" value={fmtExact(tokens.input)} />
              <StatRow label="Cached input" value={fmtExact(tokens.cache.read)} />
              <Show when={tokens.cache.write > 0}>
                <StatRow label="Cache write" value={fmtExact(tokens.cache.write)} />
              </Show>
              <StatRow label="Output" value={fmtExact(tokens.output + tokens.reasoning)} />
              <StatRow label="Reasoning (of which)" value={fmtExact(tokens.reasoning)} />
              <StatRow
                label="Cache hit"
                value={value().cacheText ? `${value().cacheText}%` : "—"}
                accent={cacheColor(value().cacheHit)}
              />
            </box>

            <box flexDirection="column" width="100%">
              <Section title="SPEED" />
              <StatRow label="Decode" value={`${fmtTps(value().tps)} tok/s`} />
              <StatRow label="Decode time" value={fmtDuration(value().decodeMs)} />
              <StatRow label="Time to first token" value={fmtDuration(value().ttftAvgMs)} />
              <StatRow label="LLM time" value={fmtDuration(value().llmMs)} />
              <StatRow label="Tool time" value={fmtDuration(value().toolMs)} />
              <StatRow label="Last step" value={fmtDuration(value().lastStepMs)} />
              <StatRow label="Session cost" value={fmtCost(value().cost)} />
            </box>

            <box flexDirection="column" width="100%">
              <Section title="CONTEXT" />
              <Show
                when={value().contextKnown}
                fallback={<text fg={muted()} wrapMode="none">waiting for the first usage report</text>}
              >
                <box flexDirection="row" width="100%" gap={1}>
                  <text fg={contextColor(value().contextPct)} wrapMode="none">
                    {contextBar(value().contextPct, 28)}
                  </text>
                  <text fg={base()} wrapMode="none">{fmtPct(value().contextPct)}</text>
                  <text fg={muted()} wrapMode="none">
                    {`~${fmtTokens(value().contextUsed)} / ${fmtTokens(value().contextLimit)}`}
                  </text>
                </box>
              </Show>
            </box>

            <text fg={muted()} wrapMode="none">esc to close</text>
          </box>
        )
      }}
    </Show>
  )
}

function Home(props: Signals) {
  const context = usePlugin()
  const muted = () => context.theme.text.muted
  const base = () => context.theme.text.base

  const totals = createMemo(() => {
    props.version()
    const sessions = context.data.session.list() ?? []
    let read = 0
    let prompt = 0
    let total = 0
    for (const session of sessions) {
      const tokens = session.tokens
      if (!tokens) continue
      read += tokens.cache?.read ?? 0
      prompt += (tokens.input ?? 0) + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0)
      total += (tokens.input ?? 0) + (tokens.output ?? 0) + (tokens.reasoning ?? 0) +
        (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0)
    }
    return {
      total,
      cache: prompt > 0 ? (read / prompt) * 100 : null,
      cacheText: fmtCacheHit(read, prompt),
      sessions: sessions.length,
    }
  })

  return (
    <Show when={totals().sessions > 0}>
      <box flexDirection="row" gap={1}>
        <text fg={muted()} wrapMode="none">Σ</text>
        <text fg={base()} wrapMode="none">{fmtTokens(totals().total)}</text>
        <text fg={muted()} wrapMode="none">tok</text>
        <Show when={totals().cacheText}>
          <text fg={muted()} wrapMode="none">·</text>
          <text fg={cacheColor(totals().cache)} wrapMode="none">{`${totals().cacheText}%`}</text>
          <text fg={muted()} wrapMode="none">cache</text>
        </Show>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "dv.stats.cli",
  setup(context) {
    const [version, setVersion] = createSignal(0, { equals: false })
    let scheduled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = () => {
      if (scheduled) return
      scheduled = true
      timer = setTimeout(() => {
        scheduled = false
        timer = undefined
        setVersion((value) => value + 1)
      }, 100)
    }

    const stopEvents = context.data.listen(schedule)

    const open = (sessionID: string) => {
      context.ui.dialog.show(
        () => <Details sessionID={sessionID} version={version} />,
        () => {},
      )
      context.ui.dialog.set({ size: "large", centered: true })
    }

    const stopPrompt = context.ui.slot({
      append: "prompt.footer.status",
      render: (input) => (
        <Footer
          sessionID={input.sessionID}
          showDetails={input.showDetails}
          version={version}
          open={open}
        />
      ),
    })

    const stopHome = context.ui.slot({
      append: "home.footer.status",
      render: () => <Home version={version} />,
    })

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "dv.stats.show",
          title: "Session statistics",
          group: "Session",
          palette: true,
          slash: { name: "stats", aliases: ["tps"] },
          run: () => {
            const route = context.ui.router.current()
            if (route.type !== "session") {
              context.ui.toast.show({
                title: "Statistics",
                message: "Open a session first",
                variant: "warning",
              })
              return
            }
            open(route.sessionID)
          },
        },
      ],
    }))

    return () => {
      stopEvents()
      if (timer) clearTimeout(timer)
      stopPrompt()
      stopHome()
    }
  },
})
