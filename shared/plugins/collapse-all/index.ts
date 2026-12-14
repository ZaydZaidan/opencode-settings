import { Plugin } from "@opencode/plugin"

/**
 * Server half of the "collapse all process groups" shortcut.
 *
 * The feature is TUI-only. This no-op part exists so the package can load
 * through the normal plugin entry; its ./tui export follows it into the TUI.
 */
export default Plugin.define({
  id: "dv.collapse-all",
  setup() {},
})
