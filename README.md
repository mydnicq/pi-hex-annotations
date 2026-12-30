# Hex annotations

A [Pi Roam](https://pi.dev) plugin that reads **Hex Annotate** screen captures — the `[hex-annotate …]` messages — for
any session's agents, wherever the session itself works.

## What is Hex?

[**Hex**](https://anoma.ly/hex/) (Hex Annotate) is an app you can install on any computer. It records your screen
while you talk, click and draw on it, and writes each capture as a `.hexannotation` folder under Hex's annotations
folder (`~/Library/Application Support/hex/annotations` on macOS) on the machine where Hex runs: `summary.md`,
`annotation.json`, a contact sheet, keyframes.

This plugin gives Pi's agents one tool, `hex_annotations__tools__read`, behind the `hex_annotations__tools`
namespace:

- Pass `path`: the `.hexannotation` path from the `[hex-annotate …]` message.
- The answer is the raw bundle: `{ id, path, summary, annotation, images }`. `summary` is `summary.md` verbatim;
  `annotation` is `annotation.json` as Hex wrote it (verbatim); `images` are base64 image blocks — the contact sheet
  and the keyframes. Nothing inside `annotation.json` is renamed or normalised, so a change on Hex's side arrives as
  it is.

The namespace's one-line description names the `[hex-annotate …]` header, so the agent reaches for the tool when a
capture is pasted; the longer how-to arrives on demand through `api("hex_annotations__tools")`. Nothing else is
added to a prompt.

## Settings: the Hex annotations thing

The plugin seeds one **Hex annotations** thing in Pi (Global → Settings → Things → Hex annotations). Its Settings part
has the mode:

- **Local** (default) — read this machine's folder.
- **Server** — read this machine's folder too, and serve it to remote Pis: the plugin starts the annotations HTTP
  server and execonnect itself, and sets up exe.dev on its own.
- **Client** — read the URL of a Server mode Pi: `https://hex-annotations-<host>.int.exe.xyz`.

Only an Admin (the owner) can change the mode or the URL. The reader follows the saved setting from the next call on.

## Server mode and execonnect

![Server mode topology: the Client mode Pi calls the exe.dev integration; exe.dev injects the bearer token; the execonnect tunnel reaches the Server mode Pi's loopback HTTP server; the reader answers summary.md, annotation.json and the images](docs/topology.svg)

In Server mode the plugin does the setup on its own; nothing is registered on the system (no LaunchAgent, no systemd
unit, no separate install):

1. Downloads the pinned execonnect release (`boldsoftware/exe.dev`, tag `execonnect/v…`) for this machine, checking
   its sha256 against the value pinned in `execonnect.ts` — also for the cached binary at every start — and keeps it
   in Pi's data directory.
2. Makes a bearer token once (32 random bytes, `0600` in Pi's data directory) and starts the annotations HTTP server
   on `127.0.0.1` on a free port: one endpoint, `GET /read?path=<.hexannotation path>`, with
   `Authorization: Bearer <token>` required.
3. Starts `execonnect serve` as a child process of Pi's server (state in Pi's data directory), starting it again if it
   exits (backoff 3 s → 60 s, at most 8 quick restarts in a row); it stops when the plugin stops or reloads.
4. Sets up exe.dev through `ssh exe.dev` (the machine's SSH access to exe.dev), idempotently: the External Connection
   and HTTP proxy integration `hex-annotations-<host>` (this machine's name, a DNS label from the host name; created
   only when missing; its enroll token is single-use, passed over stdin), the endpoint `annotations` →
   `http://127.0.0.1:<port>`, and the HTTP proxy integration with `--bearer <token>` so exe.dev injects the header
   (the VM never sees the token).
5. Shows the status (starting / online / error), the URL client Pis use, and the attach command in Settings.

The integration is not attached to any VM. Attach each VM by hand on exe.dev:

```sh
ssh exe.dev integrations attach hex-annotations-<host> vm:<vm>
```

Then set a client Pi (for example one on that VM) to Client mode with the URL
`https://hex-annotations-<host>.int.exe.xyz`. Outside exe.dev nothing resolves. Remove a VM with
`ssh exe.dev integrations detach hex-annotations-<host> vm:<vm>`.

Leaving Server mode stops the HTTP server and the execonnect child; what was set up on exe.dev stays. To remove it:

```sh
ssh exe.dev integrations setup execonnect -d --name=hex-annotations-<host>
```

That deletes the External Connection and the integrations it backs (including the attachment list).

## Security

- **What Server mode exposes:** the captures in the annotations folder (screen images, transcript, `annotation.json`)
  to whoever can reach the loopback server with the bearer token.
- **The HTTP server** listens on `127.0.0.1` only and needs `Authorization: Bearer <token>` for every request
  (`timingSafeEqual`). The token is a random 32-byte value in Pi's data directory (`hex-annotations/token`, mode
  `0600`).
- **The HTTP proxy integration** is created with `--bearer`, so exe.dev adds the header; the VM never sees the token.
  Only VMs the integration is attached to reach the URL; unattached VMs get 403; from outside exe.dev it does not
  resolve.
- **Path safety:** `resolveBundle` accepts only a `.hexannotation` folder directly inside the annotations folder
  (real path, after following links). Images are read with `realpath`, must be inside the bundle, have an image
  extension and be at most 20 MB.
- **The tool is available to every session of this Pi** (as other seeded tool kinds are). On a Pi with several
  members, switch **Hex annotations** off at places where other people's sessions should not read the owner's captures.
- **The execonnect binary** is pinned (version and sha256 in `execonnect.ts`); the cached copy is checked on every
  start.
- **Errors** name no paths on the server; the answer's `path` is relative to the annotations folder; the Settings
  status shows a short message (the full text goes to the Pi log).
- **Client mode** accepts answers up to 64 MB, keeps only image mime types, and allows `http://` only for loopback
  (`https://` otherwise).

## Requirements

- Pi Roam (Node 26.15.1+).
- **Local** and **Server** modes need [Hex](https://anoma.ly/hex/) installed on the same machine as Pi.
- **Client** mode works on any Pi: it only calls a Server mode Pi's URL.
- Server mode runs `ssh exe.dev` as the user running Pi (your own exe.dev SSH access).

## Install

Add this repo as a plugin source in Pi (Plugins → Add plugin, or `pi-roam plugin install
https://github.com/mydnicq/pi-hex-annotations --yes`), then apply. The **Hex annotations** tools thing and the **Hex
annotations** thing are seeded in Pi on load; there is nothing else to set up.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
```

## License

MIT — see [LICENSE](LICENSE).
