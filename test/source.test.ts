// The source URL's rules and the source thing: what a URL is (http or https, a host, no path), "" for this machine's
// folder; the seeded Hex annotations source thing sets it and reads it back.

import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, owner, within } from "@earendil-works/pi-roam/v1/testing";
import { HexSourceKind } from "../contract.ts";
import { hexAnnotationsPlugin } from "../plugin.ts";
import hexServer, { sourceUrlOf } from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof HexSourceKind>;

beforeEach(async () => {
	k = await kindServer({ name: hexAnnotationsPlugin.name, root: ROOT, server: hexServer }, HexSourceKind, context);
});
afterEach(() => k.close());

it("normalises an annotations URL and refuses what is no URL", () => {
	assert.equal(sourceUrlOf(""), "");
	assert.equal(sourceUrlOf("   "), "");
	assert.equal(sourceUrlOf("https://hex-annotations.int.exe.xyz"), "https://hex-annotations.int.exe.xyz");
	assert.equal(sourceUrlOf(" https://hex-annotations.int.exe.xyz/ "), "https://hex-annotations.int.exe.xyz");
	assert.equal(sourceUrlOf("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
	assert.equal(sourceUrlOf("ftp://example.com"), undefined);
	assert.equal(sourceUrlOf("not a url"), undefined);
	assert.equal(sourceUrlOf("https://example.com/path"), undefined);
	assert.equal(sourceUrlOf("https://user:pw@example.com"), undefined);
	assert.equal(sourceUrlOf("https://example.com/?q=1"), undefined);
});

it("sets the URL on the seeded source thing and reads it back; refuses what is no URL", async () => {
	const me = await owner({ host: k.host }, context);
	const rows = await k.things.placesIn(k.pi, context);
	const source = rows.find((row) => row.kind === HexSourceKind.name);
	assert.ok(source !== undefined, "a Hex annotations source thing in Pi");
	await k.holding(me, k.pi, source.thing, async (ref, ctx) => {
		await until(ref.url!, (url) => url === "", within("the empty url", ctx));
		await ref.setUrl!({ url: " https://hex-annotations.int.exe.xyz/ " }, ctx);
		await until(ref.url!, (url) => url === "https://hex-annotations.int.exe.xyz", within("the url", ctx));
		await assert.rejects(ref.setUrl!({ url: "not a url" }, ctx), /no http\(s\) URL/);
		await until(ref.url!, (url) => url === "https://hex-annotations.int.exe.xyz", within("the url kept", ctx));
		await ref.setUrl!({ url: "" }, ctx);
		await until(ref.url!, (url) => url === "", within("the local url", ctx));
	});
});
