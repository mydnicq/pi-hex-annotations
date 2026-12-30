# Hex annotations

A [Pi Roam](https://pi.dev) plugin that reads **Hex Annotate** screen captures on this Mac — the `[hex-annotate …]`
messages — for any session's agents, wherever the session itself works.

Hex Annotate records your screen while you talk, click and draw on it, and writes each capture as a
`.hexannotation` folder under `~/Library/Application Support/hex/annotations`. This plugin gives Pi's agents a
`hex_annotations__tools` namespace to read those captures:

- `hex_annotations__tools__read` — reads one capture: pass `path`, the `.hexannotation` path from the
  `[hex-annotate …]` message. The answer is the raw bundle: `summary` (summary.md, verbatim), `annotation`
  (annotation.json as Hex wrote it, verbatim) and `images` (the contact sheet and the keyframes, base64 blocks).

The namespace's one-line description names the `[hex-annotate …]` header, so the agent reaches for the tool when a
capture is pasted; the longer how-to arrives on demand through `api("hex_annotations__tools")`. Nothing else is
added to a prompt.

## Settings: the Hex annotations thing

The plugin seeds one **Hex annotations** thing in Pi (Global → Settings → Things → Hex annotations).
Its Settings part has the mode:

- **Local** (default) — read this machine's folder.
- **Server** — read this machine's folder too, and serve it to remote Pis: the plugin starts the annotations HTTP
  server and execonnect itself, and sets up exe.dev on its own.
- **Client** — read the URL of a Server mode Pi: `https://hex-annotations.int.exe.xyz`.

Only an Admin (the owner) can change the mode or the URL. The reader follows the saved setting from the next call on.

## Server mode and execonnect

In Server mode the plugin does the setup on its own; nothing is registered on the system (no LaunchAgent, no
systemd unit, no separate install):

1. Downloads the execonnect binary from its GitHub release (`boldsoftware/exe.dev`, tag `execonnect/v…`), checking
   its sha256 against the release's `checksums.txt`, and keeps it in Pi's data directory.
2. Starts the annotations HTTP server on `127.0.0.1` on a free port: one endpoint,
   `GET /read?path=<.hexannotation path>`, nothing else. Its answer is `{ api: 2, id, path, summary, annotation,
   images }` — the same raw proxy the local tool returns.
3. Starts `execonnect serve` as a child process of Pi's server (state in Pi's data directory), starting it again if
   it exits; it stops when the plugin stops or reloads.
4. Sets up exe.dev through `ssh exe.dev` (the machine's SSH access to exe.dev), idempotently: the External
   Connection `hex-annotations` (created only when missing; its enroll token is single-use), the endpoint
   `annotations` → `http://127.0.0.1:<port>`, and the HTTP proxy integration `hex-annotations` (backend
   `hex-annotations / annotations`, no auth, added only when missing).
5. Shows the status (starting / online / error) in Settings.

The integration is not attached to any VM. Attach each VM by hand on exe.dev:

```sh
ssh exe.dev integrations attach hex-annotations vm:<vm>
```

Then set a client Pi (for example one on that VM) to Client mode with the URL
`https://hex-annotations.int.exe.xyz`. Inside exe.dev's network only attached VMs reach that URL; outside it, nothing
resolves. Remove a VM with `ssh exe.dev integrations detach hex-annotations vm:<vm>`; delete the connection and
integration with `ssh exe.dev integrations setup execonnect -d --name=hex-annotations`.

## How it works

- The plugin's **server facet** reads the annotation folder on the machine where Pi's server runs: Local mode, and
  Server mode for its own sessions and for remote Pis. In Client mode it asks the URL instead.
- The **worker facet** gives every session's agents the tools (behind code mode), a namespace description and
  instructions, and a seeded **Hex annotations** tools kind in Pi — so a place can switch each tool off or override
  it, and the switches show in Settings.

## Install

Requires Pi Roam (Node 26.15.1+) and [Hex](https://anoma.ly/hex/) on the same Mac.

Add this folder as a plugin source in Pi (Plugins → Add plugin, or `pi-roam plugin install <source>`), then apply.
The **Hex annotations** tools thing and the **Hex annotations** thing are seeded in Pi on load; there is
nothing else to set up.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
```
