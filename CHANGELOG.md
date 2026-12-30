# Changelog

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
