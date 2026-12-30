// The reader for Hex annotation bundles on the machine where Pi runs: the `.hexannotation` folders Hex Annotate
// writes under Hex's annotations folder (~/Library/Application Support/hex/annotations on macOS). It is a raw proxy:
// summary.md verbatim, annotation.json verbatim (parsed) and the images (the contact sheet and the keyframes), base64.
// Nothing here is long-running: each call reads the bundle it names and returns; nothing is written. `readRemote`
// (Client mode) asks an annotations server — a Pi in Server mode, through execonnect — for the same answer.

import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import type { HexImage, HexRead } from "./own.ts";

const SUFFIX = ".hexannotation";
/** The largest image the reader will read (bytes). */
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
/** The largest answer a Client mode Pi accepts from its server (characters). */
const MAX_ANSWER_CHARS = 64 * 1024 * 1024;
/** Not found: one message for a missing bundle, one outside the folder, one with no folder (no paths in it). */
const NOT_FOUND = "hex-annotations: no such annotation";

/** Where Hex keeps its annotations on that machine. */
export function annotationsDir(): string {
	return path.join(homedir(), "Library", "Application Support", "hex", "annotations");
}

/** One JSON answer from an annotations server; a failure names the server and its message (truncated). */
async function remoteAnswer<T>(url: URL): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, { signal: AbortSignal.timeout(60000) });
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		throw new Error(`hex-annotations: remote ${url.origin} did not answer (${why.slice(0, 200)})`);
	}
	const body = await response.text();
	if (body.length > MAX_ANSWER_CHARS) throw new Error(`hex-annotations: remote ${url.origin} answered too much`);
	if (!response.ok) {
		let message = body;
		try {
			message = text(rec(JSON.parse(body)).error) || body;
		} catch {
			// Not JSON: keep the body's text.
		}
		throw new Error(
			`hex-annotations: remote ${url.origin} answered ${response.status}${message ? `: ${message.slice(0, 200)}` : ""}`,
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

/** The annotations folder's real path, or a generic error. */
async function rootOf(dir: string): Promise<string> {
	try {
		return await realpath(dir);
	} catch {
		throw new Error("hex-annotations: no annotations folder here");
	}
}

/**
 * Resolves `input` — the `.hexannotation` path from a `[hex-annotate …]` message (absolute, `~/…`, or relative to
 * the annotations folder) — to the bundle's real path: a `.hexannotation` folder directly in the annotations folder.
 * Anything else is refused with the same message (no path in it).
 */
export async function resolveBundle(input: string): Promise<string> {
	const root = await rootOf(annotationsDir());
	let given = input.trim();
	if (
		given.length >= 2 &&
		((given.startsWith('"') && given.endsWith('"')) ||
			(given.startsWith("'") && given.endsWith("'")) ||
			(given.startsWith("`") && given.endsWith("`")))
	)
		given = given.slice(1, -1).trim();
	if (given === "") throw new Error(NOT_FOUND);
	if (given.startsWith("~")) given = path.join(homedir(), given.slice(1));
	const candidate = path.isAbsolute(given) ? given : path.resolve(root, given);
	let real: string;
	try {
		real = await realpath(candidate);
	} catch {
		throw new Error(NOT_FOUND);
	}
	if (path.dirname(real) !== root || !path.basename(real).endsWith(SUFFIX)) throw new Error(NOT_FOUND);
	const info = await stat(real).catch(() => undefined);
	if (info === undefined || !info.isDirectory()) throw new Error(NOT_FOUND);
	return real;
}

/** One image file of the bundle as a base64 image block ready for code mode's `image()`. */
async function imageOf(bundle: string, relative: string, name: string): Promise<HexImage> {
	const root = await realpath(bundle);
	const real = await realpath(path.resolve(bundle, relative));
	if (real !== root && !real.startsWith(root + path.sep))
		throw new Error("hex-annotations: not an image of this bundle");
	const mimeType = MIME[path.extname(real).toLowerCase()];
	if (mimeType === undefined) throw new Error("hex-annotations: not an image");
	const info = await stat(real);
	if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error("hex-annotations: not a usable image");
	const bytes = await readFile(real);
	return { type: "image", name, mimeType, data: bytes.toString("base64") };
}

/** The annotation object inside the parsed annotation.json: `{ annotation: … }` wrappers unwrapped. */
function annotationOf(parsed: unknown): Json {
	const holder = rec(parsed);
	return rec(holder.annotation ?? holder);
}

/** The bundle's images: the contact sheet, then the keyframes (annotation.keyframes[].file, else `frames/`). */
async function imagesOf(bundle: string, parsed: unknown): Promise<HexImage[]> {
	const annotation = annotationOf(parsed);
	const images: HexImage[] = [];
	const contact = text(annotation.contactSheet) || "contact-sheet.webp";
	const contactImage = await imageOf(bundle, contact, contact).catch(() => undefined);
	if (contactImage !== undefined) images.push(contactImage);

	const files: string[] = [];
	for (const raw of list(annotation.keyframes)) {
		const frame = rec(raw);
		const index = typeof frame.index === "number" ? frame.index : 0;
		const file = text(frame.file) || (index > 0 ? `frames/frame-${String(index).padStart(2, "0")}.png` : "");
		if (file !== "") files.push(file);
	}
	if (files.length === 0) {
		const names = await readdir(path.join(bundle, "frames")).catch(() => [] as string[]);
		const found = names.filter((each) => /\.(png|webp|jpe?g|gif|svg)$/i.test(each)).sort();
		for (const name of found) files.push(`frames/${name}`);
	}
	for (const file of files) {
		const image = await imageOf(bundle, file, file).catch(() => undefined);
		if (image !== undefined) images.push(image);
	}
	return images;
}

/**
 * Reads one annotation as the raw proxy: summary.md verbatim, annotation.json verbatim (parsed; `null` when the
 * bundle has none), and the images — the contact sheet and the keyframes, base64. `path` is relative to the
 * annotations folder (the bundle's name).
 */
export async function readAnnotation(input: string): Promise<HexRead> {
	const bundle = await resolveBundle(input);
	const base = path.basename(bundle);
	const id = base.endsWith(SUFFIX) ? base.slice(0, -SUFFIX.length) : base;
	const summary = await readFile(path.join(bundle, "summary.md"), "utf8").catch(() => "");
	let annotation: JsonValue = null;
	try {
		annotation = JSON.parse(await readFile(path.join(bundle, "annotation.json"), "utf8")) as JsonValue;
	} catch {
		// No annotation.json, or no JSON in it: null.
	}
	const images = await imagesOf(bundle, annotation);
	return { id, path: base, summary, annotation, images };
}

/** Reads one annotation from an annotations server at `server` (Client mode): the same answer as `readAnnotation`. */
export async function readRemote(server: string, input: string): Promise<HexRead> {
	const url = new URL(`${server.replace(/\/+$/, "")}/read`);
	url.searchParams.set("path", input);
	const raw = rec(await remoteAnswer<unknown>(url));
	if (!("annotation" in raw)) throw new Error(`hex-annotations: remote ${server} answered no read (an older plugin?)`);
	const images: HexImage[] = [];
	for (const each of list(raw.images)) {
		const image = rec(each);
		const mimeType = text(image.mimeType);
		if (image.type !== "image" || !mimeType.startsWith("image/")) continue;
		images.push({ type: "image", name: text(image.name), mimeType, data: text(image.data) });
	}
	return {
		id: text(raw.id),
		path: text(raw.path),
		summary: text(raw.summary),
		annotation: raw.annotation as JsonValue,
		images,
	};
}
