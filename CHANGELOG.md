# Changelog

## [0.7.0]

- Server mode names are `hex-annotations` again (no host-name suffix): the integration URL is
  `https://hex-annotations.int.exe.xyz`.

## [0.6.0]

- Security and portability review fixes: bearer token on the loopback server (`0600` file; exe.dev injects it with
  `--bearer`), execonnect pinned to one release with its sha256 checked on every start, per-machine exe.dev names
  (`hex-annotations-<host>`; the Client URL is `https://hex-annotations-<host>.int.exe.xyz`), generic errors and a
  relative `path`, symlink-safe image reads with an extension whitelist and a size cap, Client answer limits and
  `http://` only for loopback, restart backoff, `0700` data dirs, short status text (details to the log), a serial
  guard on Server mode start/stop.
- Texts say "the Mac where Hex runs" (Client mode may run on Linux). README: Security section, requirements, cleanup.
- LICENSE (MIT); `license` and `repository` in package.json.

## [0.5.0]

- The reader is a raw proxy: `read` answers `{ id, path, summary, annotation, images }` — summary.md verbatim,
  annotation.json verbatim (parsed) and the images (the contact sheet and the keyframes), base64. Nothing inside
  annotation.json is renamed or normalised.
- One HTTP endpoint: `GET /read?path=<.hexannotation path>` (`api: 2`). `/list` and its tool are gone; the
  tools kind has one switch (`read`).
- `read` takes one parameter: `path`, the `.hexannotation` path from the `[hex-annotate …]` message.

## [0.4.1]

- The source thing's title is "Hex annotations" (was "Hex annotations source").

## [0.4.0]

- Server mode: the plugin starts the annotations HTTP server itself (loopback, a free port), downloads the execonnect
  binary from its GitHub release (sha256-checked) into Pi's data dir, runs `execonnect serve` as a child process
  and sets up exe.dev on its own through `ssh exe.dev` (External Connection, enroll, endpoint, HTTP proxy
  integration; no auth, no attachment).
- Client mode: the reader calls the URL of a Server mode Pi. Local mode (the default) reads this machine's folder.
- The Hex annotations source thing: mode, URL and server status in Settings.
- `HEX_ANNOTATIONS_URL`, `HEX_ANNOTATIONS_DIR`, the standalone `serve.ts` process and the tests are gone.

## [0.3.0]

- The **Hex annotations source** thing: a Settings field for the annotations URL (empty: this machine's folder; a URL:
  an annotations server such as an execonnect endpoint). The reader follows it from the next call on; the URL in
  effect is the thing's URL, else `HEX_ANNOTATIONS_URL`, else local.

## [0.2.0]

- Remote Pi support: `serve.ts` serves `/list` and `/read` on loopback behind a bearer token, for an exe.dev
  External Connection (execonnect); `HEX_ANNOTATIONS_URL` makes the reader call that URL.
- `read` accepts `HEX_ANNOTATIONS_URL`'s server; local mode is unchanged.

## [0.1.0]

- First version: `read` and `list` for the Hex annotations captured on this Mac.
