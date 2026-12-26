// The agents' Hex annotations tools' installed names: named under the Hex annotations tools kind
// (`hex-annotations.tools`), beside its own make, config and switch, for the worker facet that installs them and the
// texts that name them. Data only.

import { agentKind, agentTool } from "@earendil-works/pi-roam/v1";
import { HexToolsKind } from "./contract.ts";

/** The tools' namespace: the Hex annotations tools kind's. */
export const HEX_TOOLS = agentKind(HexToolsKind.name);

/** `read`: one Hex annotation's summary, marks and images. */
export const HEX_READ = agentTool(HexToolsKind.name, "read");

/** `list`: the newest Hex annotations. */
export const HEX_LIST = agentTool(HexToolsKind.name, "list");
