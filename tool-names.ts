// The agents' Hex annotations tool's installed name: named under the Hex annotations tools kind
// (`hex-annotations.tools`), beside its own make, config and switch, for the worker facet that installs it and the
// texts that name it. Data only.

import { agentKind, agentTool } from "@earendil-works/pi-roam/v1";
import { HexToolsKind } from "./contract.ts";

/** The tool's namespace: the Hex annotations tools kind's. */
export const HEX_TOOLS = agentKind(HexToolsKind.name);

/** `read`: one Hex annotation — the raw proxy of its bundle (summary.md, annotation.json, images). */
export const HEX_READ = agentTool(HexToolsKind.name, "read");
