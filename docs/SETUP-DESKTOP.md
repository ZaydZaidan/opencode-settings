# Desktop setup

The primary workstation profile: shared components plus the desktop overlay.

## 1. Clone and copy

```bash
git clone https://github.com/ZaydZaidan/opencode-settings ~/opencode-settings
mkdir -p ~/.config/opencode

cp ~/opencode-settings/shared/cli.json.example                  ~/.config/opencode/cli.json
cp ~/opencode-settings/machines/desktop/opencode.jsonc.example ~/.config/opencode/opencode.jsonc
cp ~/opencode-settings/machines/desktop/AGENTS.md               ~/.config/opencode/AGENTS.md
cp ~/opencode-settings/machines/desktop/service.json.example    ~/.config/opencode/service.json

cp -r ~/opencode-settings/shared/themes      ~/.config/opencode/
cp -r ~/opencode-settings/shared/plugins     ~/.config/opencode/
cp -r ~/opencode-settings/shared/extensions  ~/.config/opencode/
```

## 2. Fill placeholders

```bash
grep -rn '<YOUR\|<HOME>\|<PRIVATE_\|<HUB_\|<LEGION_' ~/.config/opencode
```

- `cli.json`: confirm `plugins` points at
  `~/.config/opencode/extensions/opencode-pond`.
- `service.json`: set `hostname`, leave `password` empty (or set your own),
  fill `env.OPENCODE_FLAGS`, `env.OPENCODE_PASSWORD` and `remote.route` only
  if you use remote control. Keep `remoteAccepted: false` unless you really
  want remote control.

> Configure a valid local port before starting the service. Leave remote access disabled until authentication, network exposure and routing have been reviewed. Never use placeholder strings as passwords.
- `AGENTS.md`: keep the generic standing instructions or adapt them to your own workflow.

## 3. Optional features

- `instructions`: `opencode.jsonc` points at
  `~/.config/opencode/AGENTS.md`. Keep the file there or update the path.
- Remote machine execution is disabled by default (`experimental.machines: false`).
  Enable it only after configuring and reviewing your own SSH access.
- Plugins (`collapse-all`, `dv-stats`) are loaded from `./plugins/...`
  relative to `~/.config/opencode`. Install their node dependencies if the
  plugin README asks for any.

## 4. Restart and check

```bash
opencode --version   # expect >= 2.4.6
```

Restart OpenCode. Switch themes with `/themes`; check the pond extension with
`/pond` (see `shared/extensions/opencode-pond/README.md`).

## Safety

Do not commit `service.json`, `auth.json`, `.env` files, tokens or private
keys. This repository ships templates only.
