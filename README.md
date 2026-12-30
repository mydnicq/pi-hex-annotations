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
- The **Hex annotations source** thing (seeded in Pi; Global → Settings → Things → Hex annotations source) holds
  the annotations URL. Empty: read this machine's folder. A URL: an annotations server (`serve.ts` behind
  execonnect) — the reader calls `/list` and `/read` there instead.
- `HEX_ANNOTATIONS_DIR` overrides the annotations folder (used by the tests); `HEX_ANNOTATIONS_URL` is the URL
  to use while the source thing's URL is empty.

## Settings: the annotations URL

The plugin seeds a **Hex annotations source** thing in Pi (one, fixed there). Open Global → Settings → Things →
**Hex annotations source** and type the URL — for example `https://hex-annotations.int.exe.xyz`, the execonnect
endpoint from the next section. Leave it empty to read this machine's folder again. The reader follows the saved
URL from the next call on, with no restart. Changing it is Admin's; reading it is Viewer's.

The URL in effect: the source thing's URL when set, else `HEX_ANNOTATIONS_URL`, else none (this machine's folder).
The source thing takes http or https URLs with a host and no path; anything else is refused with a message.

## Install

Requires Pi Roam (Node 26.15.1+) and [Hex](https://anoma.ly/hex/) on the same Mac.

Add this folder as a plugin source in Pi (Plugins → Add plugin, or `pi-roam plugin install <folder>`), then apply.
The **Hex annotations** tools thing is seeded in Pi on load; there is nothing else to set up.

## Remote Pi (execonnect)

A Pi on another machine (for example an exe.dev VM) cannot see this Mac's folder. For that case, serve the
annotations to it through an [exe.dev External Connection](https://exe.dev/docs/integrations-external-connections)
(`execonnect`):

```
Remote Pi on the VM ──► https://<name>.int.exe.xyz ──► exe.dev ══ tunnel ══► execonnect on the Mac ──► serve.ts (127.0.0.1:8787) ──► annotations folder
```

1. On the Mac, make a token and start the loopback server (`serve.ts`). It answers `/list` and `/read` and nothing
   else, and only with `Authorization: Bearer $HEX_ANNOTATIONS_TOKEN`.

   ```sh
   export HEX_ANNOTATIONS_TOKEN="$(openssl rand -hex 32)"
   node serve.ts          # http://127.0.0.1:8787 (HEX_ANNOTATIONS_PORT overrides)
   ```

2. On the Mac, install and start execonnect, and create the External Connection:

   ```sh
   curl -fsSL https://exe.dev/execonnect/install.sh | sh
   execonnect serve       # in another terminal; or a launchd agent
   ssh exe.dev integrations setup execonnect --name=hex-annotations   # prints: execonnect enroll ect_…
   execonnect enroll ect_…
   execonnect endpoint add annotations http://127.0.0.1:8787
   ```

3. On exe.dev, make the HTTP proxy integration that injects the token — exe.dev stores it, the VM never sees it —
   and attach it to the remote Pi's VM:

   ```sh
   ssh exe.dev integrations add http-proxy --name=hex-annotations \
     --external-connection=hex-annotations --endpoint=annotations \
     --bearer "$HEX_ANNOTATIONS_TOKEN" --attach=vm:<vm>
   ```

4. On the remote Pi, install this plugin from git:

   ```sh
   pi-roam plugin install https://github.com/mydnicq/pi-hex-annotations --yes
   ```

5. In the remote Pi's page, open Global → Settings → Things → **Hex annotations source** and enter the URL (or set
   `HEX_ANNOTATIONS_URL=https://hex-annotations.int.exe.xyz` for the Pi server's process before starting it).

With the URL set, the reader calls it instead of this Mac's folder (`/list` and `/read`).
Without it, nothing changes: local mode.

Teardown: `ssh exe.dev integrations setup execonnect -d --name=hex-annotations` removes the connection and the
integration it backs; `pi-roam plugin remove <source>` removes the plugin from the remote Pi.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
