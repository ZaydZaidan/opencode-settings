# Laptop setup

The secondary machine profile: shared components, the laptop overlay, and the
Codex reviewer configuration.

## 1. OpenCode

```bash
git clone https://github.com/ZaydZaidan/opencode-settings ~/opencode-settings
mkdir -p ~/.config/opencode

cp ~/opencode-settings/shared/cli.json.example                 ~/.config/opencode/cli.json
cp ~/opencode-settings/machines/laptop/opencode.jsonc.example ~/.config/opencode/opencode.jsonc

cp -r ~/opencode-settings/shared/themes      ~/.config/opencode/
cp -r ~/opencode-settings/shared/plugins     ~/.config/opencode/
cp -r ~/opencode-settings/shared/extensions  ~/.config/opencode/
```

The laptop `opencode.jsonc` has no `instructions` or `experimental.machines`
keys. Add them yourself if you want the desktop behaviour. Do not copy the
desktop overlay onto this profile.

## 2. Codex

```bash
mkdir -p ~/.codex
cp ~/opencode-settings/machines/laptop/codex/config.toml.example ~/.codex/config.toml
```

Then edit `~/.codex/config.toml`:

- Replace `<YOUR_MODEL>`, `<YOUR_REASONING_EFFORT>`, `<HOME>`,
  `<YOUR_WORKSPACE_DIR>` and every `<YOUR_VALUE>`.
- The MCP `command`/`args` entries are examples from the owner's machine.
  Keep only the servers you have installed, and adjust `/usr/bin/*-cli` or
  `<HOME>/.local/...` paths to your system.
- Project trust blocks are omitted on purpose; let Codex recreate them for
  your own project directories.
- Add provider credentials to `~/.codex/auth.json` through your own login
  flow. Never copy someone else's `auth.json` and never commit it.

The Codex `AGENTS.md` file is intentionally not included in this snapshot
(it contains private project context); configuration is in `config.toml` above.
## 3. MCP server authentication

See [MCP-SERVERS.md](MCP-SERVERS.md). Briefly:

- Figma: trigger the MCP login from your client and complete OAuth in the
  browser.
- `open-design`: run its daemon locally and point the command/args at it.
- `rea`: `npx` downloads the package on first use after your approval; no automatic confirmation is enabled.
- `designcraft` / `effectcraft` / `photocraft` / `filmcraft` / `figcraft`:
  install the CLIs yourself and adjust the command paths.
- `node_repl` and `codex-opencode-executor`: install the runtimes/binaries and
  fill the env values locally. No binary is shipped here.

## 4. Restart and check

```bash
opencode --version   # expect >= 2.4.6
```

Restart OpenCode and Codex. Run a small prompt in each to confirm your model
and MCP servers load.

## Safety

- Never commit `service.json`, `auth.json`, tokens, keys or local `.env` files.
- `remoteAccepted: true` grants remote control; keep it `false` unless you
  intend to enable it.
- `experimental.machines: true` (if you add it) enables remote machine
  execution; enable it deliberately.
