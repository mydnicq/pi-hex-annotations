// The reader for Hex annotation bundles on this machine: the `.hexannotation` folders Hex Annotate writes under
// `~/Library/Application Support/hex/annotations`. It is a raw proxy: summary.md verbatim, annotation.json verbatim
// (parsed) and the images (the contact sheet and the keyframes), base64. Nothing here is long-running: each call reads
// the bundle it names and returns; nothing is written. `readRemote` (Client mode) asks an annotations server — a Pi
// in Server mode, through execonnect — for the same answer.

import { readdir, readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import type { HexImage, HexRead } from "./own.ts";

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

/** The annotations folder's real path, or an error naming where it was looked for. */
async function rootOf(dir: string): Promise<string> {
	try {
		return await realpath(dir);
	} catch {
		throw new Error(`hex-annotations: no annotations folder at ${dir}`);
	}
}

/**
 * Resolves `input` — the `.hexannotation` path from a `[hex-annotate …]` message (absolute, `~/…`, or relative to
 * the annotations folder) — to the bundle's real path, inside the annotations folder. Outside paths are refused.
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
	if (given === "") throw new Error("hex-annotations: no .hexannotation path given");
	if (given.startsWith("~")) given = path.join(homedir(), given.slice(1));
	const candidate = path.isAbsolute(given) ? given : path.resolve(root, given);
	let real: string;
	try {
		real = await realpath(candidate);
	} catch {
		throw new Error(`hex-annotations: no annotation at ${input}`);
	}
	if (real !== root && !real.startsWith(root + path.sep))
		throw new Error(`hex-annotations: "${input}" is outside the annotations folder ${root}`);
	return real;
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
		const image = names.filter((each) => /\.(png|webp|jpe?g|gif|svg)$/i.test(each)).sort();
		for (const name of image) files.push(`frames/${name}`);
	}
	for (const file of files) {
		const image = await imageOf(bundle, file, file).catch(() => undefined);
		if (image !== undefined) images.push(image);
	}
	return images;
}

/**
 * Reads one annotation as the raw proxy: summary.md verbatim, annotation.json verbatim (parsed; `null` when the
 * bundle has none), and the images — the contact sheet and the keyframes, base64.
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
	return { id, path: bundle, summary, annotation, images };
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
		if (image.type !== "image") continue;
		images.push({ type: "image", name: text(image.name), mimeType: text(image.mimeType), data: text(image.data) });
	}
	return {
		id: text(raw.id),
		path: text(raw.path),
		summary: text(raw.summary),
		annotation: raw.annotation as JsonValue,
		images,
	};
}
