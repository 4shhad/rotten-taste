import { tvGuide } from "./tvGuide";
import { useEffect, useState } from "react";
import { api } from "./domain";
type Episode = {
	id: number;
	season: number | null;
	number: number | null;
	title: string;
	date: string;
	url: string;
	minutes: number | null;
};
const label = (e: Episode) =>
	[
		e.season === null ? "" : "S" + e.season,
		e.number === null ? "Special" : "E" + e.number,
		e.title,
	]
		.filter(Boolean)
		.join(" ");
export function EpisodePicker({
	show,
	television,
	onSelect,
	onRuntime,
}: {
	show: string;
	television: boolean;
	onSelect: (id: number | undefined, text: string) => void;
	onRuntime: (minutes: number) => void;
}) {
	const [list, setList] = useState<Episode[]>(),
		[status, setStatus] = useState("idle"),
		[id, pick] = useState(0),
		[season, filter] = useState("");
	useEffect(() => {
		if (status !== "loading") return;
		const c = new AbortController();
		(television
			? tvGuide("tvmaze:" + show).then(
					(g) =>
						(g.episodes || [])
							.filter(
								(e) =>
									e.date && e.date <= new Date().toISOString().slice(0, 10),
							)
							.map((e) => ({
								...e,
								minutes: e.slot || e.allocated ? null : e.minutes,
							})) as Episode[],
				)
			: api("episodes?show=" + show, undefined, c.signal)
		)
			.then((items: Episode[]) => {
				if (c.signal.aborted) return;
				setList(items);
				setStatus(items.length ? "ready" : "empty");
			})
			.catch(() => {
				if (!c.signal.aborted) setStatus("error");
			});
		return () => c.abort();
	}, [show, status, television]);
	const selected = list?.find((e) => e.id === id);
	function change(n: number) {
		pick(n);
		const e = list?.find((v) => v.id === n);
		onSelect(e?.id, e ? label(e) : "");
	}
	return (
		<section className="episodePicker">
			{status === "ready" ? (
				<>
					<div className="fields">
						<label>
							Season
							<select
								aria-label="Season"
								value={season}
								onChange={(e) => {
									filter(e.target.value);
									change(0);
								}}
							>
								<option value="">All seasons</option>
								{[...new Set(list?.map((e) => e.season ?? "Special"))].map(
									(s) => (
										<option key={s}>{s}</option>
									),
								)}
							</select>
						</label>
						<label>
							Episode
							<select
								aria-label="Episode"
								value={id}
								onChange={(e) => change(Number(e.target.value))}
							>
								<option value="0">Manual session</option>
								{list
									?.filter(
										(e) => !season || String(e.season ?? "Special") === season,
									)
									.map((e) => (
										<option key={e.id} value={e.id}>
											{label(e)}
										</option>
									))}
							</select>
						</label>
					</div>
					{selected && (
						<div className="line">
							<small>
								{selected.date}{" "}
								{selected.url && (
									<a href={selected.url} target="_blank" rel="noreferrer">
										TVmaze ↗
									</a>
								)}
							</small>
							{selected.minutes !== null ? (
								<button
									type="button"
									onClick={() => onRuntime(selected.minutes as number)}
								>
									Use episode runtime · {selected.minutes} min
								</button>
							) : (
								<small>Runtime unknown</small>
							)}
						</div>
					)}
				</>
			) : (
				<>
					<button
						type="button"
						disabled={status === "loading"}
						onClick={() => setStatus("loading")}
					>
						{status === "loading"
							? "Loading episodes…"
							: television
								? "Find an episode"
								: "Find an episode on TVmaze"}
					</button>
					{status === "error" && (
						<p role="status">
							Episodes unavailable. You can still log a session below.
						</p>
					)}
					{status === "empty" && (
						<p>No listed episodes. You can still log a session below.</p>
					)}
				</>
			)}
		</section>
	);
}
