// The Hex annotations Settings part: the mode (Local: this machine's folder; Server: serve to remote Pis
// through execonnect; Client: read a Server mode Pi's URL), the client's URL and the server's status. A reader without
// Edit sees the values and no control. Changing the mode or the URL is Admin's.

import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	PickRow,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { HEX_MODES, type HexMode, type HexSourceKind } from "./contract.ts";
import { messages } from "./messages.ts";

/** What the part reads: its registration's `read` (`web.tsx`). */
export const SOURCE_READ = ["mode", "url", "status", "problem", "serveUrl"] as const;

const MODE_MESSAGE: Record<HexMode, "modeLocal" | "modeServer" | "modeClient"> = {
	local: "modeLocal",
	server: "modeServer",
	client: "modeClient",
};

/** The annotations source: its mode, the client's URL and the server's status. */
export function SourceSettings({ held, readOnly }: ThingSettingsProps<typeof HexSourceKind, typeof SOURCE_READ>) {
	const { mode, url, status, problem, serveUrl } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [draft, setDraft] = useState(url);
	useEffect(() => {
		setDraft(url);
	}, [url]);
	const next = draft.trim();
	const dirty = next !== url;

	const pickMode = async (value: HexMode) => {
		if (edit === undefined || action.pending || value === mode) return;
		await action.run((ctx) => edit.setMode({ mode: value }, ctx));
	};
	const saveUrl = async () => {
		if (edit === undefined || action.pending || !dirty) return;
		await action.run((ctx) => edit.setUrl({ url: next }, ctx));
	};
	const options = HEX_MODES.map((value) => ({ value, label: t(MODE_MESSAGE[value]) }));
	const statusText =
		status === "error"
			? t("statusError", problem === "" ? "?" : problem)
			: status === "starting"
				? t("statusStarting")
				: status === "online"
					? t("statusOnline")
					: t("statusOff");
	return (
		<Stack align="stretch" gap="small" data-hex-annotations-source="">
			<RowNote>{t("sourceNote")}</RowNote>
			<RowList>
				{edit === undefined ? (
					<>
						<ValueRow
							data={{ "data-hex-annotations-mode": mode }}
							label={t("mode")}
							description={t(MODE_MESSAGE[mode])}
						/>
						{mode === "client" ? (
							<ValueRow
								data={{ "data-hex-annotations-url": "" }}
								label={t("sourceUrl")}
								description={url === "" ? "—" : url}
							/>
						) : null}
						{mode === "server" ? <ValueRow label={t("status")} description={statusText} /> : null}
					</>
				) : (
					<>
						<PickRow
							data={{ "data-hex-annotations-mode": mode }}
							label={t("mode")}
							value={mode}
							options={options}
							onPick={(value) => void pickMode(value as HexMode)}
						/>
						{mode === "client" ? (
							<InputRow
								data={{ "data-hex-annotations-url": "" }}
								label={t("sourceUrl")}
								placeholder={t("sourceUrlPlaceholder")}
								value={draft}
								onChange={setDraft}
								onSubmit={() => void saveUrl()}
								end={
									<Button
										hierarchy="secondary"
										disabled={!dirty}
										pending={action.pending}
										onClick={() => void saveUrl()}
									>
										{t("save")}
									</Button>
								}
							/>
						) : null}
					</>
				)}
			</RowList>
			{mode === "server" ? (
				<>
					{edit === undefined ? null : <RowNote>{statusText}</RowNote>}
					{serveUrl === "" ? null : (
						<>
							<RowNote>{t("serverUrl", serveUrl)}</RowNote>
							<RowNote>{t("serverAttach", serveUrl.replace(/^https:\/\//, "").split(".")[0])}</RowNote>
						</>
					)}
				</>
			) : null}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
