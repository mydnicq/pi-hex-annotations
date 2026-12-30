// The Hex annotations plugin's kinds: the tools kind (`hex-annotations.tools`: whether a session's agents get the
// Hex annotations tools, one switch each; the plugin seeds one in Pi) and the source kind (`hex-annotations.source`:
// the URL of an annotations server — an execonnect endpoint — that the reader calls instead of this machine's folder;
// the plugin seeds its one thing in Pi). Data only: every facet imports it.

import { type IdOf, method, obj, str, viewer } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";

/** The Hex annotations tools' switches, in the order Settings shows them. */
export const HEX_SWITCHES = ["read", "list"] as const;

/** The Hex annotations tools: one switch per tool; Use gives the agents those switched on. */
export const HexToolsKind = hexAnnotationsPlugin.thing("tools", toolSwitches(HEX_SWITCHES, "Hex annotations"));

/** A Hex annotations tools thing's id. */
export type HexToolsId = IdOf<typeof HexToolsKind>;

/**
 * An annotations server's address (an execonnect endpoint, like https://hex-annotations.int.exe.xyz); "" reads this
 * machine's folder.
 */
export const SourceUrl = str({ max: 500 });

/**
 * The Hex annotations source: the URL the reader calls instead of this machine's folder (`url`; "" for the folder).
 * One in Pi, seeded when the kind registers, fixed there. Read at Viewer; Edit is Admin's, for the URL decides where
 * every session reads its captures.
 */
export const HexSourceKind = hexAnnotationsPlugin.thing("source", {
	version: 1,
	state: { url: SourceUrl },
	methods: {
		/** Replaces the URL ("" reads this machine's folder); answers the URL as committed. */
		setUrl: method(obj({ url: SourceUrl }), SourceUrl),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["url"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read", "setUrl"] },
	},
	input: obj({}),
	seed: { name: "Hex annotations source", input: {} },
});
