# dsh-ark-lore

Arknights lore memory for AI agents: a DeepSeek Harness plugin that also runs as an MCP server for Claude, Cursor and other MCP clients. Faction files, alias routing, an in-world timeline, operator records, community memes, a full story archive, and on-demand PRTS lookup.

## What is inside

- 503 entities, 607 events, 70 community memes
- An index of 423 operator records and 2,326 story segments (main story, operator records, events, roguelike endings/IF lines)

Story scripts and operator record text are not bundled. After installing, run `ark_web action=fetch_text` (or `node 脚本/fetch-text.mjs` in the plugin folder) once to download them from Kengxxiao/ArknightsGameData to your own machine.
- Terra-calendar timeline from 1002 to 1099

## Install

From GitHub:

```sh
dsh plugin add github:shengsheng778/dsh-ark-lore
```

From a local tarball (run `npm pack` in the plugin folder first):

```sh
dsh plugin add /absolute/path/dsh-ark-lore-1.0.0.tgz
```

On the desktop app, use Plugins → Add plugin → Local folder / Local .tgz instead; the `desktop` profile is managed by the app.

## Use it outside DSH (MCP)

Any MCP client works: Claude Desktop, Claude Code, Cursor, Cherry Studio and others. Same four tools; usage rules are sent as server instructions. Needs Node 20+.

Claude Desktop / Cursor (`claude_desktop_config.json` or `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "ark-lore": { "command": "npx", "args": ["-y", "dsh-ark-lore"] }
  }
}
```

Claude Code:

```sh
claude mcp add ark-lore -- npx -y dsh-ark-lore
```

Add `"--state", "/some/dir"` to `args` (or set `ARK_LORE_STATE`) to change where data is stored. Before reading stories, run `ark_web action=fetch_text` once, or `npx -p dsh-ark-lore ark-lore-fetch-text`.

## Config

Both optional:

- `dataDir`: use another data directory instead of the bundled `数据/`.
- `stateDir`: where corrections, learned memes, synced stories and downloaded text are saved. Defaults to `~/.dsh/ark-lore`, outside the plugin, so updates don't wipe it. Files left in `数据/` by older versions are copied there on first start.

`ark_web` and the text download need network access to prts.wiki and fastly.jsdelivr.net (falls back to raw.githubusercontent.com); everything else works offline.

## Tools

- `ark_find` — find an entity, event, meme, story, or enemy by name or fuzzy phrase; `kind=line` searches the exact wording of story lines and operator voice lines (optional `speaker`)
- `ark_read` — read a card, operator record, story, or enemy; `summary`, `full`, `context`, `records`, `skills` (trait, talents, potentials, skills at level 7 and mastery 3, modules), `voice`; pass `<story id>#<line>` to read around a line
- `ark_timeline` — browse events by Terra year, around an event, or by faction
- `ark_web` — search/read PRTS, apply corrections, learn a new meme, download story, record, skill, voice and enemy data (`fetch_text`, `refresh=true` to re-download skills/voice/enemies), or sync new game stories

## Feedback

Open an issue on GitHub: [shengsheng778/dsh-ark-lore/issues](https://github.com/shengsheng778/dsh-ark-lore/issues). Test builds, bug reports, and data corrections go there.
