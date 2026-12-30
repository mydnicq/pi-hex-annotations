// The loopback HTTP server of Server mode: one endpoint, `GET /read?path=<.hexannotation path>`, answering the raw
// proxy of that bundle — summary.md, annotation.json and the images, base64 — for execonnect, which forwards the HTTP
// proxy integration's requests to it, the bearer token that integration injects included. It listens on 127.0.0.1 on
// a free port and serves nothing else; exe.dev admits only the VMs that have the HTTP proxy integration attached.
// Every request must carry `Authorization: Bearer <token>` (the token of `serverToken`).

import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { HEX_API } from "./contract.ts";
import { readAnnotation } from "./reader.ts";

/** A running annotations server: its port on 127.0.0.1, and its close. */
export type Served = {
	readonly port: number;
	close(): Promise<void>;
};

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
export async function serveAnnotations(log: (line: string) => void, token: string): Promise<Served> {
	const want = Buffer.from(`Bearer ${token}`);
	const allowed = (request: IncomingMessage): boolean => {
		const got = Buffer.from(request.headers.authorization ?? "");
		return got.length === want.length && timingSafeEqual(got, want);
	};

	const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
		let status = 500;
		try {
			if (request.method !== "GET") {
				status = 405;
				send(response, status, { error: "method not allowed: use GET" });
			} else if (!allowed(request)) {
				status = 401;
				send(response, status, { error: "unauthorized" });
			} else if (url.pathname !== "/read") {
				status = 404;
				send(response, status, { error: "not found: use /read?path=<.hexannotation path>" });
			} else {
				const input = url.searchParams.get("path") ?? "";
				if (input === "") {
					status = 400;
					send(response, status, { error: "missing path: use /read?path=<.hexannotation path>" });
				} else {
					status = 200;
					send(response, status, { api: HEX_API, ...(await readAnnotation(input)) });
				}
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			status = 404;
			send(response, status, { error: message });
		}
		log(`hex-annotations: ${request.method} ${url.pathname} ${status}`);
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
