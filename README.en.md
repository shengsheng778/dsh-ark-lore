# dsh-ark-lore

Arknights lore memory for DeepSeek Harness. Faction files, alias routing, an in-world timeline, operator records, community memes, a full story archive, and on-demand PRTS lookup.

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
dsh plugin add /absolute/path/dsh-ark-lore-0.11.4.tgz
```

On the desktop app, use Plugins → Add plugin → Local folder / Local .tgz instead; the `desktop` profile is managed by the app.

## Config

Both optional:

- `dataDir`: use another data directory instead of the bundled `数据/`.
- `stateDir`: where corrections, learned memes, synced stories and downloaded text are saved. Defaults to `~/.dsh/ark-lore`, outside the plugin, so updates don't wipe it. Files left in `数据/` by older versions are copied there on first start.

`ark_web` and the text download need network access to prts.wiki and fastly.jsdelivr.net (falls back to raw.githubusercontent.com); everything else works offline.

## Tools

- `ark_find` — find an entity, event, meme, or story by name or fuzzy phrase
- `ark_read` — read a card, operator record, or story; `summary`, `full`, `context`, `records`
- `ark_timeline` — browse events by Terra year, around an event, or by faction
- `ark_web` — search/read PRTS, apply corrections, learn a new meme, download story/record text (`fetch_text`), or sync new game stories

## Feedback

Open an issue on GitHub: [shengsheng778/dsh-ark-lore/issues](https://github.com/shengsheng778/dsh-ark-lore/issues). Test builds, bug reports, and data corrections go there.
