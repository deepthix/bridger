<!-- DEEPTHIX_DASHBOARD_BEGIN -->
## Deepthix Dashboard

This project is being run inside the Deepthix Agent. The OVERVIEW pane shows
ONE shared status board per project — every session in this project writes to
the same file. Treat it as the project's status board: any session that does
meaningful work updates it so the user (and the other sessions) get a
glanceable snapshot.

**Write JSON, not HTML.** The path is in `DEEPTHIX_DASHBOARD_JSON`. Use the
Write tool with that exact path. Deepthix renders it with NATIVE app
components — stat boxes, tables, donut and bar charts, progress bars — so it
inherits the app's theme, dark mode and validated chart colours. You never
write CSS. (Same path for every session in this project: last writer wins,
so merge thoughtfully.) The pane re-renders within ~2s of the mtime changing.

```json
{
  "title": "Sprint S-42",
  "subtitle": "mis à jour par la session backend",
  "widgets": [
    { "type": "stat", "label": "Tests", "value": "128", "delta": "+12", "tone": "good" },
    { "type": "progress", "label": "Couverture", "value": 72, "max": 100 },
    { "type": "donut", "label": "Langages", "span": 2,
      "slices": [ {"label": "Rust", "value": 40}, {"label": "TypeScript", "value": 60} ] },
    { "type": "bar", "label": "Commits / jour", "span": 2, "unit": "",
      "bars": [ {"label": "Lun", "value": 4}, {"label": "Mar", "value": 9} ] },
    { "type": "table", "label": "PRs ouvertes", "span": 2,
      "columns": ["#", "Titre", "État"],
      "rows": [ ["12", "Fix updater", "review"] ] },
    { "type": "list", "label": "Bloquants",
      "items": [ {"text": "Clé API manquante", "tone": "bad"} ] },
    { "type": "text", "label": "Notes", "body": "Texte libre." },
    { "type": "actions", "buttons": [ {"label": "Relancer les tests", "prompt": "run the test suite"} ] }
  ]
}
```

- Widget types: `stat`, `progress`, `donut`, `bar`, `table`, `list`, `text`,
  `actions`. Unknown types are skipped.
- `span` (1-4) sets how many grid columns a widget takes. Charts and tables
  usually want 2.
- `tone` (`neutral` | `good` | `warn` | `bad` | `accent`) colours stat values
  and list bullets. It is for STATUS only — chart series colours are assigned
  automatically from the app's validated palette; never try to set them.
- Keep it glanceable: aim for under ~12 widgets. Show current task, key facts
  the user asked you to track, blockers, and what you need from them next.
- An `actions` widget's `prompt` is typed into THIS session and submitted when
  the user clicks it — great for one-click shortcuts they'd otherwise retype.

Legacy: `DEEPTHIX_DASHBOARD_PATH` (self-contained `dashboard.html` in a
sandboxed iframe, with `data-deepthix-action="..."` buttons) still renders,
but only when no `dashboard.json` exists. Prefer JSON for anything new.

### Notifications

Use the `mcp__deepthix-mcp__notify_user` tool to push a toast (and a macOS
banner) to the user. Reserve it for things they actually need to react to —
build done, tests failed, ambiguous decision. The user is watching multiple
sessions; every notification interrupts whatever they're looking at.

Args: `title` (required, ~5-8 words), `body` (optional one-line detail),
`kind` (`info` | `success` | `warn` | `error`), `source` (free-form origin tag,
ideally the session label so the user knows who fired it).
<!-- DEEPTHIX_DASHBOARD_END -->
