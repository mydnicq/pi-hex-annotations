// The Hex annotations plugin's kinds: the tools kind (`hex-annotations.tools`: whether a session's agents get the Hex
// annotations tools, one switch each; the plugin seeds one in Pi) and the source kind (`hex-annotations.source`: the
// mode — local folder, server through execonnect, or client of a URL — the client's URL and the server's status; the
// plugin seeds its one thing in Pi). Data only: every facet imports it.

import { type IdOf, method, obj, oneOf, str, viewer } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { hexAnnotationsPlugin } from "./plugin.ts";

/** The Hex annotations tools' switches, in the order Settings shows them. */
export const HEX_SWITCHES = ["read"] as const;

/** The Hex annotations tools: one switch per tool; Use gives the agents those switched on. */
export const HexToolsKind = hexAnnotationsPlugin.thing("tools", toolSwitches(HEX_SWITCHES, "Hex annotations"));

/** A Hex annotations tools thing's id. */
export type HexToolsId = IdOf<typeof HexToolsKind>;

/** The source's modes: local (this machine's folder), server (serve to remote Pis through execonnect), client (read from a URL). */
export const HEX_MODES = ["local", "server", "client"] as const;
/** A source's mode (see `HEX_MODES`). */
export type HexMode = (typeof HEX_MODES)[number];
export const HexMode = oneOf(...HEX_MODES);

/** Server mode's status: off (any other mode), starting (setting up), online, error. */
export const HEX_STATUSES = ["off", "starting", "online", "error"] as const;
/** Server mode's status (see `HEX_STATUSES`). */
export type HexStatus = (typeof HEX_STATUSES)[number];
export const HexStatus = oneOf(...HEX_STATUSES);

/** The client's URL of an annotations server (a Server mode Pi, like https://hex-annotations.int.exe.xyz); "" none. */
export const SourceUrl = str({ max: 500 });

/** The HTTP answers' `api` version (the loopback server and a Client mode Pi read the same answers). */
export const HEX_API = 2;

/** The execonnect names this plugin uses on exe.dev: the External Connection and the HTTP proxy integration, and the endpoint. */
export const HEX_CONNECTION = "hex-annotations";
export const HEX_INTEGRATION = "hex-annotations";
export const HEX_ENDPOINT = "annotations";

/** How a Client mode Pi addresses a Server mode Pi: the HTTP proxy integration's internal address. */
export const HEX_INTEGRATION_URL = `https://${HEX_INTEGRATION}.int.exe.xyz`;

/**
 * The Hex annotations source thing, one in Pi (seeded when the kind registers, fixed there): the mode (`local` reads this
 * machine's folder; `server` serves it to remote Pis through execonnect; `client` reads the URL of a server), the
 * client's URL (`url`) and the server's status (`status`, `problem`). Read at Viewer; Edit is Admin's.
 */
export const HexSourceKind = hexAnnotationsPlugin.thing("source", {
	version: 1,
	state: { mode: HexMode, url: SourceUrl, status: HexStatus, problem: str() },
	methods: {
		/** Sets the mode: local, server or client. */
		setMode: method(obj({ mode: HexMode }), HexMode),
		/** Sets the client's URL ("" clears it); answers the URL as committed. */
		setUrl: method(obj({ url: SourceUrl }), SourceUrl),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["mode", "url", "status", "problem"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read", "setMode", "setUrl"] },
	},
	input: obj({}),
	seed: { name: "Hex annotations", input: {} },
});
