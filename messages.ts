// The Hex annotations plugin's texts people see: its tools kind's title and switches in Settings.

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
	},
});
