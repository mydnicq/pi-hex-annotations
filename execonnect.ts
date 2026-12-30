// The execonnect side of Server mode: the execonnect binary (its GitHub release, sha256-checked against the release's
// checksums.txt, kept in the plugin's data directory), the child process that holds the tunnel to exe.dev, and the
// idempotent setup on exe.dev through `ssh exe.dev`: the External Connection `hex-annotations`, its enroll token,
// the endpoint `annotations` and the HTTP proxy integration `hex-annotations` with no auth and no attachment
// (attach each VM by hand: `ssh exe.dev integrations attach hex-annotations vm:<vm>`).

import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { HEX_CONNECTION, HEX_ENDPOINT, HEX_INTEGRATION } from "./contract.ts";

/** Exit status and both streams' text of a command. */
export type Run = { readonly ok: boolean; readonly out: string };

type Json = Record<string, unknown>;
const rec = (value: unknown): Json =>
	typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const parseJson = (raw: string): unknown => {
	try {
		return JSON.parse(raw) as unknown;
	} catch {
		return undefined;
	}
};

/** Runs `command args…`, answering its exit status and text; rejects only when it cannot start. */
function run(command: string, args: readonly string[], timeoutMs: number): Promise<Run> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
		let out = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
		child.stdout.on("data", (chunk: Buffer) => {
			out += chunk.toString();
		});
		child.stderr.on("data", (chunk: Buffer) => {
			out += chunk.toString();
		});
		child.once("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once("close", (code) => {
			clearTimeout(timer);
			resolve({ ok: code === 0, out: out.trim() });
		});
	});
}

/** `ssh exe.dev <args…>`: the exe.dev CLI as the person's SSH setup reaches it. */
function sshExeDev(args: readonly string[]): Promise<Run> {
	return run("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "exe.dev", ...args], 90000);
}

/** The execonnect asset for this machine: `execonnect-<os>-<arch>`. */
function assetOf(): string {
	const os = process.platform === "darwin" ? "darwin" : process.platform === "linux" ? "linux" : undefined;
	const arch = process.arch === "arm64" ? "arm64" : process.arch === "x64" ? "amd64" : undefined;
	if (os === undefined || arch === undefined)
		throw new Error(`hex-annotations: no execonnect build for ${process.platform}/${process.arch}`);
	return `execonnect-${os}-${arch}`;
}

async function fetchBytes(url: string): Promise<Buffer> {
	const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
	if (!response.ok) throw new Error(`hex-annotations: ${url} answered ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

const RELEASES_URL = "https://api.github.com/repos/boldsoftware/exe.dev/releases?per_page=100";

/**
 * The execonnect binary for this machine in `dir`: the newest GitHub release of execonnect (`execonnect/v…`), its
 * sha256 checked against the release's checksums.txt. Kept with its tag across starts; downloaded when missing.
 */
export async function execonnectBinary(dir: string, log: (line: string) => void): Promise<string> {
	const binary = path.join(dir, "execonnect");
	const stamp = path.join(dir, "execonnect.version");
	const asset = assetOf();

	const releases = parseJson((await fetchBytes(RELEASES_URL)).toString("utf8"));
	if (!Array.isArray(releases)) throw new Error("hex-annotations: GitHub answered no release list");
	const release = releases.map(rec).find((each) => text(each.tag_name).startsWith("execonnect/v"));
	if (release === undefined) throw new Error("hex-annotations: no execonnect release found");
	const tag = text(release.tag_name);
	const assets = Array.isArray(release.assets) ? release.assets.map(rec) : [];
	const urlOf = (name: string) => text(assets.find((each) => text(each.name) === name)?.browser_download_url);
	const assetUrl = urlOf(asset);
	const checksumsUrl = urlOf("checksums.txt");
	if (assetUrl === "" || checksumsUrl === "")
		throw new Error(`hex-annotations: release ${tag} has no ${asset} or checksums.txt`);

	const have = await readFile(stamp, "utf8").catch(() => "");
	const present = await readFile(binary).then(
		() => true,
		() => false,
	);
	if (have === tag && present) return binary;

	log(`hex-annotations: downloading execonnect ${tag} (${asset})`);
	const checksums = (await fetchBytes(checksumsUrl)).toString("utf8");
	const line = checksums.split("\n").find((each) => each.trim().split(/\s+/)[1] === asset);
	const want = text(line?.trim().split(/\s+/)[0]);
	if (want === "") throw new Error(`hex-annotations: ${tag}'s checksums.txt has no ${asset}`);
	const bytes = await fetchBytes(assetUrl);
	const got = createHash("sha256").update(bytes).digest("hex");
	if (got !== want) throw new Error(`hex-annotations: execonnect ${tag} sha256 ${got} is not ${want}; not kept`);
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const temp = `${binary}.download`;
	await writeFile(temp, bytes, { mode: 0o700 });
	await rename(temp, binary);
	await chmod(binary, 0o700);
	await writeFile(stamp, tag);
	return binary;
}

/** The running `execonnect serve` child of Server mode: its CLI, and its stop. */
export type Tunnel = {
	/** Runs one execonnect CLI command against this child's control socket (`execonnect --state-dir … args`). */
	cli(args: readonly string[]): Promise<Run>;
	/** Stops the child for good (no restart after that). */
	stop(): Promise<void>;
};

/** Starts `execonnect --state-dir <stateDir> serve`; when it exits, starts it again after a pause. */
export function startTunnel(binary: string, stateDir: string, log: (line: string) => void): Tunnel {
	let child: ChildProcess | undefined;
	let stopping = false;
	let restart: ReturnType<typeof setTimeout> | undefined;

	const start = () => {
		if (stopping) return;
		const running = spawn(binary, ["--state-dir", stateDir, "serve"], { stdio: ["ignore", "pipe", "pipe"] });
		child = running;
		let buffered = "";
		const onData = (chunk: Buffer) => {
			buffered += chunk.toString();
			for (;;) {
				const index = buffered.indexOf("\n");
				if (index < 0) break;
				const line = buffered.slice(0, index).trim();
				buffered = buffered.slice(index + 1);
				if (line !== "") log(`execonnect: ${line}`);
			}
		};
		running.stdout.on("data", onData);
		running.stderr.on("data", onData);
		running.once("error", (error) => log(`hex-annotations: execonnect serve: ${error.message}`));
		running.once("exit", (code, signal) => {
			if (child === running) child = undefined;
			if (stopping) return;
			log(`hex-annotations: execonnect serve exited (${code ?? signal}); starting it again`);
			restart = setTimeout(start, 3000);
		});
	};
	start();

	return {
		cli: (args) => run(binary, ["--state-dir", stateDir, ...args], 30000),
		stop: async () => {
			stopping = true;
			if (restart !== undefined) clearTimeout(restart);
			const running = child;
			if (running === undefined || running.exitCode !== null) return;
			await new Promise<void>((resolve) => {
				running.once("exit", () => resolve());
				running.kill("SIGTERM");
				setTimeout(() => {
					running.kill("SIGKILL");
					resolve();
				}, 5000).unref();
			});
		},
	};
}

/** Waits until `check` holds, polling every half second; throws `fail` after `ms`. */
async function waitFor(check: () => Promise<boolean>, ms: number, fail: string): Promise<void> {
	const until = Date.now() + ms;
	for (;;) {
		if (await check()) return;
		if (Date.now() >= until) throw new Error(fail);
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

/** Whether this execonnect state is enrolled (its `status` says so). */
async function enrolled(tunnel: Tunnel): Promise<boolean> {
	const status = await tunnel.cli(["status"]);
	return /Enrollment:\s*enrolled/i.test(status.out);
}

/**
 * Ensures the execonnect child in its state dir is enrolled: creates the External Connection on exe.dev (replacing
 * one of that name this machine is not enrolled to), enrolls with its one-time token.
 */
export async function ensureEnrolled(tunnel: Tunnel, log: (line: string) => void): Promise<void> {
	await waitFor(
		async () => (await tunnel.cli(["status"])).out.includes("Enrollment:"),
		20000,
		"hex-annotations: the execonnect daemon did not start",
	);
	if (await enrolled(tunnel)) return;

	const listed = await sshExeDev(["integrations", "setup", "execonnect", "--list", "--json"]);
	if (!listed.ok) throw new Error(`hex-annotations: ssh exe.dev failed: ${listed.out}`);
	const connections = parseJson(listed.out);
	if (!Array.isArray(connections)) throw new Error(`hex-annotations: no connection list: ${listed.out}`);
	if (connections.map(rec).some((each) => text(each.name) === HEX_CONNECTION)) {
		log(`hex-annotations: replacing the External Connection ${HEX_CONNECTION} (this machine is not enrolled to it)`);
		const deleted = await sshExeDev(["integrations", "setup", "execonnect", "-d", `--name=${HEX_CONNECTION}`]);
		if (!deleted.ok) throw new Error(`hex-annotations: replacing the External Connection failed: ${deleted.out}`);
	}
	const made = await sshExeDev(["integrations", "setup", "execonnect", `--name=${HEX_CONNECTION}`, "--json"]);
	if (!made.ok) throw new Error(`hex-annotations: creating the External Connection failed: ${made.out}`);
	const token = text(rec(parseJson(made.out)).enrollment_token);
	if (token === "") throw new Error(`hex-annotations: no enroll token in the answer: ${made.out}`);
	const result = await tunnel.cli(["enroll", "--force", token]);
	if (!result.ok) throw new Error(`hex-annotations: execonnect enroll failed: ${result.out}`);
	await waitFor(() => enrolled(tunnel), 15000, "hex-annotations: execonnect did not enroll");
}

/** Ensures the endpoint `annotations` names `http://127.0.0.1:<port>` in the execonnect child. */
export async function ensureEndpoint(tunnel: Tunnel, port: number): Promise<void> {
	const url = `http://127.0.0.1:${port}`;
	const listed = await tunnel.cli(["endpoint", "list"]);
	const line = listed.out.split("\n").find((each) => each.trim().startsWith(`${HEX_ENDPOINT} `));
	if (line?.includes(url) === true) return;
	if (line === undefined) {
		const added = await tunnel.cli(["endpoint", "add", HEX_ENDPOINT, url]);
		if (added.ok) return;
	}
	const updated = await tunnel.cli(["endpoint", "update", HEX_ENDPOINT, url]);
	if (!updated.ok) throw new Error(`hex-annotations: the execonnect endpoint failed: ${updated.out}`);
}

/** Whether the HTTP proxy integration has the right backend and no auth. */
function integrationOk(shown: Json): boolean {
	return (
		text(shown.type) === "http-proxy" &&
		text(shown.externalConnectionEndpointKey) === HEX_ENDPOINT &&
		shown.hasHeader !== true &&
		shown.hasBasicAuth !== true
	);
}

/**
 * Ensures the HTTP proxy integration `hex-annotations` exists on exe.dev: backend `hex-annotations / annotations`,
 * no auth, no attachment. Retries while exe.dev learns the endpoint from the connector.
 */
export async function ensureIntegration(log: (line: string) => void): Promise<void> {
	const deadline = Date.now() + 60000;
	let last = "";
	for (;;) {
		const shownRun = await sshExeDev(["integrations", "show", HEX_INTEGRATION, "--json"]);
		const shown = shownRun.ok ? parseJson(shownRun.out) : undefined;
		if (typeof shown === "object" && shown !== null && !Array.isArray(shown)) {
			const record = shown as Json;
			if (integrationOk(record)) return;
			log(`hex-annotations: replacing the HTTP proxy integration ${HEX_INTEGRATION}`);
			const removed = await sshExeDev(["integrations", "remove", HEX_INTEGRATION]);
			if (!removed.ok) throw new Error(`hex-annotations: removing the old integration failed: ${removed.out}`);
		}
		const added = await sshExeDev([
			"integrations",
			"add",
			"http-proxy",
			`--name=${HEX_INTEGRATION}`,
			`--external-connection=${HEX_CONNECTION}`,
			`--endpoint=${HEX_ENDPOINT}`,
			"--no-auth",
		]);
		if (added.ok) return;
		last = added.out;
		if (Date.now() >= deadline) throw new Error(`hex-annotations: adding the HTTP proxy integration failed: ${last}`);
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
}
