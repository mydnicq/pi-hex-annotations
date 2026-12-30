# Changelog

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
