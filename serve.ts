// The loopback HTTP server of Server mode: it answers `/list` and `/read` from this machine's annotations folder
// for execonnect, which forwards the HTTP proxy integration's requests to it. It listens on 127.0.0.1 on a free port
// and serves nothing else; exe.dev admits only the VMs that have the HTTP proxy integration attached.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { listAnnotations, readAnnotation } from "./reader.ts";

/** A running annotations server: its port on 127.0.0.1, and its close. */
export type Served = {
	readonly port: number;
	close(): Promise<void>;
};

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

/** Starts the annotations server on 127.0.0.1, a free port; `log` gets its start and each request line. */
export async function serveAnnotations(log: (line: string) => void): Promise<Served> {
	const server = createServer(async (request, response) => {
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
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
		log(`hex-annotations: ${request.method} ${url.pathname}${url.search} ${status}`);
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => resolve());
	});
	const address = server.address();
	const port = typeof address === "object" && address !== null ? address.port : 0;
	log(`hex-annotations: serving on http://127.0.0.1:${port}`);
	return {
		port,
		close: () =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	};
}
