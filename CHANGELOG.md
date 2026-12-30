# Changelog

## [0.2.0]

- Remote Pi support: `serve.ts` serves `/list` and `/read` on loopback behind a bearer token, for an exe.dev
  External Connection (execonnect); `HEX_ANNOTATIONS_URL` makes the reader call that URL.
- `read` accepts `HEX_ANNOTATIONS_URL`'s server; local mode is unchanged.

## [0.1.0]

- First version: `read` and `list` for the Hex annotations captured on this Mac.
