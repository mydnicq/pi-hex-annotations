// The Hex annotations plugin on the page: its tools kind's page (`switchesPage`: its switches in Settings), the
// source thing's Settings part (the annotations URL) and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, DrawIcon, LinkIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { HEX_SWITCHES, HexSourceKind, HexToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { SOURCE_READ, SourceSettings } from "./source-settings.tsx";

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
	thingPage(self, HexSourceKind, {
		title: messages.message("sourceTitle"),
		icon: LinkIcon,
		views: [],
		configuration: true,
		settings: { component: SourceSettings, read: SOURCE_READ },
	});
});
