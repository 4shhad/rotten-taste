import { useRef, useState, useSyncExternalStore } from "react";
import type { ImportJob } from "./importJob";
import { dropped } from "./historyPackage";
import type { Data } from "./schema";
import "./history.css";
export function ImportStatus({
	job,
	settings,
}: {
	job: ImportJob;
	settings: boolean;
}) {
	const { pending, progress, message, busy } = useSyncExternalStore(
		job.subscribe,
		job.snapshot,
	);
	if (
		settings ||
		(!progress &&
			!pending &&
			!message.startsWith("Imported") &&
			!message.startsWith("Error"))
	)
		return null;
	return (
		<aside className="import-status" aria-live="polite">
			<a href="#settings">
				{progress || message || "Importing " + pending?.platform}
			</a>
			{!busy && !pending && (
				<button
					type="button"
					aria-label="Dismiss notification"
					onClick={() => job.dismiss()}
				>
					×
				</button>
			)}
		</aside>
	);
}
export function HistoryImport({ job }: { d: Data; job: ImportJob }) {
	const {
		pending,
		busy,
		message,
		progress,
		committing,
		blocked,
		report,
		processed = 0,
		warnings,
	} = useSyncExternalStore(job.subscribe, job.snapshot);
	const [error, E] = useState(""),
		[drag, G] = useState(false);
	const input = useRef<HTMLInputElement>(null),
		folder = useRef<HTMLInputElement>(null);
	const locked = busy || !!pending || blocked;
	const total = pending?.rows.length || 0;
	function files(e: React.ChangeEvent<HTMLInputElement>) {
		const inputs = Array.from(e.target.files || [], (file) => ({
			file,
			path: file.webkitRelativePath || file.name,
		}));
		e.target.value = "";
		if (inputs.length) {
			E("");
			void job.start(inputs);
		}
	}
	return (
		<section className="history-panel importer" id="history-import">
			<h2>Import Media History</h2>
			<div className="line">
				<a
					href="https://letterboxd.com/settings/data/"
					target="_blank"
					rel="noreferrer"
				>
					Letterboxd export ↗
				</a>
				<a
					href="https://myanimelist.net/panel.php?go=export"
					target="_blank"
					rel="noreferrer"
				>
					MyAnimeList export ↗
				</a>
			</div>
			{!locked && !report && (
				<fieldset
					aria-label="Upload media history"
					className={"import-drop" + (drag ? " over" : "")}
					onDragOver={(e) => {
						e.preventDefault();
						G(true);
					}}
					onDragLeave={() => G(false)}
					onDrop={async (e) => {
						e.preventDefault();
						G(false);
						if (locked) return;
						try {
							E("");
							await job.start(await dropped(e.dataTransfer));
						} catch (err) {
							E(String(err));
						}
					}}
				>
					<div>
						<strong>Drop your export file here</strong>
					</div>
					<div className="line">
						<button type="button" onClick={() => input.current?.click()}>
							Choose files
						</button>
						<button type="button" onClick={() => folder.current?.click()}>
							Choose folder
						</button>
					</div>
					<input
						hidden
						ref={input}
						aria-label="Media history file"
						type="file"
						multiple
						accept=".zip,.csv,.xml,.gz"
						onChange={files}
					/>
					<input
						hidden
						ref={folder}
						aria-label="Media history folder"
						type="file"
						multiple
						{...{ webkitdirectory: "" }}
						onChange={files}
					/>
					<small>
						ZIP, CSV, XML or XML.GZ · 32 MiB. Both platforms are detected
						automatically. Uploading saves to your library as you browse.
						Existing ratings are kept.
					</small>
				</fieldset>
			)}
			{error && <p role="alert">{error}</p>}
			{busy && progress && (
				<div role="status">
					{pending ? (
						<>
							<div className="line">
								<strong>Importing your {pending.platform} history</strong>
								<b>{Math.floor((processed * 100) / Math.max(total, 1))}%</b>
							</div>
							<progress
								aria-label="Import progress"
								value={processed}
								max={total}
							/>
							<small>
								{processed.toLocaleString()} of {total.toLocaleString()} titles
								processed. You can continue browsing.
							</small>
						</>
					) : (
						progress
					)}
				</div>
			)}
			{report && (
				<>
					<h3>Import complete</h3>
					<dl className="detected">
						{Object.entries(report).map(([label, [count]]) => (
							<div key={label}>
								<dt>
									{label === "Watchlist"
										? "Watch Later"
										: label === "Diary"
											? "Diary records"
											: label}
								</dt>
								<dd>{count.toLocaleString()}</dd>
							</div>
						))}
					</dl>
					<p role="status">
						{report.Titles?.[0]
							? "Your library and profile have been automatically updated."
							: "No new catalogue matches."}{" "}
						{report.Titles?.[2] > 0 && (
							<a href="#profile">
								{report.Titles?.[2]} unmatched records saved in Profile
							</a>
						)}
					</p>
					<details>
						<summary>Import report</summary>
						<p>{message}</p>
						{Object.entries(report).map(([label, [a, b, c, f]]) => (
							<small key={label}>
								{label} · {a} imported · {b} skipped · {c} unmatched · {f}{" "}
								failed
							</small>
						))}
						{Array.from(new Set(warnings)).map((w) => (
							<small key={w}>{w}</small>
						))}
					</details>
					<button type="button" onClick={() => job.resetReport()}>
						Import another export
					</button>
				</>
			)}
			{!report && message && <p role="status">{message}</p>}
			{blocked && (
				<button type="button" onClick={() => job.start()}>
					Retry
				</button>
			)}
			{pending && (
				<div className="line">
					{busy ? (
						<button
							type="button"
							disabled={committing}
							onClick={() => job.pause()}
						>
							Pause
						</button>
					) : (
						<>
							{pending.automatic && (
								<button type="button" onClick={() => job.resume()}>
									Resume import
								</button>
							)}
							<button type="button" onClick={() => job.cancel()}>
								Cancel import
							</button>
						</>
					)}
				</div>
			)}
		</section>
	);
}
