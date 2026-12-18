# dsh-ark-lore

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-ark-lore"><img alt="npm" src="https://img.shields.io/npm/v/dsh-ark-lore?logo=npm&color=cb3837"></a>
  <a href="https://github.com/shengsheng778/dsh-ark-lore/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/shengsheng778/dsh-ark-lore/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-6f42c1">
  <a href="https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore"><img alt="dsh-ark-lore MCP server on Glama" src="https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore/badges/score.svg"></a>
  <a href="https://mcprush.com/to/arknights-lore-mcp?ref=badge"><img alt="Arknights Lore MCP on mcprush" src="https://mcprush.com/badge/arknights-lore-mcp/score.svg"></a>
</p>

**Give your AI real Arknights knowledge: operator records, story scripts and an in-world Terra-calendar timeline, looked up on demand instead of stuffed into the prompt.**

A DeepSeek Harness (DSH) plugin that also runs as an MCP server, so Claude, Cursor, Cherry Studio and other MCP clients can use it too.

<p align="center"><img src="screenshots/demo.svg" alt="Demo: asked how Reunion relates to Lungmen, the AI calls ark_find, ark_timeline and ark_read before answering in Terra-calendar order (UI text in Chinese)" width="760"></p>

## Install in one line

| Where | Command |
| --- | --- |
| DSH (web profile) | `dsh plugin --profile web add dsh-ark-lore` |
| Claude Code | `claude mcp add ark-lore -- npx -y dsh-ark-lore` |
| Claude Desktop / Cursor / Cherry Studio | add `"ark-lore": { "command": "npx", "args": ["-y", "dsh-ark-lore"] }` to your MCP config |

Then ask the AI to run `ark_web action=fetch_text` once to download story and record text to your own machine. The data is in Chinese.

## At a glance

- **On demand, not in context**: only seven tool definitions stay loaded (about 3-4k tokens); each lookup returns a few hundred to about a thousand characters, with a hard cap.
- **511 entities, 617 events**: nations, cities, organizations, people and concepts; events from 1002 to 1099, ordered by the Terra calendar.
- **Stories and records**: an index of 2,326 story segments (main story, operator records, events, roguelike) and 3,658 record entries for 441 operators. Searchable by title, chapter or alias; the text itself is downloaded after install, not bundled.
- **70 community memes**, kept apart from canon and out of the timeline.
- **PRTS fallback**: `ark_web` searches and reads PRTS, saves verified corrections locally, and can sync new game stories.
- **Multilingual side-by-side**: `ark_lang` lines up voice lines, operator records, skills and story passages across CN Simplified Chinese, Global English, Japanese and Korean, and lists each operator's voice languages and voice actors, including the 24 Chinese regional-dialect dubs.
- **New-event tracking**: `ark_web action=updates` checks the game data version, pulls new stories in, and writes a digest of new events, operators and enemies. Turn on `autoUpdate`, or schedule `ark-lore-update` daily.
- **Data apart from code**: plain JSON/Markdown, with a data linter and tests.
- **Timeline viewer**: one command builds a single-file HTML timeline you can filter by year and faction.

![Timeline viewer](screenshots/timeline.png)

## Other ways to install DSH

From a local tarball (run `npm pack` in the plugin folder first):

```sh
dsh plugin add /absolute/path/dsh-ark-lore-1.1.1.tgz
```

On the desktop app, use Plugins → Add plugin → Local folder / Local .tgz instead; the `desktop` profile is managed by the app.

## Use it outside DSH (MCP)

Any MCP client works: Claude Desktop, Claude Code, Cursor, Cherry Studio and others. Same seven tools; usage rules are sent as server instructions. Needs Node 20+.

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

### Try it on Glama

The server is listed on [Glama](https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore): browse the seven tools, check the quality score, or test it online with [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## Without an AI client

Node 20+ is enough.

```bash
npx -p dsh-ark-lore ark-lore Lungmen          # search (default command)
npx -p dsh-ark-lore ark-lore read longmen full
npx -p dsh-ark-lore ark-lore fetch            # download story/record text to your machine
npx -p dsh-ark-lore ark-lore web              # build a single-file web viewer (./ark-lore-web)
npx -p dsh-ark-lore ark-lore export           # export entities/events/memes/story index as JSON, CSV, JSONL
npx -p dsh-ark-lore ark-lore persona Exusiai  # role-play persona card (Markdown, --format prompt, or --format tavern for chara_card_v2)
npx -p dsh-ark-lore ark-lore quiz             # lore quiz: whose line is it, whose file, which Terra year, which nation
npx -p dsh-ark-lore ark-lore daily            # "file of the day" text for group chats, --format xhs, --out for 1080x1440 SVG cards
```

Online web viewer, mirror for mainland China (Hong Kong server, no game text): <https://189.105.66.141:8444/ark/>

`persona`, the line/file quiz questions and the game-text kinds of `daily` quote downloaded game text and are generated on your machine only. The web viewer has the same three under **Play**. In an AI client, `ark_read <operator> view=persona` returns the role-play card.

`web` and `export` leave out game text unless you pass `--with-text`; those copies are for personal use only. As a library: `import { createArkLore } from 'dsh-ark-lore'`, see [docs/API.md](docs/API.md) (Chinese) and `index.d.ts`.

## Config

All optional:

- `dataDir`: use another data directory instead of the bundled `数据/`.
- `stateDir`: where corrections, learned memes, synced stories and downloaded text are saved. Defaults to `~/.dsh/ark-lore`, outside the plugin, so updates don't wipe it. Files left in `数据/` by older versions are copied there on first start.
- `autoUpdate`: `true` checks for game updates in the background at startup, at most once every `autoUpdateHours` (default 20). Off by default. For MCP use `--auto-update` or `ARK_LORE_AUTO_UPDATE=1`.

`ark_web`, `ark_lang` (first use per server) and the text download need network access to prts.wiki and fastly.jsdelivr.net (falls back to raw.githubusercontent.com); everything else works offline.

## Tools

- `ark_find` — find an entity, event, meme, story, or enemy by name or fuzzy phrase; `kind=line` searches the exact wording of story lines and operator voice lines (optional `speaker`)
- `ark_read` — read a card, operator record, story, or enemy; `summary`, `full`, `context`, `records`, `skills` (trait, talents, potentials, skills at level 7 and mastery 3, modules), `voice`; pass `<story id>#<line>` to read around a line
- `ark_timeline` — browse events by Terra year, around an event, or by faction
- `ark_relations` — relationship graph: membership, origin, shared events, story co-appearance and mentions, each with its source; `with=` for two characters
- `ark_compare` — cross-source comparison for lore research: what cards, timeline, operator files, story lines and voice lines say about one character or keyword, with inconsistency and foreshadowing hints
- `ark_lang` — multilingual side-by-side (zh/en/ja/ko, plus Chinese dialect voice lines); `view=cv` for voice languages and actors. Other servers' text is downloaded on first use. Traditional Chinese (TW server) has no public data source and is not supported.
- `ark_web` — search/read PRTS, apply corrections, learn a new meme, download story, record, skill, voice and enemy data (`fetch_text`, `refresh=true` to re-download skills/voice/enemies), sync new game stories, or check for a game update and write a digest of what is new (`updates`)

## Feedback

Open an issue on GitHub: [shengsheng778/dsh-ark-lore/issues](https://github.com/shengsheng778/dsh-ark-lore/issues). Test builds, bug reports, and data corrections go there.
