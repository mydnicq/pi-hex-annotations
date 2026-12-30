// The source URL's rules: what a URL is (http or https, a host, no path), "" for this machine's folder.

import assert from "node:assert/strict";
import { it } from "node:test";
import { sourceUrlOf } from "../server.ts";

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
