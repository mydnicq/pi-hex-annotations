// The reader for Hex annotation bundles on this machine: the `.hexannotation` folders Hex Annotate writes under
// `~/Library/Application Support/hex/annotations`. Nothing here is long-running: each call reads the bundle it
// names and returns; nothing is written. `readRemote` and `listRemote` (Client mode) ask an annotations server —
// a Pi in Server mode, through execonnect — for the same answers.

import { readdir, readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { HexImage, HexKeyframe, HexList, HexListRow, HexMark, HexRead } from "./own.ts";

const SUFFIX = ".hexannotation";

/** Where Hex keeps its annotations on this machine. */
export function annotationsDir(): string {
	return path.join(homedir(), "Library", "Application Support", "hex", "annotations");
}

/** One JSON answer from an annotations server; a failure names the server and its message. */
async function remoteAnswer<T>(url: URL): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, { signal: AbortSignal.timeout(60000) });
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		throw new Error(`hex-annotations: remote ${url.origin} did not answer (${why})`);
	}
	const body = await response.text();
	if (!response.ok) {
		let message = body;
		try {
			message = text(rec(JSON.parse(body)).error) || body;
		} catch {
			// Not JSON: keep the body's text.
		}
		throw new Error(
			`hex-annotations: remote ${url.origin} answered ${response.status}${message ? `: ${message}` : ""}`,
		);
	}
	try {
		return JSON.parse(body) as T;
	} catch {
		throw new Error(`hex-annotations: remote ${url.origin} answered no JSON`);
	}
}

/** The MIME type of the images Hex writes, by their extension. */
const MIME: Record<string, string> = {
	".png": "image/png",
	".webp": "image/webp",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".svg": "image/svg+xml",
};

type Json = Record<string, unknown>;
const rec = (value: unknown): Json =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** The numeric stamp at the front of a bundle's name (`1798306866931-…`): the newest is the largest. */
function stamp(name: string): number {
	const n = Number(name.split("-", 1)[0]);
	return Number.isFinite(n) ? n : 0;
}

/** The bundle names in `root`, newest first. */
async function bundleNames(root: string): Promise<string[]> {
	const entries = await readdir(root, { withFileTypes: true });
	return entries
		.filter((entry) => entry.isDirectory() && entry.name.endsWith(SUFFIX))
		.map((entry) => entry.name)
		.sort((a, b) => stamp(b) - stamp(a));
}

/** The annotations folder's real path, or an error naming where it was looked for. */
async function rootOf(dir: string): Promise<string> {
	try {
		return await realpath(dir);
	} catch {
		throw new Error(`hex-annotations: no annotations folder at ${dir}`);
	}
}

/**
 * Resolves `input` (a `.hexannotation` path, a bundle id, or "latest") to the bundle's real path, inside the
 * annotations folder. Outside paths are refused.
 */
export async function resolveBundle(input: string, dir = annotationsDir()): Promise<string> {
	const root = await rootOf(dir);
	let given = input.trim();
	if (
		given.length >= 2 &&
		((given.startsWith('"') && given.endsWith('"')) ||
			(given.startsWith("'") && given.endsWith("'")) ||
			(given.startsWith("`") && given.endsWith("`")))
	)
		given = given.slice(1, -1).trim();
	if (given === "" || given === "latest") {
		const names = await bundleNames(root);
		if (names.length === 0) throw new Error(`hex-annotations: no .hexannotation bundles in ${root}`);
		return path.join(root, names[0]);
	}
	if (given.startsWith("~")) given = path.join(homedir(), given.slice(1));
	const candidate = given.includes("/")
		? path.isAbsolute(given)
			? given
			: path.resolve(root, given)
		: path.join(root, given.endsWith(SUFFIX) ? given : `${given}${SUFFIX}`);
	let real: string;
	try {
		real = await realpath(candidate);
	} catch {
		throw new Error(
			`hex-annotations: no annotation "${input}" in ${root} (use the .hexannotation path from the [hex-annotate …] message, its id, or "latest")`,
		);
	}
	if (real !== root && !real.startsWith(root + path.sep))
		throw new Error(`hex-annotations: "${input}" is outside the annotations folder ${root}`);
	return real;
}

/** Reads a bundle's `annotation.json` (or the older `annotation` wrapper's annotation) as its manifest object. */
async function readManifest(bundle: string): Promise<Json> {
	const file = path.join(bundle, "annotation.json");
	const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
	const holder = rec(parsed);
	const manifest = rec(holder.annotation ?? holder);
	if (Object.keys(manifest).length === 0) throw new Error(`hex-annotations: ${file} holds no annotation`);
	return manifest;
}

/** One image file of the bundle as a base64 image block ready for code mode's `image()`. */
async function imageOf(bundle: string, relative: string, name: string): Promise<HexImage> {
	const file = path.resolve(bundle, relative);
	if (file !== bundle && !file.startsWith(bundle + path.sep))
		throw new Error(`hex-annotations: ${relative} is outside the annotation`);
	const bytes = await readFile(file);
	const mimeType = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
	return { type: "image", name, mimeType, data: bytes.toString("base64") };
}

/**
 * Reads one annotation: the summary, the marks and keyframes, and the images — the contact sheet, then the
 * full-resolution keyframe of each frame number given.
 */
export async function readAnnotation(input = "latest", frames: readonly number[] = []): Promise<HexRead> {
	const dir = annotationsDir();
	const bundle = await resolveBundle(input, dir);
	const manifest = await readManifest(bundle);
	const base = path.basename(bundle);
	const id = base.endsWith(SUFFIX) ? base.slice(0, -SUFFIX.length) : base;
	const summary = await readFile(path.join(bundle, "summary.md"), "utf8").catch(() => "");
	const transcript = rec(manifest.transcript);
	const target = rec(manifest.target);
	const marks: HexMark[] = list(manifest.marks).map((raw) => {
		const mark = rec(raw);
		return {
			id: text(mark.id),
			description: text(mark.description),
			shape: text(mark.shape),
			frame: text(mark.frame),
			t0: num(mark.t0),
			t1: num(mark.t1),
		};
	});
	const keyframes: HexKeyframe[] = list(manifest.keyframes).map((raw) => {
		const frame = rec(raw);
		const markId = text(frame.markId);
		return {
			index: num(frame.index),
			file: text(frame.file),
			t: num(frame.t),
			reason: text(frame.reason),
			event: text(frame.event),
			said: text(frame.said),
			...(markId === "" ? {} : { markId }),
		};
	});

	const images: HexImage[] = [];
	const contact = text(manifest.contactSheet) || "contact-sheet.webp";
	const contactImage = await imageOf(bundle, contact, contact).catch(() => undefined);
	if (contactImage !== undefined) images.push(contactImage);

	for (const index of frames) {
		const keyframe = keyframes.find((frame) => frame.index === index);
		const file = keyframe?.file || `frames/frame-${String(index).padStart(2, "0")}.png`;
		const image = await imageOf(bundle, file, file).catch(() => undefined);
		if (image !== undefined) images.push(image);
	}

	return {
		id,
		path: bundle,
		createdAtMs: num(manifest.createdAtMs) || stamp(id),
		durationMs: num(manifest.durationMs),
		app: text(target.app),
		windowTitle: text(target.windowTitle),
		summary,
		said: text(transcript.text),
		marks,
		keyframes,
		images,
	};
}

/** Lists the newest annotations on this machine, newest first. */
export async function listAnnotations(limit = 10): Promise<HexList> {
	const root = await rootOf(annotationsDir());
	const names = await bundleNames(root);
	const annotations: HexListRow[] = [];
	for (const name of names.slice(0, limit)) {
		const bundle = path.join(root, name);
		let manifest: Json;
		try {
			manifest = await readManifest(bundle);
		} catch {
			continue;
		}
		const transcript = rec(manifest.transcript);
		const target = rec(manifest.target);
		const id = name.slice(0, -SUFFIX.length);
		annotations.push({
			id,
			path: bundle,
			createdAtMs: num(manifest.createdAtMs) || stamp(id),
			durationMs: num(manifest.durationMs),
			app: text(target.app),
			windowTitle: text(target.windowTitle),
			said: text(transcript.text),
			words: list(transcript.words).length,
		});
	}
	return { annotations };
}

/** Reads one annotation from an annotations server at `server` (Client mode): the same answer as `readAnnotation`. */
export async function readRemote(server: string, input = "latest", frames: readonly number[] = []): Promise<HexRead> {
	const url = new URL(`${server.replace(/\/+$/, "")}/read`);
	url.searchParams.set("annotation", input);
	if (frames.length > 0) url.searchParams.set("frames", frames.join(","));
	const read = await remoteAnswer<HexRead>(url);
	if (!Array.isArray(read.images)) throw new Error(`hex-annotations: remote ${server} answered no read`);
	return read;
}

/** Lists the newest annotations from an annotations server at `server` (Client mode): the same answer as `listAnnotations`. */
export async function listRemote(server: string, limit = 10): Promise<HexList> {
	const url = new URL(`${server.replace(/\/+$/, "")}/list`);
	url.searchParams.set("limit", String(limit));
	const listed = await remoteAnswer<HexList>(url);
	if (!Array.isArray(listed.annotations)) throw new Error(`hex-annotations: remote ${server} answered no list`);
	return listed;
}
