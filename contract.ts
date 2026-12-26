// The Hex annotations tools kind (`hex-annotations.tools`): whether a session's agents get the Hex annotations tools
// (`hex_annotations__tools__read`, `hex_annotations__tools__list`), one switch each. The plugin seeds one in Pi, so
// every session has them unless a place hides it or a nearer one overrides it. Data only: every facet imports it.

import type { IdOf } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { hexAnnotationsPlugin } from "./plugin.ts";

/** The Hex annotations tools' switches, in the order Settings shows them. */
export const HEX_SWITCHES = ["read", "list"] as const;

/** The Hex annotations tools: one switch per tool; Use gives the agents those switched on. */
export const HexToolsKind = hexAnnotationsPlugin.thing("tools", toolSwitches(HEX_SWITCHES, "Hex annotations"));

/** A Hex annotations tools thing's id. */
export type HexToolsId = IdOf<typeof HexToolsKind>;
