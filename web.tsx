// The Hex annotations plugin on the page: its tools kind's page (`switchesPage`: its switches in Settings) and its
// texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, DrawIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { HEX_SWITCHES, HexToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	switchesPage(self, HexToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: DrawIcon,
		switches: HEX_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			read: { label: messages.message("toolRead") },
			list: { label: messages.message("toolList") },
		},
	});
});
