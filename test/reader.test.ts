// The reader on a temporary annotations folder: resolves ids, paths and "latest" inside it; reads the
// summary, marks and frames; refuses paths outside; lists newest first.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";
import { listAnnotations, readAnnotation, resolveBundle } from "../reader.ts";

const OLD = "1700000000000-aaaaaaaaaaaaaaaa";
const NEW = "1700000001000-bbbbbbbbbbbbbbbb";

let dir = "";
let fresh: string;

/** Writes one minimal annotation bundle under `root`; `said` is its transcript. */
async function bundle(root: string, id: string, said: string, app = "Brave Browser"): Promise<string> {
	const folder = path.join(root, `${id}.hexannotation`);
	await mkdir(path.join(folder, "frames"), { recursive: true });
	await writeFile(
		path.join(folder, "summary.md"),
		`[hex-annotate 0:05 · ${app} · ${folder}]\n- #1 (0:03) “${said}”\n`,
	);
	await writeFile(
		path.join(folder, "annotation.json"),
		JSON.stringify({
			formatVersion: 1,
			annotation: {
				id,
				createdAtMs: Number(id.split("-")[0]),
				durationMs: 5699,
				target: { mode: "display", app, windowTitle: "Maps · coMap" },
				transcript: { text: said, words: said.split(" ").map((word) => ({ t0: 0, t1: 1, text: word })) },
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
						event: "circled region x 0.59–0.67, y 0.18–0.22",
						said,
						markId: "m1",
					},
					{ index: 2, file: "frames/frame-02.png", t: 5000, reason: "scene", event: "scene changed", said: "" },
				],
				contactSheet: "contact-sheet.webp",
			},
		}),
	);
	await writeFile(path.join(folder, "contact-sheet.webp"), "contact-sheet-bytes");
	await writeFile(path.join(folder, "frames", "frame-01.png"), "frame-one-bytes");
	await writeFile(path.join(folder, "frames", "frame-02.png"), "frame-two-bytes");
	return folder;
}

before(async () => {
	dir = await mkdtemp(path.join(tmpdir(), "hex-annotations-test-"));
	await bundle(dir, OLD, "Old words");
	fresh = await bundle(dir, NEW, "Remove this text here");
});
after(() => rm(dir, { recursive: true, force: true }));

it("reads by id, path or latest; returns summary, marks, keyframes and the contact sheet", async () => {
	const fromId = await readAnnotation(NEW, [], dir);
	assert.equal(fromId.id, NEW);
	assert.equal(fromId.path, await realpath(fresh));
	assert.equal(fromId.app, "Brave Browser");
	assert.equal(fromId.said, "Remove this text here");
	assert.match(fromId.summary, /Remove this text here/);
	assert.equal(fromId.marks.length, 1);
	assert.equal(fromId.marks[0]?.description, "circled region x 0.59–0.67, y 0.18–0.22");
	assert.equal(fromId.keyframes.length, 2);
	assert.equal(fromId.keyframes[1]?.index, 2);
	assert.equal(fromId.images.length, 1);
	assert.equal(fromId.images[0]?.type, "image");
	assert.equal(fromId.images[0]?.name, "contact-sheet.webp");
	assert.equal(fromId.images[0]?.data, Buffer.from("contact-sheet-bytes").toString("base64"));

	assert.equal((await readAnnotation(fresh, [], dir)).id, NEW);
	assert.equal((await readAnnotation(`${NEW}.hexannotation`, [], dir)).id, NEW);
	assert.equal((await readAnnotation("latest", [], dir)).id, NEW);
	assert.equal((await readAnnotation(OLD, [], dir)).id, OLD);
});

it("adds the requested frames, full-resolution, by keyframe number", async () => {
	const read = await readAnnotation(NEW, [2, 1], dir);
	assert.deepEqual(
		read.images.map((image) => image.name),
		["contact-sheet.webp", "frames/frame-02.png", "frames/frame-01.png"],
	);
	assert.equal(read.images[1]?.mimeType, "image/png");
	assert.equal(read.images[1]?.data, Buffer.from("frame-two-bytes").toString("base64"));
});

it("lists the newest first and honours the limit", async () => {
	const all = await listAnnotations(10, dir);
	assert.deepEqual(
		all.annotations.map((row) => row.id),
		[NEW, OLD],
	);
	assert.equal(all.annotations[0]?.said, "Remove this text here");
	assert.equal(all.annotations[0]?.words, 4);
	const one = await listAnnotations(1, dir);
	assert.deepEqual(
		one.annotations.map((row) => row.id),
		[NEW],
	);
});

it("refuses a path outside the annotations folder and an unknown id, saying the fix", async () => {
	const outside = await mkdtemp(path.join(tmpdir(), "hex-annotations-outside-"));
	try {
		const other = await bundle(outside, NEW, "elsewhere");
		await assert.rejects(resolveBundle(other, dir), /outside the annotations folder/);
	} finally {
		await rm(outside, { recursive: true, force: true });
	}
	await assert.rejects(readAnnotation("no-such-capture", [], dir), /no annotation "no-such-capture"/);
});
