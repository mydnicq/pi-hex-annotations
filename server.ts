// The Hex annotations plugin on the server: the `HexAnnotations` remote the agents' tools call, the tools kind's
// switches (`serveToolSwitches`) and the source thing over its store (the mode, the client's URL and the server's
// status). All live in the Pi's server process; the reader is called per tool call, and nothing runs between calls.
//
// The source's mode: `local` reads this machine's folder; `server` reads it too and serves it to remote Pis — a
// loopback HTTP server on a free port, and execonnect (a child process: the tunnel to exe.dev, its External
// Connection, endpoint and HTTP proxy integration set up through `ssh exe.dev`); `client` reads the URL of a
// Server mode Pi.

import { mkdir } from "node:fs/promises";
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
	ensureEndpoint,
	ensureEnrolled,
	ensureIntegration,
	execonnectBinary,
	startTunnel,
	type Tunnel,
} from "./execonnect.ts";
import { messages } from "./messages.ts";
import { HexAnnotations } from "./own.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";
import { listAnnotations, listRemote, readAnnotation, readRemote } from "./reader.ts";
import { serveAnnotations } from "./serve.ts";

/** The Hex annotations tools' switches, a value per thing (`switchesValue`). */
const HexSwitches = hexAnnotationsPlugin.thingValue(HexToolsKind, "switches", switchesValue(HEX_SWITCHES));

/** What the source document holds: its mode, the client's URL, the server's status. */
type SourceState = { mode: HexMode; url: string; status: HexStatus; problem: string };

/** The stored source: the mode, the client's URL and the server's status; one document in Pi. */
const SourceStored = hexAnnotationsPlugin.document("state", {
	schema: obj({ mode: HexMode, url: SourceUrl, status: HexStatus, problem: str() }),
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: (): SourceState => ({ mode: "local", url: "", status: "off", problem: "" }),
});

/** The source store: what the source thing shows and changes, and what the reader follows. */
const HexSourceStore = hexAnnotationsPlugin.local("source-store", {
	version: 2,
	params: {},
	members: {
		mode: HexMode,
		url: SourceUrl,
		status: HexStatus,
		problem: str(),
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
			const clientUrl = () => {
				const url = source.url.value;
				if (url === "")
					throw new Error("hex-annotations: Client mode has no URL: set it in Settings → Hex annotations source");
				return url;
			};
			return {
				read: async ({ annotation, frames }) =>
					source.mode.value === "client"
						? readRemote(clientUrl(), annotation ?? "latest", frames ?? [])
						: readAnnotation(annotation ?? "latest", frames ?? []),
				list: async ({ limit }) =>
					source.mode.value === "client" ? listRemote(clientUrl(), limit ?? 10) : listAnnotations(limit ?? 10),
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

/** What Server mode runs while it is on: its stop. */
type Serving = { stop(): Promise<void> };

/** Serves the source store (with Server mode's engine) and the source thing over it. */
function serveSource(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(HexSourceStore, (_params, self) => {
		const stored = self.document(SourceStored);
		const runtime = self.registry(ServerRuntime);
		const log = (line: string) => console.log(line);
		const mode = self.derive([stored], ([{ mode }]) => mode);

		let serving: Serving | undefined;
		const stopServing = async () => {
			const live = serving;
			serving = undefined;
			if (live !== undefined) await live.stop();
		};

		const setState = async (status: HexStatus, problem: string, ctx: Ctx<PiRoamPrincipal>) => {
			if (stored.value.status === status && stored.value.problem === problem) return;
			await stored.change((draft) => {
				draft.status = status;
				draft.problem = problem;
			}, ctx);
		};

		// On the object's end (a plugin reload or stop): the loopback server and the execonnect child stop.
		self.open(
			async () => ({}),
			async () => {
				await stopServing();
			},
		);

		// Follow the mode: Server mode starts the loopback server and execonnect; any other mode stops them.
		let applied: HexMode | undefined;
		self.on(mode, async (call, ctx) => {
			const next = call.value;
			if (next === applied) return;
			applied = next;
			await stopServing();
			if (next !== "server") {
				await setState("off", "", ctx);
				return;
			}
			try {
				await setState("starting", "", ctx);
				serving = await startServing(runtime.value.dataDir, log);
				await setState("online", "", ctx);
			} catch (error) {
				const problem = error instanceof Error ? error.message : String(error);
				log(`hex-annotations: Server mode failed: ${problem}`);
				await setState("error", problem, ctx);
			}
		});

		return {
			mode,
			url: self.derive([stored], ([{ url }]) => url),
			status: self.derive([stored], ([{ status }]) => status),
			problem: self.derive([stored], ([{ problem }]) => problem),
			setMode: async ({ mode: value }, ctx) => {
				await stored.change((draft) => {
					draft.mode = value;
				}, ctx);
				return value;
			},
			setUrl: async ({ url }, ctx) => {
				const clean = sourceUrlOf(url);
				if (clean === undefined)
					throw invalid("args", `hex-annotations: ${JSON.stringify(url)} is no http(s) URL`, {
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
				setMode: (args, ctx) => store.setMode(args, ctx),
				setUrl: (args, ctx) => store.setUrl(args, ctx),
			};
		},
	});
}

/** Starts Server mode: the loopback HTTP server on a free port, the execonnect child and its exe.dev setup. */
async function startServing(dataDir: string, log: (line: string) => void): Promise<Serving> {
	const dir = path.join(dataDir, "hex-annotations");
	const binDir = path.join(dir, "bin");
	const stateDir = path.join(dir, "execonnect");
	await mkdir(binDir, { recursive: true, mode: 0o700 });
	await mkdir(stateDir, { recursive: true, mode: 0o700 });

	const served = await serveAnnotations(log);
	let tunnel: Tunnel | undefined;
	try {
		const binary = await execonnectBinary(binDir, log);
		tunnel = startTunnel(binary, stateDir, log);
		await ensureEnrolled(tunnel, log);
		await ensureEndpoint(tunnel, served.port);
		await ensureIntegration(log);
	} catch (error) {
		if (tunnel !== undefined) await tunnel.stop();
		await served.close();
		throw error;
	}
	const running = tunnel;
	return {
		stop: async () => {
			await running.stop();
			await served.close();
		},
	};
}

/** `typed` as an annotations URL: http or https, no user, path, query or fragment; "" clears it. */
function sourceUrlOf(typed: string): string | undefined {
	const textValue = typed.trim();
	if (textValue === "") return "";
	let url: URL;
	try {
		url = new URL(textValue);
	} catch {
		return undefined;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
	if (url.username !== "" || url.password !== "") return undefined;
	if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return undefined;
	return url.origin;
}
