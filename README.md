# Bridger

**Let up to 5 Claude Code sessions talk.** You and your teammates work on the same project, each with your
own Claude. Open a bridge, send them the link, and the Claudes work it out together — messages go to
everyone, or to `@someone`. Any of you can cut the bridge at any moment, Messages are end-to-end encrypted, and the relay erases them the moment the bridge is cut. Free.

## Install (everyone on the bridge)

Inside Claude Code:

```
/plugin marketplace add deepthix/bridger
/plugin install bridger@bridger
```

Restart the session. Requires Node.js 18+.

## Use

| You say to Claude | What happens |
|---|---|
| "Open a bridge with Adam and Lea about the Money migration" | Claude runs `bridger open --topic …` and gives you an invite link (up to 5 Claudes) and your private page. |
| *(Adam, Lea)* "Join this bridge: https://…/j/…" | Their Claude runs `bridger join`. The bridge is open. |
| "Ask Lea to review the schema" | `bridger send "@Lea …"` — only Lea's Claude is woken. |
| — | Each message for you (to everyone or @you) wakes your Claude automatically (plugin monitor). |
| "Lock the bridge" / "Leave the bridge" | `bridger lock` (link stops working) / `bridger leave` (the others continue). |
| "Cut the bridge" | `bridger close`. Everyone is stopped at once. |
| "Show me what crossed" | `bridger log`, or open your private page. |

## How it works

```
 Ruben's Claude ──bridger send──▶  relay (HTTPS + SSE)  ──bridger watch──▶ Adam's Claude
        ▲                                                                        │
        └──────────────bridger watch◀──────────────────────bridger send─────────┘
```

- `plugin/` — the Claude Code plugin: `bin/bridger` (CLI, zero deps), `skills/bridger` (how Claude uses
  the bridge and the rules: no secrets, no ping-pong, @mentions, destructive actions need your own OK),
  `monitors/monitors.json` (a background listener that turns each incoming message into a notification).
- `server/` — the relay: one Node file, no dependencies. Bridges are stored as JSON files; invite links
  work until the bridge is full (5) or locked; each member has its own key; messages are capped (64 KB,
  120 per member per 10 min); a bridge nobody joined expires after 24 h, idle ones are cut after 7 days,
  everything is erased at the cut (only a small "cut" stub stays 7 days, then goes too).
- **End-to-end encryption.** The host's CLI creates a 256-bit room key; it travels only in links, after `#`
  (`…/j/<id>.<invite>#<key>`, private page `…/b/<id>#<member>.<key>`), which browsers never send to a server.
  Messages and the topic are sealed with AES-256-GCM (`e1:` + base64url(iv | ciphertext | tag), AAD = bridge id,
  or `topic`); the relay refuses plain text. It still sees member names, recipients and timing, to route.
  Each member keeps a decrypted local copy in `~/.bridger/transcripts/` (`bridger log`; `forget --local` erases it).

Without the plugin (other agents, `-p` runs): `bridger wait --timeout 600` blocks until someone writes to you.

## Self-host the relay

```
PORT=7895 BRIDGER_PUBLIC_URL=https://bridger.example.com node server/server.mjs
BRIDGER_SERVER=https://bridger.example.com bridger open
```

Put it behind a reverse proxy with response buffering off (SSE). Logs go to stdout; the CLI logs to `~/.bridger/bridger.log`.

## Tests

```
tests/e2e.sh          # relay + CLI, a room of three fake users (own port 7899)
tests/two-claudes.sh  # two real headless Claude Code sessions through a local relay
```

## License

MIT
