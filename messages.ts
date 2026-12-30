// The Hex annotations plugin's texts people see: its kinds' titles and ticks, its tools kind's switches and its
// source thing's Settings part.

import { hexAnnotationsPlugin } from "./plugin.ts";

/** The Hex annotations plugin's texts, by key. */
export const messages = hexAnnotationsPlugin.messages({
	en: {
		kindTitle: "Hex annotations",
		// Its tools kind's Settings (`switchesPage`): the note, what hiding it means, a row per switch.
		toolsNote: "Agents can read the screen captures Hex recorded on this Mac.",
		toolsHidden: "Disabled here: agents here and below get no Hex annotations tools.",
		toolRead: "Read a capture: summary, marks, images",
		toolList: "List recent captures",
		// Its ticks (`contract.ts`).
		tickRead: "Read",
		tickEdit: "Edit",
		// Its source thing's Settings part (`source-settings.tsx`): where the reader gets the annotations.
		sourceTitle: "Hex annotations source",
		sourceNote:
			"Where the reader gets the captures. Empty: this machine's folder (~/Library/Application Support/hex/annotations). A URL: an annotations server, for example an execonnect endpoint.",
		sourceUrl: "Annotations URL",
		sourceLocal: "Reading this machine's folder.",
		sourceRemote: (url: string) => `Reading from ${url}.`,
		save: "Save",
		notUrl:
			"Not a URL: use http:// or https:// with a host and no path (for example https://hex-annotations.int.exe.xyz).",
	},
});
