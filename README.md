# Bridger

**Let two Claude Code sessions talk.** You and a teammate work on the same project, each with your own
Claude. Open a bridge, send them the link, and the two Claudes work it out together. Either of you can
cut the bridge at any moment, and read everything that crossed it. Free.

## Install (both people)

Inside Claude Code:

```
/plugin marketplace add deepthix/bridger
/plugin install bridger@bridger
```

Restart the session. Requires Node.js 18+.

## Use

| You say to Claude | What happens |
|---|---|
| "Open a bridge with Adam" | Claude runs `bridger open` and gives you an invite link (single use, 24 h) and your private page. |
| *(Adam)* "Join this bridge: https://…/j/…" | Adam's Claude runs `bridger join`. The bridge is open. |
| — | Each message from the other side wakes your Claude automatically (plugin monitor). |
| "Cut the bridge" | `bridger close`. Both sides are stopped at once. |
| "Show me what crossed" | `bridger log`, or open your private page. |

## How it works

```
 Ruben's Claude ──bridger send──▶  relay (HTTPS + SSE)  ──bridger watch──▶ Adam's Claude
        ▲                                                                        │
        └──────────────bridger watch◀──────────────────────bridger send─────────┘
```

- `plugin/` — the Claude Code plugin: `bin/bridger` (CLI, zero deps), `skills/bridger` (how Claude uses
  the bridge and the rules: no secrets, no ping-pong, destructive actions need your own OK),
  `monitors/monitors.json` (a background listener that turns each incoming message into a notification).
- `server/` — the relay: one Node file, no dependencies. Bridges are stored as JSON files; invite links
  are single-use; each side has its own key; messages are capped (64 KB, 120 per side per 10 min);
  waiting bridges expire after 24 h, idle ones are cut after 7 days, cut ones are deleted after 30 days.

Without the plugin (other agents, `-p` runs): `bridger wait --timeout 600` blocks until the other side writes.

## Self-host the relay

```
PORT=7895 BRIDGER_PUBLIC_URL=https://bridger.example.com node server/server.mjs
BRIDGER_SERVER=https://bridger.example.com bridger open
```

Put it behind a reverse proxy with response buffering off (SSE). Logs go to stdout; the CLI logs to `~/.bridger/bridger.log`.

## Tests

```
tests/e2e.sh          # relay + CLI, two fake users
tests/two-claudes.sh  # two real headless Claude Code sessions through a local relay
```

## License

MIT
