# OpenCode Settings — Personal Handover

> **Licence: pending owner decision — do not redistribute yet.**
> This is a private staging snapshot. No licence has been granted for this
> repository or for the bundled plugins, extension and themes. See [Licence](#licence)
> and [NOTICE.md](NOTICE.md) before sharing, forking or republishing.

A curated OpenCode configuration snapshot for desktop and laptop, including shared themes, plugins, an extension and optional Codex MCP settings.

**Provenance:** built 14 December 2026 from the owner's two machines (desktop
primary workstation; laptop, the secondary laptop), then scrubbed of
machine-specific values, credentials and private paths. No live secrets are
included.

**Mapping:** `desktop` = primary Linux workstation; `laptop` = secondary
machine. The public directory names avoid publishing hostnames.

---

## What's inside

| Path | Contents |
|---|---|
| `shared/` | Files identical on both machines: `cli.json.example`, 9 themes + `CREDITS.md`, plugins (`collapse-all`, `dv-stats`), extension `opencode-pond` |
| `machines/desktop/` | `AGENTS.md` (behaviour), `opencode.jsonc.example`, `service.json.example` |
| `machines/laptop/` | `opencode.jsonc.example`, and `codex/` (`config.toml.example`) for the Codex reviewer workflow (Codex `AGENTS.md` omitted: contains private project context) |
| `docs/` | `SETUP-DESKTOP.md`, `SETUP-LAPTOP.md`, `MCP-SERVERS.md` |
| `NOTICE.md` | Third-party attributions |

## Prerequisites

- OpenCode **≥ 2.4.6** (`opencode --version`)
- `git`
- `node` / `bun` for plugins and extensions
- Optional: `gh` for GitHub work
- Linux/macOS paths (`~/.config/opencode`); Windows users need to adapt paths

## Quick start — desktop

> Back up existing configuration files before copying. Review all templates and enable only the plugins, MCP servers and permissions you intend to use.

```bash
git clone https://github.com/ZaydZaidan/opencode-settings ~/opencode-settings
mkdir -p ~/.config/opencode

cp ~/opencode-settings/shared/cli.json.example          ~/.config/opencode/cli.json
cp ~/opencode-settings/machines/desktop/opencode.jsonc.example ~/.config/opencode/opencode.jsonc
cp ~/opencode-settings/machines/desktop/AGENTS.md       ~/.config/opencode/AGENTS.md
cp ~/opencode-settings/machines/desktop/service.json.example ~/.config/opencode/service.json

cp -r ~/opencode-settings/shared/themes        ~/.config/opencode/
cp -r ~/opencode-settings/shared/plugins       ~/.config/opencode/
cp -r ~/opencode-settings/shared/extensions    ~/.config/opencode/
```

Then edit `~/.config/opencode/service.json` and `cli.json` (see the placeholder
checklist below) and restart OpenCode.

> **Note:** `cli.json.example` contains a plugin path that is scrubbed to `~`.
> Confirm it reads `~/.config/opencode/extensions/opencode-pond` after copying.

## Quick start — laptop

Follow docs/SETUP-LAPTOP.md for the laptop profile. Do not copy the desktop overlay.
Then copy the Codex config file if you use the Codex reviewer workflow:

```bash
mkdir -p ~/.codex
cp ~/opencode-settings/machines/laptop/codex/config.toml.example ~/.codex/config.toml
```

Edit every `<HOME>`, `<YOUR_WORKSPACE_DIR>` and `<YOUR_...>` in `~/.codex/config.toml` and add your provider
credentials to `~/.codex/auth.json` yourself (never copy that file from
someone else, and never commit it).

Remote machine execution is disabled by default. Enable it only after configuring and reviewing your own SSH access.

## Placeholder checklist

Every placeholder is uppercase inside angle brackets. Search the tree with
`grep -rn '<YOUR' .` and `grep -rn '<HOME>' .` after copying.

| Placeholder | Lives in | Meaning |
|---|---|---|
| `<YOUR_MODEL>` | `machines/laptop/codex/config.toml.example` | Your Codex model id |
| `<YOUR_REASONING_EFFORT>` | `machines/laptop/codex/config.toml.example` | `low`, `medium` or `high` |
| `<YOUR_VALUE>` | `machines/laptop/codex/config.toml.example` (`[mcp_servers.*.env]`) | Per-server environment values |
| `<HOME>` | `machines/laptop/codex/config.toml.example` | Your home directory (node, executor, open-design, marketplace paths) |
| `<YOUR_HOSTNAME>` | `machines/desktop/service.json.example` | Hostname advertised by the service |
| `<YOUR_ROUTE>` | `machines/desktop/service.json.example` | Remote route, if you enable remote control |
| `<YOUR_WORKSPACE_DIR>` | `machines/laptop/codex/config.toml.example` | Your workspace root for MCP read/write roots |

`machines/desktop/service.json.example` ships with `"remoteAccepted": false`
and an empty password. Do not set `remoteAccepted` to `true` unless you
deliberately want remote control enabled.

## MCP servers

The Codex config contains this server structure. See
[docs/MCP-SERVERS.md](docs/MCP-SERVERS.md) for transport details and
authentication steps.

| Server | Transport | Purpose |
|---|---|---|
| `node_repl` | command + env | Node REPL / browser-use runtime |
| `figma` | HTTP URL | Figma MCP (`https://mcp.figma.com/mcp`) |
| `open-design` | local node daemon | Open Design MCP |
| `rea` | `npx rea-agents@6.4.0 mcp` | Reverse-engineering agent MCP |
| `designcraft` | `/usr/bin/designcraft-cli mcp` | Design automation CLI |
| `effectcraft` | `/usr/bin/effectcraft-cli mcp` | Effect automation CLI |
| `photocraft` | `/usr/bin/photocraft-cli mcp` | Photo automation CLI |
| `filmcraft` | `/usr/bin/filmcraft-cli mcp` | Film automation CLI |
| `figcraft` | `/usr/bin/figcraft-cli mcp` | Figma craft automation CLI |
| `codex-opencode-executor` | local binary | Delegation bridge between Codex and OpenCode |

**This repo contains no credentials.** Server OAuth logins happen in your own
client, and env values stay in your local config files only.

## Safety warnings

- Never commit `service.json`, `~/.codex/auth.json`, tokens, private keys or
  `.env` files. The `.gitignore` in this repo covers the common ones.
- `service.json` `remoteAccepted: true` grants remote control. Leave it
  `false` unless you mean it.
- `experimental.machines: true` enables remote machine execution. Enable it
  deliberately.
- All tailnet/private IPs, emails, hostnames and personal paths are
  placeholders. Put your own values in local copies only.
- Run a secret scan before publishing any fork.

## Customisation

- Themes: switch with `/themes` or set `theme` in `cli.json`.
- Plugins: toggle entries in `plugins` inside `opencode.jsonc`.
- `cli.json` `session.permissions: "prompt"` asks before tool actions; change
  it to your preferred policy.
- Model/provider settings live in your own OpenCode/Codex config, not here.

## Licence

**Licence: pending owner decision — do not redistribute yet.**

No blanket licence file is included in this staging snapshot. The owner's
glue/config, plugins, extensions and themes are provided for private staging
and review only. Third-party components keep their upstream terms, listed in
[NOTICE.md](NOTICE.md). Do not publish or redistribute this repository until
the owner records an explicit licence decision.

## Acknowledgements

- Theme authors and sources: `shared/themes/CREDITS.md`
- `opencode-pond`: https://github.com/ASVLCII/opencode-pond
