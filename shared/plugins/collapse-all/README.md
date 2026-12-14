# Collapse all process groups

Adds three ways to collapse every expanded thought/tool group in the current
session:

- **`▼▲ Collapse all` button** above the prompt (one click). It is
  right-aligned and only appears while at least one group is expanded.
- **`Ctrl+X` then `z`** (optional shortcut)
- Command palette (`Ctrl+P`) → **Collapse all process groups**

Tested with OpenCode 2.4.4. The TUI does not expose group expansion through
the plugin API, so this plugin finds the rendered group headers and invokes
their click handler. If a future OpenCode release changes the transcript
render tree, the button and shortcut may stop working until this plugin is
updated.
