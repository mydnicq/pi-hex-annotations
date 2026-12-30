// What the Hex annotations plugin's own facets share: the shapes of its answers and the `HexAnnotations`
// remote the agents' tools call. Not in a contract: only the plugin's own worker facet holds it.

import {
	arr,
	type JsonValue,
	lit,
	method,
	obj,
	Server,
	SessionId,
	type Static,
	str,
	unsafe,
} from "@earendil-works/pi-roam/v1";
import { hexAnnotationsPlugin } from "./plugin.ts";

/** Any JSON value: annotation.json as Hex wrote it, untouched. */
const Json = unsafe<JsonValue>();

/** A base64 image block, as code mode's `image()` takes it. */
export const HexImage = obj({
	type: lit("image"),
	name: str(),
	mimeType: str(),
	data: str(),
});
export type HexImage = Static<typeof HexImage>;

/**
 * One annotation as the reader answers it: the raw proxy of the bundle — `summary` is summary.md verbatim,
 * `annotation` is annotation.json as Hex wrote it (parsed; `null` when the bundle has none), `images` the base64
 * image blocks: the contact sheet and the keyframes. Nothing inside `annotation` is renamed or normalised.
 */
export const HexRead = obj({
	id: str(),
	path: str(),
	summary: str(),
	annotation: Json,
	images: arr(HexImage),
});
export type HexRead = Static<typeof HexRead>;

/**
 * The Hex annotations on the machine where Hex runs, for a session's agents (held by session workers only, admitted with their
 * session): `read` answers one annotation — the raw proxy of its bundle.
 */
export const HexAnnotations = hexAnnotationsPlugin.remote("annotations", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		read: method(obj({ path: str({ min: 1, max: 1000 }) }), HexRead),
	},
});
