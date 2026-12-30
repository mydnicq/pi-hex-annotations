// The annotations HTTP server (serve.ts) and the reader's remote mode: the server answers list and read behind a
// bearer token on loopback; with HEX_ANNOTATIONS_URL set the reader calls it through a proxy that adds the header,
// as exe.dev's HTTP proxy integration does.

import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { listAnnotations, readAnnotation } from "../reader.ts";

const SERVE = fileURLToPath(new URL("../serve.ts", import.meta.url));
const ID = "1700000001000-cccccccccccccccc";
const TOKEN = "test-token-0123456789";

let dir = "";
let child: ChildProcess;
let base = "";
let proxy: Server;
let proxyBase = "";

/** A free loopback port. */
async function freePort(): Promise<number> {
	return await new Promise((resolve, reject) => {
		const probe = createServer();
		probe.once("error", reject);
		probe.listen(0, "127.0.0.1", () => {
			const port = (probe.address() as AddressInfo).port;
			probe.close(() => resolve(port));
		});
	});
}

before(async () => {
	dir = await mkdtemp(path.join(tmpdir(), "hex-annotations-serve-"));
	const bundle = path.join(dir, `${ID}.hexannotation`);
	await mkdir(path.join(bundle, "frames"), { recursive: true });
	await writeFile(
		path.join(bundle, "summary.md"),
		`[hex-annotate 0:05 · Brave Browser · ${bundle}]\n- #1 (0:03) “Hello”\n`,
	);
	await writeFile(
		path.join(bundle, "annotation.json"),
		JSON.stringify({
			formatVersion: 1,
			annotation: {
				id: ID,
				createdAtMs: 1700000001000,
				durationMs: 5000,
				target: { app: "Brave Browser", windowTitle: "Maps" },
				transcript: { text: "Hello", words: [{ t0: 0, t1: 1, text: "Hello" }] },
				marks: [],
				keyframes: [{ index: 1, file: "frames/frame-01.png", t: 900, reason: "mark", event: "", said: "Hello" }],
				contactSheet: "contact-sheet.webp",
			},
		}),
	);
	await writeFile(path.join(bundle, "contact-sheet.webp"), "contact-sheet-bytes");
	await writeFile(path.join(bundle, "frames", "frame-01.png"), "frame-one-bytes");

	const port = await freePort();
	child = spawn(process.execPath, [SERVE], {
		env: {
			...process.env,
			HEX_ANNOTATIONS_TOKEN: TOKEN,
			HEX_ANNOTATIONS_DIR: dir,
			HEX_ANNOTATIONS_PORT: String(port),
		},
		stdio: ["ignore", "pipe", "inherit"],
	});
	await new Promise<void>((resolve, reject) => {
		let out = "";
		child.once("error", reject);
		child.once("exit", (code) => reject(new Error(`serve.ts exited early (${code})`)));
		child.stdout?.on("data", (chunk: Buffer) => {
			out += chunk.toString();
			if (out.includes("hex-annotations serve: reading")) resolve();
		});
	});
	base = `http://127.0.0.1:${port}`;

	// What exe.dev's HTTP proxy integration does for the remote Pi: add the bearer header to every request.
	const proxyPort = await freePort();
	proxy = createServer(async (request, response) => {
		const upstream = await fetch(`${base}${request.url ?? "/"}`, {
			headers: { authorization: `Bearer ${TOKEN}` },
		});
		response.writeHead(upstream.status, {
			"content-type": upstream.headers.get("content-type") ?? "application/json",
		});
		response.end(Buffer.from(await upstream.arrayBuffer()));
	});
	await new Promise<void>((resolve) => proxy.listen(proxyPort, "127.0.0.1", resolve));
	proxyBase = `http://127.0.0.1:${proxyPort}`;
});

after(async () => {
	if (proxy !== undefined) await new Promise<void>((resolve) => proxy.close(() => resolve()));
	child?.kill();
	await rm(dir, { recursive: true, force: true });
});

it("answers /list and /read with the bearer token", async () => {
	const listed = await fetch(`${base}/list?limit=5`, { headers: { authorization: `Bearer ${TOKEN}` } });
	assert.equal(listed.status, 200);
	const list = (await listed.json()) as { annotations: { id: string }[] };
	assert.deepEqual(
		list.annotations.map((row) => row.id),
		[ID],
	);

	const read = await fetch(`${base}/read?annotation=${ID}&frames=1`, {
		headers: { authorization: `Bearer ${TOKEN}` },
	});
	assert.equal(read.status, 200);
	const body = (await read.json()) as { id: string; images: { name: string }[] };
	assert.equal(body.id, ID);
	assert.deepEqual(
		body.images.map((image) => image.name),
		["contact-sheet.webp", "frames/frame-01.png"],
	);
});

it("refuses a request without the token, a wrong method, a wrong path and bad arguments", async () => {
	assert.equal((await fetch(`${base}/list`)).status, 401);
	assert.equal(
		(await fetch(`${base}/list`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` } })).status,
		405,
	);
	assert.equal((await fetch(`${base}/nope`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 404);
	assert.equal((await fetch(`${base}/list?limit=0`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 400);
	assert.equal((await fetch(`${base}/read?frames=x`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 400);
	const missing = await fetch(`${base}/read?annotation=no-such-capture`, {
		headers: { authorization: `Bearer ${TOKEN}` },
	});
	assert.equal(missing.status, 404);
});

it("reads and lists over the remote server when HEX_ANNOTATIONS_URL is set", async () => {
	const previous = process.env.HEX_ANNOTATIONS_URL;
	process.env.HEX_ANNOTATIONS_URL = proxyBase;
	try {
		const read = await readAnnotation(ID, [1]);
		assert.equal(read.id, ID);
		assert.equal(read.said, "Hello");
		assert.deepEqual(
			read.images.map((image) => image.name),
			["contact-sheet.webp", "frames/frame-01.png"],
		);
		const listed = await listAnnotations(10);
		assert.deepEqual(
			listed.annotations.map((row) => row.id),
			[ID],
		);
		await assert.rejects(readAnnotation("no-such-capture"), /remote .* answered 404: .*no annotation/);
	} finally {
		if (previous === undefined) delete process.env.HEX_ANNOTATIONS_URL;
		else process.env.HEX_ANNOTATIONS_URL = previous;
	}
});
