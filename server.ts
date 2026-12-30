// The Hex annotations plugin on the server: the `HexAnnotations` remote the agents' tools call, the tools kind's
// switches (`serveToolSwitches`) and the source thing over its store (the annotations URL). All live in the Pi's
// server process; the reader is called per tool call, and nothing runs between calls.
//
// The URL the reader calls: the source thing's `url` when set, else `HEX_ANNOTATIONS_URL`, else none (read this
// machine's folder).

import {
	allow,
	constant,
	defineFacet,
	deny,
	type FacetHost,
	invalid,
	method,
	obj,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { HEX_SWITCHES, HexSourceKind, HexToolsKind, SourceUrl } from "./contract.ts";
import { messages } from "./messages.ts";
import { HexAnnotations } from "./own.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";
import { listAnnotations, readAnnotation } from "./reader.ts";

/** The Hex annotations tools' switches, a value per thing (`switchesValue`). */
const HexSwitches = hexAnnotationsPlugin.thingValue(HexToolsKind, "switches", switchesValue(HEX_SWITCHES));

/** The stored source: the annotations URL, "" for this machine's folder; one document in Pi. */
const SourceStored = hexAnnotationsPlugin.document("source", {
	schema: obj({ url: SourceUrl }),
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ url: "" }),
});

/** The source store: the URL, and its change (the source thing's `setUrl`). */
const HexSourceStore = hexAnnotationsPlugin.local("source-store", {
	version: 1,
	params: {},
	members: {
		url: SourceUrl,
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
				read: async ({ annotation, frames }) =>
					readAnnotation(
						annotation ?? "latest",
						frames ?? undefined,
						undefined,
						sourceUrlInEffect(source.url.value),
					),
				list: async ({ limit }) => listAnnotations(limit ?? 10, undefined, sourceUrlInEffect(source.url.value)),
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

/** Serves the source store, and the source thing over it (its `url` and `setUrl`). */
function serveSource(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(HexSourceStore, (_params, self) => {
		const stored = self.document(SourceStored);
		return {
			url: self.derive([stored], ([{ url }]) => url),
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
				url: () => store.url,
				setUrl: (args, ctx) => store.setUrl(args, ctx),
			};
		},
	});
}

/** `typed` as an annotations URL: http or https, no user, path, query or fragment; "" for this machine's folder. */
export function sourceUrlOf(typed: string): string | undefined {
	const text = typed.trim();
	if (text === "") return "";
	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return undefined;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
	if (url.username !== "" || url.password !== "") return undefined;
	if (url.pathname !== "/" || url.search !== "" || url.hash !== "") return undefined;
	return url.origin;
}

/** The URL the reader calls: the source thing's URL when set, else `HEX_ANNOTATIONS_URL`, else none (local). */
function sourceUrlInEffect(configured: string): string | undefined {
	if (configured !== "") return configured;
	const env = process.env.HEX_ANNOTATIONS_URL?.trim().replace(/\/+$/, "") ?? "";
	return env === "" ? undefined : env;
}
