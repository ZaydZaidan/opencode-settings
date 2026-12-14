# MCP servers

This repository ships the **structure** of the owner's MCP setup: server
names, transports, command shapes and env-var names. It contains **no
credentials, tokens, OAuth state or env values**.

All of these servers are configured in `machines/laptop/codex/config.toml.example`
under `[mcp_servers.<name>]`. Copy only the servers you use.

| Server | Transport | Config shape | Authentication / setup |
|---|---|---|---|
| `node_repl` | stdio (command) | `command`, `args = []`, `env`, `env_vars`, `startup_timeout_sec` | Install the Node REPL/browser-use runtime and fill the env values. Mostly local paths and runtime flags. |
| `figma` | HTTP | `url = "https://mcp.figma.com/mcp"` | Trigger the MCP login from your client and complete Figma OAuth in the browser. Tokens are stored by your client, not here. |
| `open-design` | stdio (command) | `command = "<HOME>/.local/node24/bin/node"`, `args` pointing at the daemon CLI | Start the Open Design daemon locally; adjust the path and `--daemon-url` to your installation. |
| `rea` | stdio (`npx`) | `command = "npx"`, `args = ["-y", "rea-agents@6.4.0", "mcp"]` | No credential in config; `npx` fetches the package. |
| `designcraft` | stdio (CLI) | `command = "/usr/bin/designcraft-cli"`, `args = ["mcp", ...]` | Install the CLI yourself; adjust the command path and read/write roots. |
| `effectcraft` | stdio (CLI) | `command = "/usr/bin/effectcraft-cli"`, `args = ["mcp", ...]` | Same as above. |
| `photocraft` | stdio (CLI) | `command = "/usr/bin/photocraft-cli"`, `args = ["mcp", ...]` | Same as above. |
| `filmcraft` | stdio (CLI) | `command = "/usr/bin/filmcraft-cli"`, `args = ["mcp"]` | Same as above. |
| `figcraft` | stdio (CLI) | `command = "/usr/bin/figcraft-cli"`, `args = ["mcp", ...]` | Same as above. |
| `codex-opencode-executor` | stdio (command) | `command = "<HOME>/.local/bin/codex-opencode-executor"`, `env`, timeouts | Build/install the executor binary yourself (not shipped) and fill the env values. |

## Environment values

Every key under `[mcp_servers.*.env]` is set to `<YOUR_VALUE>` in the template.
Fill them locally and never commit the filled file. The key names are kept so
you can see which runtime knobs each server expects.

## `env_vars`

`node_repl` lists env-var names that should be forwarded from your shell:

- `BROWSER_USE_ACCESS_EXECUTOR_ID`
- `BROWSER_USE_ACCESS_PIPE_PATH`
- `BROWSER_USE_ACCESS_VERIFYING_IDENTITY`
- `CODEX_APP_RUNTIME_CLI_PATH`

Set those in your own environment if your runtime needs them.

## General rules

- Keep OAuth tokens and API keys in your client's credential store, not in
  `config.toml` and never in a repository.
- Remove any server you do not use; unused servers can fail startup and slow
  down the client.
- If a server exposes filesystem read/write roots, point them at your own
  directories.
