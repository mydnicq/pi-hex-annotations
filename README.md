# Hex annotations

A [Pi Roam](https://pi.dev) plugin that reads **Hex Annotate** screen captures on the Mac where Pi runs — the
`[hex-annotate …]` messages — for any session's agents, wherever the session itself works.

Hex Annotate records your screen while you talk, click and draw on it, and writes each capture as a
`.hexannotation` folder under `~/Library/Application Support/hex/annotations`. This plugin gives Pi's agents a
`hex_annotations__tools` namespace to read those captures:

- `hex_annotations__tools__read` — reads one capture by the `.hexannotation` path from the `[hex-annotate …]`
  message, its id, or `latest`: the summary, the marks, the keyframes, and the images (the contact sheet by default;
  `frames: [1, 3]` adds those full-resolution keyframes).
- `hex_annotations__tools__list` — lists the newest captures.

The namespace's one-line description names the `[hex-annotate …]` header, so the agent reaches for the tool when a
capture is pasted; the longer how-to arrives on demand through `api("hex_annotations__tools")`. Nothing else is
added to a prompt.

## How it works

- The plugin's **server facet** reads the annotation folder on the Mac where Pi runs. Nothing runs between calls:
  no process, no watcher, no writes. A session whose own machine is elsewhere (for example a dev VM) still reads the
  captures through this server side.
- The **worker facet** gives every session's agents the tools (behind code mode), a namespace description and
  instructions, and a seeded **Hex annotations** tools kind in Pi — so a place can switch each tool off or override
  it, and the switches show in Settings.
- `HEX_ANNOTATIONS_DIR` overrides the annotations folder (used by the tests).

## Install

Requires Pi Roam (Node 26.15.1+) and [Hex](https://anoma.ly/hex/) on the same Mac.

Add this folder as a plugin source in Pi (Plugins → Add plugin, or `pi-roam plugin install <folder>`), then apply.
The **Hex annotations** tools thing is seeded in Pi on load; there is nothing else to set up.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
