// What the Hex annotations plugin's own facets share: the shapes of its answers and the `HexAnnotations`
// remote the agents' tools call. Not in a contract: only the plugin's own worker facet holds it.

import { arr, int, lit, method, obj, opt, Server, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { hexAnnotationsPlugin } from "./plugin.ts";

/** A base64 image block, as code mode's `image()` takes it. */
export const HexImage = obj({
	type: lit("image"),
	name: str(),
	mimeType: str(),
	data: str(),
});
export type HexImage = Static<typeof HexImage>;

/** One mark the person drew: what it is, where on the frame, and when. */
export const HexMark = obj({
	id: str(),
	description: str(),
	shape: str(),
	frame: str(),
	t0: int(),
	t1: int(),
});
export type HexMark = Static<typeof HexMark>;

/** One keyframe of the capture: its file, time, and what the summary says for it. */
export const HexKeyframe = obj({
	index: int(),
	file: str(),
	t: int(),
	reason: str(),
	event: str(),
	said: str(),
	markId: opt(str()),
});
export type HexKeyframe = Static<typeof HexKeyframe>;

/** What `read` answers for one annotation. */
export const HexRead = obj({
	id: str(),
	path: str(),
	createdAtMs: int(),
	durationMs: int(),
	app: str(),
	windowTitle: str(),
	summary: str(),
	said: str(),
	marks: arr(HexMark),
	keyframes: arr(HexKeyframe),
	images: arr(HexImage),
});
export type HexRead = Static<typeof HexRead>;

/** One row of `list`. */
export const HexListRow = obj({
	id: str(),
	path: str(),
	createdAtMs: int(),
	durationMs: int(),
	app: str(),
	windowTitle: str(),
	said: str(),
	words: int(),
});
export type HexListRow = Static<typeof HexListRow>;

/** What `list` answers. */
export const HexList = obj({ annotations: arr(HexListRow) });
export type HexList = Static<typeof HexList>;

/**
 * The Hex annotations on this Mac, for a session's agents (held by session workers only, admitted with their
 * session): `read` answers one annotation, `list` the newest captures.
 */
export const HexAnnotations = hexAnnotationsPlugin.remote("annotations", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		read: method(
			obj({
				annotation: opt(str({ min: 1, max: 1000 })),
				frames: opt(arr(int({ min: 1, max: 1000 }))),
			}),
			HexRead,
		),
		list: method(obj({ limit: opt(int({ min: 1, max: 100 })) }), HexList),
	},
});
