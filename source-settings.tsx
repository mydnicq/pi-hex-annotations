// The Hex annotations source's Settings part: the annotations URL — empty reads this machine's folder, a URL reads
// that server (an execonnect endpoint, like https://hex-annotations.int.exe.xyz). The reader follows the saved URL
// from the next call on. A reader without Edit sees the URL and no control. The field saves on Enter or Save; a
// refusal stays for correction.

import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	LinkIcon,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { HexSourceKind } from "./contract.ts";
import { messages } from "./messages.ts";

/** What the part reads: its registration's `read` (`web.tsx`). */
export const SOURCE_READ = ["url"] as const;

/** The annotations URL, changed in place where Edit is granted (and the part not shown read only). */
export function SourceSettings({ held, readOnly }: ThingSettingsProps<typeof HexSourceKind, typeof SOURCE_READ>) {
	const { url } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [draft, setDraft] = useState(url);
	useEffect(() => {
		setDraft(url);
	}, [url]);
	const next = draft.trim();
	const dirty = next !== url;
	const save = async () => {
		if (edit === undefined || action.pending || !dirty) return;
		await action.run((ctx) => edit.setUrl({ url: next }, ctx));
	};
	return (
		<Stack align="stretch" gap="small" data-hex-annotations-source="">
			<RowNote>{t("sourceNote")}</RowNote>
			<RowList>
				{edit === undefined ? (
					<ValueRow
						data={{ "data-hex-annotations-url": "" }}
						Icon={LinkIcon}
						label={t("sourceUrl")}
						description={url === "" ? t("sourceLocal") : url}
					/>
				) : (
					<InputRow
						data={{ "data-hex-annotations-url": "" }}
						label={t("sourceUrl")}
						placeholder="https://hex-annotations.int.exe.xyz"
						value={draft}
						onChange={setDraft}
						onSubmit={() => void save()}
						end={
							<Button
								hierarchy="secondary"
								disabled={!dirty}
								pending={action.pending}
								onClick={() => void save()}
							>
								{t("save")}
							</Button>
						}
					/>
				)}
			</RowList>
			<ErrorLine text={action.error} />
			{edit === undefined ? null : <RowNote>{url === "" ? t("sourceLocal") : t("sourceRemote", url)}</RowNote>}
		</Stack>
	);
}
