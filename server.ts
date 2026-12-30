// The Hex annotations plugin on the server: the `HexAnnotations` remote the agents' tool calls, the tools kind's
// switches (`serveToolSwitches`) and the source thing over its store (the mode, the client's URL and the server's
// status). All live in the Pi's server process; the reader is called per tool call, and nothing runs between calls.
//
// The source's mode: `local` reads this machine's folder; `server` reads it too and serves it to remote Pis — a
// loopback HTTP server on a free port behind a bearer token, and execonnect (a child process: the tunnel to exe.dev,
// its External Connection, endpoint and HTTP proxy integration set up through `ssh exe.dev`); `client` reads the URL
// of a Server mode Pi.

import { chmod, mkdir } from "node:fs/promises";
import path from "node:path";
import {
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	type FacetHost,
	invalid,
	method,
	obj,
	type PiRoamPrincipal,
	str,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { HEX_SWITCHES, HexMode, HexSourceKind, HexStatus, HexToolsKind, SourceUrl } from "./contract.ts";
import {
	daemonRunning,
	ensureEndpoint,
	ensureEnrolled,
	ensureIntegration,
	execonnectBinary,
	namesOf,
	serverToken,
	startTunnel,
	stopDaemon,
	type Tunnel,
} from "./execonnect.ts";
import { messages } from "./messages.ts";
import { HexAnnotations } from "./own.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";
import { readAnnotation, readRemote } from "./reader.ts";
import { serveAnnotations } from "./serve.ts";

/** The Hex annotations tools' switches, a value per thing (`switchesValue`); version 2: the `list` switch is gone. */
const HexSwitches = hexAnnotationsPlugin.thingValue(HexToolsKind, "switches", {
	...switchesValue(HEX_SWITCHES),
	version: 2,
	migrate: (old) => (Array.isArray(old) ? old.filter((each) => each === "read" || each === "manage") : []),
});

/** What the source document holds: its mode, the client's URL, the server's status and its integration URL. */
type SourceState = {
	mode: HexMode;
	url: string;
	status: HexStatus;
	problem: string;
	serveUrl: string;
};

/** The stored source: the mode, the client's URL and the server's status; one document in Pi (version 2: serveUrl). */
const SourceStored = hexAnnotationsPlugin.document("state", {
	schema: obj({ mode: HexMode, url: SourceUrl, status: HexStatus, problem: str(), serveUrl: str() }),
	version: 2,
	persist: true,
	checkpointWhen: () => true,
	initial: (): SourceState => ({ mode: "local", url: "", status: "off", problem: "", serveUrl: "" }),
	migrate: (old): SourceState => ({
		mode: old.mode === "server" || old.mode === "client" ? old.mode : "local",
		url: typeof old.url === "string" ? old.url : "",
		status: "off",
		problem: "",
		serveUrl: "",
	}),
});

/** The source store: what the source thing shows and changes, and what the reader follows. */
const HexSourceStore = hexAnnotationsPlugin.local("source-store", {
	version: 3,
	params: {},
	members: {
		mode: HexMode,
		url: SourceUrl,
		status: HexStatus,
		problem: str(),
		serveUrl: str(),
		setMode: method(obj({ mode: HexMode }), HexMode),
		setUrl: method(obj({ url: SourceUrl }), SourceUrl),
	},
});

export default defineFacet((host) => {
	serveToolSwitches(host, HexToolsKind, HEX_SWITCHES, HexSwitches);
	serveSource(host);
	host.serve(
		HexAnnotations,
		(_params, _principal, _admitted, self) => {
			const source = self.get(HexSourceStore, {});
			return {
				read: async ({ path: input }) => {
					if (source.mode.value !== "client") return readAnnotation(input);
					const url = source.url.value;
					if (url === "")
						throw new Error("hex-annotations: Client mode has no URL: set it in Settings → Hex annotations");
					return readRemote(url, input);
				},
			};
		},
		{ admit: workerOnly },
	);
});

/** Admits a session's worker with its session; anyone else is denied: the Hex annotations tools are the agents'. */
function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker"
			? allow({ session: principal.session })
			: deny("hex-annotations: a session's agents only"),
	);
}

/** What stops Server mode's parts. */
type Stop = () => Promise<void>;

/** What Server mode runs while it is on: the URL client Pis use, and its stop. */
type Serving = { readonly url: string; stop: Stop };

/** The shortest clear text of a failure for the Settings status (the full text goes to the log). */
const short = (detail: string): string => detail.split("\n")[0].slice(0, 200);

/** Serves the source store (with Server mode's engine) and the source thing over it. */
function serveSource(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(HexSourceStore, (_params, self) => {
		const stored = self.document(SourceStored);
		const runtime = self.registry(ServerRuntime);
		const log = (line: string) => console.log(line);
		const mode = self.derive([stored], ([{ mode }]) => mode);

		let serving: Serving | undefined;
		let pendingStop: Stop | undefined;
		let generation = 0;
		let closed = false;

		const stopServing = async () => {
			const parts = [serving?.stop, pendingStop].filter((fn): fn is Stop => fn !== undefined);
			serving = undefined;
			pendingStop = undefined;
			for (const stop of parts) await stop().catch(() => undefined);
		};

		const setState = async (
			patch: { status?: HexStatus; problem?: string; serveUrl?: string },
			ctx: Ctx<PiRoamPrincipal>,
		) => {
			const now = stored.value;
			const next = {
				status: patch.status ?? now.status,
				problem: patch.problem ?? now.problem,
				serveUrl: patch.serveUrl ?? now.serveUrl,
			};
			if (next.status === now.status && next.problem === now.problem && next.serveUrl === now.serveUrl) return;
			await stored.change((draft) => {
				draft.status = next.status;
				draft.problem = next.problem;
				draft.serveUrl = next.serveUrl;
			}, ctx);
		};

		// On the object's end (a plugin reload or stop): the loopback server and the execonnect child stop.
		self.open(
			async () => ({}),
			async () => {
				closed = true;
				generation += 1;
				await stopServing();
			},
		);

		// Follow the mode: Server mode starts the loopback server and execonnect; any other mode stops them.
		let applied: HexMode | undefined;
		self.on(mode, async (call, ctx) => {
			const next = call.value;
			if (next === applied) return;
			applied = next;
			const mine = ++generation;
			await stopServing();
			if (next !== "server") {
				await setState({ status: "off", problem: "", serveUrl: "" }, ctx).catch(() => undefined);
				return;
			}
			const still = () => !closed && mine === generation;
			try {
				await setState({ status: "starting", problem: "", serveUrl: namesOf().url }, ctx).catch(() => undefined);
				const started = await startServing(
					runtime.value.dataDir,
					log,
					(stop) => {
						pendingStop = stop;
					},
					still,
				);
				if (!still()) {
					pendingStop = undefined;
					await started.stop().catch(() => undefined);
					return;
				}
				pendingStop = undefined;
				serving = started;
				await setState({ status: "online", problem: "", serveUrl: started.url }, ctx).catch(() => undefined);
			} catch (error) {
				if (!still()) return;
				const detail = error instanceof Error ? error.message : String(error);
				log(`hex-annotations: Server mode failed: ${detail}`);
				await setState({ status: "error", problem: short(detail) }, ctx).catch(() => undefined);
			}
		});

		return {
			mode,
			url: self.derive([stored], ([{ url }]) => url),
			status: self.derive([stored], ([{ status }]) => status),
			problem: self.derive([stored], ([{ problem }]) => problem),
			serveUrl: self.derive([stored], ([{ serveUrl }]) => serveUrl),
			setMode: async ({ mode: value }, ctx) => {
				await stored.change((draft) => {
					draft.mode = value;
				}, ctx);
				return value;
			},
			setUrl: async ({ url }, ctx) => {
				const clean = sourceUrlOf(url);
				if (clean === undefined)
					throw invalid("args", `hex-annotations: ${JSON.stringify(url)} is no annotations URL`, {
						message: messages.message("notUrl"),
					});
				await stored.change((draft) => {
					draft.url = clean;
				}, ctx);
				return clean;
			},
		};
	});
	thingServer(host, HexSourceKind, {
		implement: ({ self }) => {
			const store = self.get(HexSourceStore, {});
			return {
				mode: () => store.mode,
				url: () => store.url,
				status: () => store.status,
				problem: () => store.problem,
				serveUrl: () => store.serveUrl,
				setMode: (args, ctx) => store.setMode(args, ctx),
				setUrl: (args, ctx) => store.setUrl(args, ctx),
			};
		},
	});
}

/**
 * Starts Server mode: the loopback HTTP server on a free port, the execonnect child and its exe.dev setup. `register`
 * gets the stop as soon as there is something to stop (a close during start-up stops it at once); `still` turns
 * false when this start is no longer wanted.
 */
async function startServing(
	dataDir: string,
	log: (line: string) => void,
	register: (stop: Stop) => void,
	still: () => boolean,
): Promise<Serving> {
	const dir = path.join(dataDir, "hex-annotations");
	const binDir = path.join(dir, "bin");
	const stateDir = path.join(dir, "execonnect");
	for (const each of [dir, binDir, stateDir]) {
		await mkdir(each, { recursive: true, mode: 0o700 });
		await chmod(each, 0o700).catch(() => undefined);
	}

	const names = namesOf();
	const token = await serverToken(dir);
	const served = await serveAnnotations(log, token);
	let tunnel: Tunnel | undefined;
	const stopAll = async () => {
		if (tunnel !== undefined) await tunnel.stop().catch(() => undefined);
		await served.close().catch(() => undefined);
	};
	register(stopAll);
	try {
		const binary = await execonnectBinary(binDir, log);
		if (!still()) throw new Error("hex-annotations: cancelled");
		// An execonnect left on this state dir (from before a Pi restart) holds the control socket: stop it first.
		if (await daemonRunning(binary, stateDir)) await stopDaemon(binary, stateDir, log);
		if (!still()) throw new Error("hex-annotations: cancelled");
		tunnel = startTunnel(binary, stateDir, log);
		await ensureEnrolled(names, tunnel, log, still);
		await ensureEndpoint(names, tunnel, served.port);
		if (!still()) throw new Error("hex-annotations: cancelled");
		await ensureIntegration(names, token, log, still);
	} catch (error) {
		await stopAll();
		throw error;
	}
	return { url: names.url, stop: stopAll };
}

/** `typed` as an annotations URL: https (or http for loopback only), no user, path, query or fragment; "" clears it. */
function sourceUrlOf(typed: string): string | undefined {
	const textValue = typed.trim();
	if (textValue === "") return "";
	let url: URL;
	try {
		url = new URL(textValue);
	} catch {
		return undefined;
	}
	if (url.protocol === "http:") {
		if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost" && url.hostname !== "[::1]") return undefined;
	} else if (url.protocol !== "https:") {
		return undefined;
	}
	if (url.username !== "" || url.password !== "") return undefined;
	if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return undefined;
	return url.origin;
}
