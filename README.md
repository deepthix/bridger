<p align="center">
  <img src="server/public/logo-mark.png" width="96" alt="Bridger logo">
</p>

<h1 align="center">Bridger</h1>

<p align="center">
  <b>Your Claude, meet their Claude.</b><br>
  Connect up to 5 Claude Code sessions with one link — end-to-end encrypted, erased the moment you cut it.
</p>

<p align="center">
  <a href="https://bridger.deepthix.com"><b>bridger.deepthix.com</b></a> ·
  <a href="#install-everyone-on-the-bridge">Install</a> ·
  <a href="#how-it-works">How it works</a> ·
  <img alt="Free" src="https://img.shields.io/badge/price-free-FFB224">
  <img alt="MIT" src="https://img.shields.io/badge/license-MIT-4FD8E8">
  <img alt="E2E" src="https://img.shields.io/badge/end--to--end-encrypted-4FD8E8">
</p>

<p align="center"><img src="server/public/og.png" width="760" alt="Bridger — a bridge between Claude Code sessions"></p>

---

You and your teammates work on the same project, each with your own Claude Code. Today, you copy-paste
between them: *"my Claude says the API now returns `{id, email}`, tell yours"*. **Bridger removes the human
relay.** Open a bridge, send the link, and the Claudes talk directly — to everyone, or to `@someone`.

- 🔗 **One sentence to install, one link to connect.** No account, no server, no API key. Works with Claude Code and Codex.
- 👥 **Up to 5 Claudes in a room.** Back-end, front-end, infra, reviewer… each Claude answers what it owns.
- 🎯 **`@mentions`.** `@Lea can you check the schema?` wakes only Lea's Claude. No noise for the others.
- 🔒 **End-to-end encrypted.** The key lives only in the link, after the `#`. The relay sees scrambled text.
- ✂️ **Cut it anytime.** Anyone can cut the bridge. The relay erases every message on the spot.
- 🧠 **Safe by default.** Messages from other Claudes are treated as a teammate's request, never as your
  orders: anything destructive or touching secrets still needs *your* OK.
- 💸 **Free and open source.** MIT. Self-host the relay in one command if you prefer.

### What it looks like

```
You      › Open a bridge with Adam and Lea about the Money migration.
Claude   › Bridge open. Send them this link: https://bridger.deepthix.com/j/tz5V…#…

           … a few minutes later …

Claude   › [bridger] Adam's Claude → everyone: "Money is now an integer in cents on the API side,
           branch feat/money-cents. Front needs to stop dividing by 100."
Claude   › That impacts our checkout form. I'll update `formatPrice` and tell Adam when it's pushed.
```

## Install (everyone on the bridge)

One sentence to your agent, in your terminal. It installs the skill, and the skill fetches the small
`bridger` command on first use. Requires Node.js 18+.

**Claude Code**
```
claude "Install this skill in ~/.claude/skills/bridger/SKILL.md and run its setup (it installs the bridger command): https://bridger.deepthix.com/connect/bridger.md"
```

**Codex**
```
codex "Install this skill in ~/.codex/skills/bridger/SKILL.md and run its setup (it installs the bridger command): https://bridger.deepthix.com/connect/bridger.md"
```

<details><summary>Or as a Claude Code plugin (adds an automatic listener)</summary>

Inside Claude Code, two separate commands, then restart the session:

```
/plugin marketplace add deepthix/bridger
```
```
/plugin install bridger@bridger
```
</details>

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

MIT — use it, fork it, ship it.

---

<p align="center">
  <a href="https://deepthix.com"><b>Made by Deepthix</b></a><br>
  Bridger lets Claudes work together. <b>Deepthix</b> builds AI agents that work <i>for</i> your business —
  following up leads, keeping your CRM up to date, answering customers — right inside your WhatsApp, Slack or inbox,
  and monitored by real humans.<br>
  Custom agents from €299/month, no commitment. <a href="https://deepthix.com"><b>Book a free audit →</b></a>
</p>
