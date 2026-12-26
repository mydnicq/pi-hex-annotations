// The Hex annotations plugin on the server: the `HexAnnotations` remote the agents' tools call (the reader for the
// Mac's annotations folder) and the tools kind's switches (`serveToolSwitches`). Both live in the Pi's server process;
// the reader is called per tool call, and nothing runs between calls.

import { allow, constant, defineFacet, deny, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { HEX_SWITCHES, HexToolsKind } from "./contract.ts";
import { HexAnnotations } from "./own.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";
import { listAnnotations, readAnnotation } from "./reader.ts";

/** The Hex annotations tools' switches, a value per thing (`switchesValue`). */
const HexSwitches = hexAnnotationsPlugin.thingValue(HexToolsKind, "switches", switchesValue(HEX_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, HexToolsKind, HEX_SWITCHES, HexSwitches);
	host.serve(
		HexAnnotations,
		() => ({
			read: async ({ annotation, frames }) => readAnnotation(annotation ?? "latest", frames ?? []),
			list: async ({ limit }) => listAnnotations(limit ?? 10),
		}),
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
