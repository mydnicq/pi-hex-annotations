// The Hex annotations plugin's texts people see: its kinds' titles and ticks, its tools kind's switches and its
// source thing's Settings part.

import { hexAnnotationsPlugin } from "./plugin.ts";

/** The Hex annotations plugin's texts, by key. */
export const messages = hexAnnotationsPlugin.messages({
	en: {
		kindTitle: "Hex annotations",
		// Its tools kind's Settings (`switchesPage`): the note, what hiding it means, a row per switch.
		toolsNote: "Agents can read the screen captures Hex recorded on the machine where Hex runs.",
		toolsHidden: "Disabled here: agents here and below get no Hex annotations tools.",
		toolRead: "Read a capture: the raw bundle (summary, annotation, images)",
		// Its ticks (`contract.ts`).
		tickRead: "Read",
		tickEdit: "Edit",
		// Its source thing's Settings part (`source-settings.tsx`): the mode, the client's URL, the server's status.
		sourceTitle: "Hex annotations",
		sourceNote:
			"Local: read this machine's folder (~/Library/Application Support/hex/annotations). Server: serve this machine's captures to remote Pis through execonnect. Client: read the URL of a Server mode Pi.",
		mode: "Mode",
		modeLocal: "Local — this machine's folder",
		modeServer: "Server — serve to remote Pis (execonnect)",
		modeClient: "Client — read from a URL",
		sourceUrl: "Annotations URL",
		sourceUrlPlaceholder: "https://hex-annotations-<host>.int.exe.xyz",
		status: "Status",
		statusOff: "Not serving.",
		statusStarting: "Setting up…",
		statusOnline: "Online.",
		statusError: (problem: string) => `Error: ${problem}`,
		serverUrl: (url: string) => `Remote Pis (Client mode) use ${url}.`,
		serverAttach: (name: string) => `Attach each VM on exe.dev: ssh exe.dev integrations attach ${name} vm:<vm>`,
		save: "Save",
		notUrl:
			"Not a URL: use https:// (or http:// only for 127.0.0.1) with a host and no path (for example https://hex-annotations-my-mac.int.exe.xyz).",
	},
});
