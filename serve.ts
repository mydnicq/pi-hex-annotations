// A loopback HTTP server that serves this Mac's Hex annotations for a remote Pi through an exe.dev External
// Connection (execonnect). The remote Pi's copy of the plugin reads it when HEX_ANNOTATIONS_URL names its address:
//
//   GET /list?limit=10
//   GET /read?annotation=<id|latest>[&frames=1,2]
//
// Every request needs `Authorization: Bearer $HEX_ANNOTATIONS_TOKEN`; the exe.dev HTTP proxy integration injects
// that header, so the remote Pi never holds the token. The server listens on 127.0.0.1 only and serves nothing else.
//
// Run: HEX_ANNOTATIONS_TOKEN=… node serve.ts   (HEX_ANNOTATIONS_PORT, default 8787; HEX_ANNOTATIONS_DIR as reader.ts)

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { annotationsDir, listAnnotations, readAnnotation } from "./reader.ts";

const HOST = "127.0.0.1";
const PORT = Number(process.env.HEX_ANNOTATIONS_PORT || "8787");
const TOKEN = process.env.HEX_ANNOTATIONS_TOKEN?.trim() ?? "";

if (TOKEN === "") {
	console.error("hex-annotations serve: set HEX_ANNOTATIONS_TOKEN (the bearer token the exe.dev HTTP proxy injects)");
	process.exit(1);
}

/** Whether the request carries the bearer token the exe.dev proxy injects. */
function allowed(request: IncomingMessage): boolean {
	const got = Buffer.from(request.headers.authorization ?? "");
	const want = Buffer.from(`Bearer ${TOKEN}`);
	return got.length === want.length && timingSafeEqual(got, want);
}

/** `frames=1,2`: integers from 1 to 1000; `undefined` when malformed. */
function framesOf(raw: string | null): number[] | undefined {
	if (raw === null || raw === "") return [];
	const frames = raw.split(",").map((part) => Number(part.trim()));
	return frames.some((frame) => !Number.isInteger(frame) || frame < 1 || frame > 1000) ? undefined : frames;
}

type Answer = { readonly status: number; readonly body: unknown };

/** One request's answer: the reader's `list` or `read`, and nothing else. */
async function answer(request: IncomingMessage, url: URL): Promise<Answer> {
	if (request.method !== "GET") return { status: 405, body: { error: "method not allowed: use GET" } };
	if (!allowed(request)) return { status: 401, body: { error: "unauthorized" } };
	if (url.pathname === "/list") {
		const limit = Number(url.searchParams.get("limit") ?? "10");
		if (!Number.isInteger(limit) || limit < 1 || limit > 100)
			return { status: 400, body: { error: "limit must be an integer from 1 to 100" } };
		return { status: 200, body: await listAnnotations(limit) };
	}
	if (url.pathname === "/read") {
		const annotation = url.searchParams.get("annotation") ?? "latest";
		const frames = framesOf(url.searchParams.get("frames"));
		if (frames === undefined)
			return { status: 400, body: { error: "frames must be comma-separated integers from 1 to 1000" } };
		return { status: 200, body: await readAnnotation(annotation, frames) };
	}
	return { status: 404, body: { error: "not found: use /list or /read" } };
}

function send(response: ServerResponse, status: number, body: unknown): void {
	const json = JSON.stringify(body);
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(json),
		"cache-control": "no-store",
	});
	response.end(json);
}

const server = createServer(async (request, response) => {
	const url = new URL(request.url ?? "/", `http://${HOST}:${PORT}`);
	let status = 500;
	try {
		const result = await answer(request, url);
		status = result.status;
		send(response, status, result.body);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		status = /no annotation|outside the annotations folder|no annotations folder/.test(message) ? 404 : 500;
		send(response, status, { error: message });
	}
	console.log(`${new Date().toISOString()} ${request.method} ${url.pathname}${url.search} ${status}`);
});

server.listen(PORT, HOST, () => {
	console.log(`hex-annotations serve: reading ${annotationsDir()} on http://${HOST}:${PORT}`);
});
