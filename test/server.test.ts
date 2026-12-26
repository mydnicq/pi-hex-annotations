// The plugin through a real worker: the codemode section lists the namespace, the faux model's script
// calls the namespaced read/list tools through the server's HexAnnotations remote, and the answer comes back with
// the summary and images.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const ID = "1798306866931-7161399b98c25be0033db92b1a0b9a22";
/** One white 1×1 PNG: image() checks the signature, so the fixture's images are real PNG bytes. */
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
	"base64",
);

let dir = "";
let previous: string | undefined;
let t: TestServer;
let h: TestHarness;

before(async () => {
	dir = await mkdtemp(path.join(tmpdir(), "hex-annotations-harness-"));
	const bundle = path.join(dir, `${ID}.hexannotation`);
	await mkdir(path.join(bundle, "frames"), { recursive: true });
	await writeFile(
		path.join(bundle, "summary.md"),
		`[hex-annotate 0:05 · Brave Browser · ${bundle}]\n- #1 (0:03) “Remove this text here”\n`,
	);
	await writeFile(
		path.join(bundle, "annotation.json"),
		JSON.stringify({
			formatVersion: 1,
			annotation: {
				id: ID,
				createdAtMs: 1798306866931,
				durationMs: 5699,
				target: { mode: "display", app: "Brave Browser", windowTitle: "Maps · coMap" },
				transcript: { text: "Remove this text here", words: [] },
				marks: [
					{
						id: "m1",
						description: "circled region x 0.59–0.67, y 0.18–0.22",
						shape: "circle",
						frame: "frames/frame-01.png",
						t0: 2366,
						t1: 3926,
					},
				],
				keyframes: [
					{
						index: 1,
						file: "frames/frame-01.png",
						t: 3985,
						reason: "mark",
						event: "circled",
						said: "",
						markId: "m1",
					},
				],
				contactSheet: "contact-sheet.webp",
			},
		}),
	);
	await writeFile(path.join(bundle, "contact-sheet.webp"), PNG);
	await writeFile(path.join(bundle, "frames", "frame-01.png"), PNG);
	previous = process.env.HEX_ANNOTATIONS_DIR;
	process.env.HEX_ANNOTATIONS_DIR = dir;
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});

after(async () => {
	try {
		await h?.close(context);
	} finally {
		try {
			await t?.close(context);
		} finally {
			if (previous === undefined) delete process.env.HEX_ANNOTATIONS_DIR;
			else process.env.HEX_ANNOTATIONS_DIR = previous;
			await rm(dir, { recursive: true, force: true });
		}
	}
});

it("lists the namespace in the codemode section and reads the annotation by its path from the message", async () => {
	const code = [
		`const r = await tools.hex_annotations__tools__read({ annotation: ${JSON.stringify(path.join(dir, `${ID}.hexannotation`))} });`,
		"text(r.summary);",
		"for (const im of r.images) image(im);",
		"return { id: r.id, marks: r.marks.length, images: r.images.map((im) => im.name) };",
	].join("\n");
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Read it.")]),
	]);
	const done = await h.ask("What did the capture say?", context);
	assert.equal(done.status, "done");

	const codemode = h.sections().get("codemode") ?? "";
	assert.match(codemode, /hex_annotations__tools: Hex annotations/);
	assert.match(codemode, /\[hex-annotate …\]/);

	const result = h.results().find((row) => row.tool === "codemode");
	assert.ok(result !== undefined, "a codemode result");
	assert.equal(result.isError, false);
	assert.match(result.text, /Remove this text here/);
	assert.match(result.text, /contact-sheet\.webp/);
	assert.match(result.text, /"marks":1/);
});

it("lists the newest captures through the list tool", async () => {
	h.respond([
		fauxAssistantMessage(
			[fauxToolCall("codemode", { code: "return await tools.hex_annotations__tools__list({ limit: 1 });" })],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Listed.")]),
	]);
	const done = await h.ask("List my latest captures.", context);
	assert.equal(done.status, "done");
	const result = h.results().find((row) => row.tool === "codemode");
	assert.ok(result !== undefined, "a codemode result");
	assert.equal(result.isError, false);
	assert.match(result.text, new RegExp(ID));
});
