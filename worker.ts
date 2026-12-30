// The Hex annotations tool on a session's worker: `hex_annotations__tools__read`, behind code mode in the namespace
// `hex_annotations__tools`, while its switch is on; the kind's own make, config and switch tools stay in its namespace.
// `read` is how a `[hex-annotate …]` message reaches the annotation on the machine where Hex runs: the session may work on another
// machine, where the folders are not.

import { defineFacet, described, obj, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { HEX_SWITCHES, HexToolsKind } from "./contract.ts";
import { HexAnnotations, HexRead } from "./own.ts";
import { HEX_READ } from "./tool-names.ts";

/** The namespace's one line in every request's `codemode` section. */
export const HEX_DESCRIPTION =
	"Hex annotations: screen captures Hex recorded on the machine where Hex runs (the [hex-annotate …] messages).";

/** The how-to behind `api("hex_annotations__tools")`: what the tool of the namespace needs. */
export const HEX_INSTRUCTIONS =
	"A message whose header is [hex-annotate <duration> · <app> “<title>” · <path>.hexannotation] is a Hex Annotate " +
	"capture on the machine where Hex runs. Read the path from the header with tools.hex_annotations__tools__read({ path }): the " +
	"answer is the raw bundle — summary (summary.md, verbatim), annotation (annotation.json as Hex wrote it: " +
	'transcript, marks, keyframes, autocrop, …) and images ({ type: "image", name, mimeType, data } blocks: the ' +
	"contact sheet and the keyframes) — call image(block) for each to look at them. The summary's #N numbers are the " +
	"keyframes; look at the images before changing anything.";

export default defineFacet((_host, self) => {
	switchedTools(self, HexToolsKind, [readTool()]);
	switchesTools(self, HexToolsKind, {
		description: HEX_DESCRIPTION,
		instructions: HEX_INSTRUCTIONS,
		names: HEX_SWITCHES,
		seed: "Hex annotations",
	});
});

/** `read`: one annotation — the raw proxy of its bundle (summary.md, annotation.json, the images). */
function readTool() {
	return defineTool({
		name: HEX_READ,
		description:
			"Reads one Hex annotation captured on the machine where Hex runs: the bundle at `path` — the .hexannotation path from the " +
			"[hex-annotate …] message. Answers the raw bundle: `{ id, path, summary, annotation, images }`. " +
			"`summary` is summary.md verbatim; `annotation` is annotation.json verbatim (transcript, marks, keyframes, " +
			"autocrop, …); `images` are base64 image blocks — the contact sheet and the keyframes. Call " +
			"`image(block)` on each to see it.",
		parameters: obj({
			path: described(str({ min: 1, max: 1000 }), "The .hexannotation path from the [hex-annotate …] message."),
		}),
		structuredOutputSchema: HexRead,
		replay: "safe",
		execute: async ({ path }, _api, context) =>
			answered(await chord(async (ctx) => (await ctx.get(HexAnnotations, {})).read({ path }, ctx), context)),
	});
}
