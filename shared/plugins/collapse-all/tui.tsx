import { Plugin, usePlugin } from "@opencode/plugin/tui"
import { Show, createSignal, onCleanup, onMount } from "solid-js"

/**
 * Collapse every expanded thought/tool group in the current session.
 *
 * The TUI does not expose group-expansion state through the plugin API yet,
 * so this walks the rendered transcript and invokes the same click handler
 * that a mouse click on a group header would invoke. It works on OpenCode
 * 2.4.4 and may need updating if the transcript render tree changes.
 */

type Header = {
  node: any
  icon: string
  label: string
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function textOf(node: any): string {
  try {
    return String(node.plainText ?? "")
  } catch {
    return ""
  }
}

function subtreeText(node: any): string {
  const parts: string[] = []
  const walk = (current: any) => {
    const text = textOf(current)
    if (text) parts.push(text)
    for (const child of current.getChildren?.() ?? []) walk(child)
  }
  walk(node)
  return parts.join(" ").replace(/\s+/g, " ").trim()
}

function isProcessGroup(label: string): boolean {
  const body = label.replace(/^[+\u2212-]\s*/, "").trim()
  return (
    /^\d+\s+(thought|thoughts|command|commands|edit|edits|read|reads|tool|tools|step|steps|instruction|instructions)\b/i.test(body) ||
    /^(Thought|Thinking|Explored|Exploring|Instructions?)\b/i.test(body)
  )
}

function findHeaders(root: any): Header[] {
  const found: Header[] = []
  const seen = new Set<any>()

  const walk = (node: any, ancestors: any[]) => {
    const text = textOf(node).trim()
    if (text === "+" || text === "\u2212" || text === "-") {
      for (let index = ancestors.length - 1; index >= 0; index--) {
        const ancestor = ancestors[index]
        if (ancestor?._mouseListeners?.up) {
          if (!seen.has(ancestor)) {
            const label = subtreeText(ancestor)
            if (isProcessGroup(label)) {
              seen.add(ancestor)
              found.push({ node: ancestor, icon: text, label })
            }
          }
          break
        }
      }
    }

    const next = [...ancestors, node]
    for (const child of node.getChildren?.() ?? []) walk(child, next)
  }

  walk(root, [])
  return found
}

function hasExpandedGroup(root: any): boolean {
  let found = false

  const walk = (node: any, ancestors: any[]) => {
    if (found) return

    const text = textOf(node).trim()
    if (text === "\u2212" || text === "-") {
      for (let index = ancestors.length - 1; index >= 0; index--) {
        const ancestor = ancestors[index]
        if (ancestor?._mouseListeners?.up) {
          if (isProcessGroup(subtreeText(ancestor))) found = true
          break
        }
      }
    }

    if (found) return
    const next = [...ancestors, node]
    for (const child of node.getChildren?.() ?? []) walk(child, next)
  }

  walk(root, [])
  return found
}

function CollapseAllButton(props: { run: () => void; visible: () => boolean }) {
  const context = usePlugin()
  const [hover, setHover] = createSignal(false)
  const [visible, setVisible] = createSignal(false)

  onMount(() => {
    const update = () => setVisible(props.visible())
    update()
    const timer = setInterval(update, 350)
    onCleanup(() => clearInterval(timer))
  })

  return (
    <Show when={visible()}>
      <box width="100%" flexDirection="row" justifyContent="flex-end" flexShrink={0}>
        <box
          flexDirection="row"
          flexShrink={0}
          paddingLeft={1}
          paddingRight={1}
          onMouseOver={() => setHover(true)}
          onMouseOut={() => setHover(false)}
          onMouseUp={(event: any) => {
            event.stopPropagation()
            props.run()
          }}
        >
          <text fg={hover() ? context.theme.text.base : context.theme.text.muted} wrapMode="none">
            ▼▲ Collapse all
          </text>
        </box>
      </box>
    </Show>
  )
}

function click(node: any) {
  node.processMouseEvent({
    type: "up",
    button: 0,
    x: 0,
    y: 0,
    propagationStopped: false,
    defaultPrevented: false,
    stopPropagation() {
      this.propagationStopped = true
    },
    preventDefault() {
      this.defaultPrevented = true
    },
  })
}

export default Plugin.define({
  id: "dv.collapse-all.tui",
  setup(context) {
    const root = () => (context.renderer as any).root
    let running = false

    const collapseAll = async () => {
      if (running) return
      if (context.ui.router.current().type !== "session") {
        context.ui.toast.show({ message: "Open a session first", variant: "warning" })
        return
      }

      running = true
      let count = 0

      try {
        for (let index = 0; index < 300; index++) {
          const target = findHeaders(root()).find((header) => header.icon !== "+")
          if (!target) break
          click(target.node)
          count += 1
          await sleep(60)
        }
      } catch {
        // The transcript can be replaced while it collapses; stop quietly.
      } finally {
        running = false
      }

      context.ui.toast.show({
        message: count > 0 ? `Collapsed ${count} group${count === 1 ? "" : "s"}` : "Nothing to collapse",
        variant: count > 0 ? "success" : "info",
      })
    }

    const stopButton = context.ui.slot({
      append: "session.composer.top",
      render: () => <CollapseAllButton run={collapseAll} visible={() => hasExpandedGroup(root())} />,
    })

    context.keymap.layer(() => ({
      mode: "global",
      bindings: ["dv.collapse_all"],
      commands: [
        {
          id: "dv.collapse_all",
          title: "Collapse all process groups",
          description: "Collapse every expanded thought and tool group in the current session",
          group: "Session",
          palette: true,
          bind: "<leader>z",
          run: () => {
            void collapseAll()
          },
        },
      ],
    }))

    return () => stopButton()
  },
})
