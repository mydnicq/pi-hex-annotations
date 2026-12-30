// The execonnect side of Server mode: the execonnect binary (one pinned release, its sha256 checked on every start),
// the child process that holds the tunnel to exe.dev, the loopback bearer token, and the idempotent setup on exe.dev
// through `ssh exe.dev`: the External Connection and the HTTP proxy integration `hex-annotations-<host>` (this
// machine's name), its one-time enroll token, and the endpoint `annotations` with the bearer token exe.dev injects. No
// attachment: attach each VM by hand (`ssh exe.dev integrations attach <name> vm:<vm>`).

import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import path from "node:path";
import { HEX_ENDPOINT } from "./contract.ts";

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
/** The first line of a command's output, at most 200 characters: for an error message. */
const brief = (out: string): string => out.split("\n")[0].slice(0, 200);

/** The execonnect release this plugin runs (boldsoftware/exe.dev, tag `execonnect/<version>`). */
export const EXECONNECT_VERSION = "v0.21.940775065";

/** The sha256 of each execonnect asset of that release (its checksums.txt). */
const EXECONNECT_SHA256: Record<string, string> = {
	"execonnect-darwin-amd64": "1cdb42b5d49615c4413fce86f3833933f5eaf64c57b7dd6ff9de352cb1c3fdf6",
	"execonnect-darwin-arm64": "8dee19803bcec3cf5beb3a5533db745fb150957c39305db9323c5d9fb39d8e4f",
	"execonnect-linux-amd64": "c40e71c49f67acb4b2718470bb90552d7fa4de343a73f36daf05c16cf89deed5",
	"execonnect-linux-arm64": "3b576d936619088707bca4bf226983314a17ac12c8270160b608b1d0ada998dd",
};

/** The exe.dev names of this machine's Server mode: `hex-annotations-<host>`, endpoint `annotations`. */
export type Names = {
	readonly connection: string;
	readonly integration: string;
	readonly endpoint: string;
	readonly url: string;
};

/** This machine's exe.dev names: `hex-annotations-<host>` (a DNS label from the host name), endpoint `annotations`. */
export function namesOf(): Names {
	const host =
		hostname()
			.toLowerCase()
			.replace(/\..*$/, "")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 24) || "pi";
	const integration = `hex-annotations-${host}`;
	return { connection: integration, integration, endpoint: HEX_ENDPOINT, url: `https://${integration}.int.exe.xyz` };
}

/** Runs `command args…` (with `input` on its stdin, when given), answering its exit status and text. */
function run(command: string, args: readonly string[], timeoutMs: number, input?: string): Promise<Run> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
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
		child.stdin.on("error", () => undefined);
		if (input !== undefined) child.stdin.write(input);
		child.stdin.end();
	});
}

/** `ssh exe.dev <args…>` (with `input` on stdin): the exe.dev CLI as the person's SSH setup reaches it. */
function sshExeDev(args: readonly string[], input?: string): Promise<Run> {
	return run("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "exe.dev", ...args], 90000, input);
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

/**
 * The execonnect binary for this machine in `dir`: the pinned release's asset, its sha256 checked against the pinned
 * value (also for the cached binary on every start). Downloaded only when missing or not matching.
 */
export async function execonnectBinary(dir: string, log: (line: string) => void): Promise<string> {
	const asset = assetOf();
	const want = EXECONNECT_SHA256[asset];
	if (want === undefined) throw new Error(`hex-annotations: no execonnect build pinned for ${asset}`);
	const binary = path.join(dir, "execonnect");
	const stamp = path.join(dir, "execonnect.version");

	const cached = await readFile(binary).catch(() => undefined);
	const have = await readFile(stamp, "utf8").catch(() => "");
	if (
		cached !== undefined &&
		have.trim() === EXECONNECT_VERSION &&
		createHash("sha256").update(cached).digest("hex") === want
	)
		return binary;

	log(`hex-annotations: downloading execonnect ${EXECONNECT_VERSION} (${asset})`);
	const url = `https://github.com/boldsoftware/exe.dev/releases/download/execonnect/${EXECONNECT_VERSION}/${asset}`;
	const bytes = await fetchBytes(url);
	const got = createHash("sha256").update(bytes).digest("hex");
	if (got !== want) throw new Error(`hex-annotations: execonnect sha256 ${got} is not ${want}; not kept`);
	await mkdir(dir, { recursive: true, mode: 0o700 });
	await chmod(dir, 0o700).catch(() => undefined);
	const temp = `${binary}.download`;
	await writeFile(temp, bytes, { mode: 0o700 });
	await rename(temp, binary);
	await chmod(binary, 0o700).catch(() => undefined);
	await writeFile(stamp, EXECONNECT_VERSION, { mode: 0o600 });
	return binary;
}

/** The loopback server's bearer token: made once (32 random bytes, hex), kept 0600 in the plugin's data dir. */
export async function serverToken(dir: string): Promise<string> {
	const file = path.join(dir, "token");
	const have = (await readFile(file, "utf8").catch(() => "")).trim();
	if (/^[0-9a-f]{64}$/.test(have)) return have;
	const token = randomBytes(32).toString("hex");
	await mkdir(dir, { recursive: true, mode: 0o700 });
	await writeFile(file, token, { mode: 0o600 });
	await chmod(file, 0o600).catch(() => undefined);
	return token;
}

/** The running `execonnect serve` child of Server mode: its CLI, and its stop. */
export type Tunnel = {
	/** Runs one execonnect CLI command against this child's control socket (`execonnect --state-dir … args`). */
	cli(args: readonly string[], input?: string): Promise<Run>;
	/** Stops the child for good (no restart after that). */
	stop(): Promise<void>;
};

/**
 * Starts `execonnect --state-dir <stateDir> serve`. When it exits it starts again: after 3 s, doubling to 60 s while
 * it keeps dying young, and after 8 quick failures in a row it stops trying.
 */
export function startTunnel(binary: string, stateDir: string, log: (line: string) => void): Tunnel {
	let child: ChildProcess | undefined;
	let stopping = false;
	let restart: ReturnType<typeof setTimeout> | undefined;
	let delay = 3000;
	let quick = 0;
	let startedAt = 0;

	const onExit = () => {
		child?.kill("SIGTERM");
	};
	process.on("exit", onExit);

	const start = () => {
		if (stopping) return;
		startedAt = Date.now();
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
			const lived = Date.now() - startedAt;
			if (lived > 60000) {
				quick = 0;
				delay = 3000;
			} else {
				quick += 1;
				delay = Math.min(delay * 2, 60000);
			}
			if (quick > 8) {
				log(`hex-annotations: execonnect serve exited (${code ?? signal}) too often; not starting it again`);
				return;
			}
			log(
				`hex-annotations: execonnect serve exited (${code ?? signal}); starting it again in ${Math.round(delay / 1000)} s`,
			);
			restart = setTimeout(start, delay);
		});
	};
	start();

	return {
		cli: (args, input) => run(binary, ["--state-dir", stateDir, ...args], 30000, input),
		stop: async () => {
			stopping = true;
			process.off("exit", onExit);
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

/** Whether an execonnect daemon answers on `stateDir`'s control socket now. */
export async function daemonRunning(binary: string, stateDir: string): Promise<boolean> {
	const status = await run(binary, ["--state-dir", stateDir, "status"], 10000);
	return /Service:\s*running/i.test(status.out);
}

/**
 * Stops an execonnect daemon left on `stateDir` (from before a Pi restart): its pid is the owner of its control
 * socket (`lsof`), sent SIGTERM.
 */
export async function stopDaemon(binary: string, stateDir: string, log: (line: string) => void): Promise<void> {
	const socket = path.join(stateDir, "control.sock");
	const found = await run("lsof", ["-t", socket], 10000).catch(() => ({ ok: false, out: "" }));
	for (const line of found.out.split("\n")) {
		const pid = Number(line.trim());
		if (!Number.isInteger(pid) || pid <= 0) continue;
		try {
			process.kill(pid, "SIGTERM");
			log(`hex-annotations: stopped an execonnect left from before (pid ${pid})`);
		} catch {
			// Already gone.
		}
	}
	await waitFor(
		async () => !(await daemonRunning(binary, stateDir)),
		5000,
		"hex-annotations: an old execonnect did not stop",
	).catch((error) => log(error instanceof Error ? error.message : String(error)));
}

/** Waits until `check` holds, polling every half second; throws `fail` after `ms` (or when `still` turns false). */
async function waitFor(check: () => Promise<boolean>, ms: number, fail: string, still?: () => boolean): Promise<void> {
	const until = Date.now() + ms;
	for (;;) {
		if (await check()) return;
		if (still !== undefined && !still()) throw new Error("hex-annotations: cancelled");
		if (Date.now() >= until) throw new Error(fail);
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

/**
 * Ensures the execonnect child is enrolled: creates the External Connection `names.connection` on exe.dev (replacing
 * one of that name this machine is not enrolled to), enrolls with its one-time token (over stdin, not as an argument).
 */
export async function ensureEnrolled(
	names: Names,
	tunnel: Tunnel,
	log: (line: string) => void,
	still?: () => boolean,
): Promise<void> {
	await waitFor(
		async () => (await tunnel.cli(["status"])).out.includes("Enrollment:"),
		20000,
		"hex-annotations: the execonnect daemon did not start",
		still,
	);
	const listed = await sshExeDev(["integrations", "setup", "execonnect", "--list", "--json"]);
	if (!listed.ok) throw new Error(`hex-annotations: ssh exe.dev failed: ${brief(listed.out)}`);
	const connections = parseJson(listed.out);
	if (!Array.isArray(connections)) throw new Error(`hex-annotations: no connection list: ${brief(listed.out)}`);
	const ofName = connections.map(rec).filter((each) => text(each.name) === names.connection);

	// Enrolled is not enough: the enrollment must be to a connection that still exists on exe.dev (with our name).
	const status = (await tunnel.cli(["status"])).out;
	const id = /External connection ID:\s*(\S+)/i.exec(status)?.[1] ?? "";
	if (/Enrollment:\s*enrolled/i.test(status) && ofName.some((each) => text(each.external_connection_id) === id))
		return;

	if (ofName.length > 0) {
		log(
			`hex-annotations: replacing the External Connection ${names.connection} (this machine is not enrolled to it)`,
		);
		const deleted = await sshExeDev(["integrations", "setup", "execonnect", "-d", `--name=${names.connection}`]);
		if (!deleted.ok)
			throw new Error(`hex-annotations: replacing the External Connection failed: ${brief(deleted.out)}`);
	}
	const made = await sshExeDev(["integrations", "setup", "execonnect", `--name=${names.connection}`, "--json"]);
	if (!made.ok) throw new Error(`hex-annotations: creating the External Connection failed: ${brief(made.out)}`);
	const token = text(rec(parseJson(made.out)).enrollment_token);
	if (token === "") throw new Error(`hex-annotations: no enroll token in the answer: ${brief(made.out)}`);
	const result = await tunnel.cli(["enroll", "--force"], `${token}\n`);
	if (!result.ok) throw new Error(`hex-annotations: execonnect enroll failed: ${brief(result.out)}`);
	await waitFor(
		async () => {
			const now = (await tunnel.cli(["status"])).out;
			return /Enrollment:\s*enrolled/i.test(now) && /External connection ID:\s*\S+/i.test(now);
		},
		15000,
		"hex-annotations: execonnect did not enroll",
		still,
	);
}

/** Ensures the endpoint `names.endpoint` names `http://127.0.0.1:<port>` in the execonnect child. */
export async function ensureEndpoint(names: Names, tunnel: Tunnel, port: number): Promise<void> {
	const url = `http://127.0.0.1:${port}`;
	const listed = await tunnel.cli(["endpoint", "list"]);
	const line = listed.out.split("\n").find((each) => each.trim().startsWith(`${names.endpoint} `));
	if (line?.includes(url) === true) return;
	if (line === undefined) {
		const added = await tunnel.cli(["endpoint", "add", names.endpoint, url]);
		if (added.ok) return;
	}
	const updated = await tunnel.cli(["endpoint", "update", names.endpoint, url]);
	if (!updated.ok) throw new Error(`hex-annotations: the execonnect endpoint failed: ${brief(updated.out)}`);
}

/** Whether the HTTP proxy integration has the right backend and injects the bearer header. */
function integrationOk(shown: Json, names: Names): boolean {
	return (
		text(shown.type) === "http-proxy" &&
		text(shown.externalConnectionEndpointKey) === names.endpoint &&
		shown.hasHeader === true
	);
}

/**
 * Ensures the HTTP proxy integration `names.integration` exists on exe.dev: backend `<connection> / <endpoint>`, the
 * bearer token injected by exe.dev (`--bearer`, over stdin: the VM never sees it), no attachment. Retries while
 * exe.dev learns the endpoint from the connector.
 */
export async function ensureIntegration(
	names: Names,
	token: string,
	log: (line: string) => void,
	still?: () => boolean,
): Promise<void> {
	const deadline = Date.now() + 60000;
	let last = "";
	for (;;) {
		if (still !== undefined && !still()) throw new Error("hex-annotations: cancelled");
		const shownRun = await sshExeDev(["integrations", "show", names.integration, "--json"]);
		const shown = shownRun.ok ? parseJson(shownRun.out) : undefined;
		if (typeof shown === "object" && shown !== null && !Array.isArray(shown)) {
			const record = shown as Json;
			if (integrationOk(record, names)) return;
			log(`hex-annotations: replacing the HTTP proxy integration ${names.integration}`);
			const removed = await sshExeDev(["integrations", "remove", names.integration]);
			if (!removed.ok)
				throw new Error(`hex-annotations: removing the old integration failed: ${brief(removed.out)}`);
		}
		const added = await sshExeDev(
			[
				"integrations",
				"add",
				"http-proxy",
				`--name=${names.integration}`,
				`--external-connection=${names.connection}`,
				`--endpoint=${names.endpoint}`,
				"--bearer",
				"-",
			],
			token,
		);
		if (added.ok) return;
		last = added.out;
		if (Date.now() >= deadline)
			throw new Error(`hex-annotations: adding the HTTP proxy integration failed: ${brief(last)}`);
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
}
