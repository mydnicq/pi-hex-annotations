// The Hex annotations tools on a session's worker: `hex_annotations__tools__read` and `hex_annotations__tools__list`,
// behind code mode in the namespace `hex_annotations__tools`, each while its switch is on; the kind's own make, config
// and switch tools stay in its namespace. `read` is how a `[hex-annotate …]` message reaches the annotation on this
// Mac: the session may work on another machine, where the folders are not.

import { arr, defineFacet, described, int, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { HEX_SWITCHES, HexToolsKind } from "./contract.ts";
import { HexAnnotations, HexList, HexRead } from "./own.ts";
import { HEX_LIST, HEX_READ } from "./tool-names.ts";

/** The namespace's one line in every request's `codemode` section. */
export const HEX_DESCRIPTION =
	"Hex annotations: screen captures Hex recorded on this Mac (the [hex-annotate …] messages).";

/** The how-to behind `api("hex_annotations__tools")`: what every tool of the namespace needs. */
export const HEX_INSTRUCTIONS =
	"A message whose header is [hex-annotate <duration> · <app> “<title>” · <path>.hexannotation] (or that names a " +
	".hexannotation path) is a Hex Annotate capture on this Mac, read from the path it names. Read the path (or its " +
	'id, or "latest") with tools.hex_annotations__tools__read: the answer has summary (summary.md), the marks, and ' +
	'images ({ type: "image", data, mimeType } blocks) — call image(block) for each to look at them; pass ' +
	"frames: [N] to add the full-resolution keyframe of #N. The summary's #N numbers are the keyframe numbers; look " +
	"at the images before changing anything. tools.hex_annotations__tools__list lists the newest captures.";

export default defineFacet((_host, self) => {
	switchedTools(self, HexToolsKind, [readTool(), listTool()]);
	switchesTools(self, HexToolsKind, {
		description: HEX_DESCRIPTION,
		instructions: HEX_INSTRUCTIONS,
		names: HEX_SWITCHES,
		seed: "Hex annotations",
	});
});

/** `read`: one annotation — its summary, marks and images (the contact sheet, and the frames asked for). */
function readTool() {
	return defineTool({
		name: HEX_READ,
		description:
			"Reads one Hex annotation captured on this Mac (a message with a [hex-annotate …] header or a " +
			'.hexannotation path). `annotation` is the path from the message, its id, or "latest" (default). ' +
			"Answers `{ id, path, summary, app, windowTitle, said, marks, keyframes, images }`: images are base64 " +
			"image blocks — the contact sheet by default, and `frames: [1, 2]` adds those full-resolution keyframes. " +
			"Call `image(block)` on each to see it.",
		parameters: obj({
			annotation: opt(
				described(
					str({ min: 1, max: 1000 }),
					'The .hexannotation path from the message, its id, or "latest" (default).',
				),
			),
			frames: opt(
				described(
					arr(int({ min: 1, max: 1000 })),
					"Keyframe numbers (the #N in the summary) to include as full-resolution images.",
				),
			),
		}),
		structuredOutputSchema: HexRead,
		replay: "safe",
		execute: async ({ annotation, frames }, _api, context) =>
			answered(
				await chord(
					async (ctx) =>
						(await ctx.get(HexAnnotations, {})).read(
							{
								annotation: annotation ?? "latest",
								...(frames === undefined ? {} : { frames: [...frames] }),
							},
							ctx,
						),
					context,
				),
			),
	});
}

/** `list`: the newest Hex annotations on this Mac. */
function listTool() {
	return defineTool({
		name: HEX_LIST,
		description:
			"Lists the newest Hex annotations captured on this Mac, newest first. Answers " +
			"`{ annotations: [{ id, path, createdAtMs, durationMs, app, windowTitle, said, words }] }`. " +
			"`limit` defaults to 10.",
		parameters: obj({
			limit: opt(described(int({ min: 1, max: 100 }), "How many to list (1 to 100, default 10).")),
		}),
		structuredOutputSchema: HexList,
		replay: "safe",
		execute: async ({ limit }, _api, context) =>
			answered(
				await chord(async (ctx) => (await ctx.get(HexAnnotations, {})).list({ limit: limit ?? 10 }, ctx), context),
			),
	});
}
