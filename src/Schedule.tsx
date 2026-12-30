import { useEffect, useState } from "react";
import { api, blank, day } from "./domain";
import type { Data, Item } from "./schema";
type Episode = {
	episode: number;
	air: string;
	name: string;
	season: number | null;
	number: number | null;
	minutes: number | null;
	network: string;
	show: Item;
};
export function Schedule({
	d,
	date,
	edit,
}: {
	d: Data;
	date: string;
	edit: (i: Item) => void;
}) {
	const [country, setCountry] = useState("IN"),
		[rows, setRows] = useState<Episode[]>(),
		[err, failed] = useState(false),
		[only, filter] = useState(false);
	useEffect(() => {
		const controller = new AbortController();
		setRows(undefined);
		failed(false);
		api(
			"schedule?country=" + country + "&date=" + date,
			undefined,
			controller.signal,
		)
			.then((r) => {
				if (!controller.signal.aborted) setRows(r);
			})
			.catch(() => {
				if (!controller.signal.aborted) failed(true);
			});
		return () => controller.abort();
	}, [date, country]);
	const titles = new Map(d.items.map((i) => [i.id, i]));
	const visible = rows?.filter((e) => !only || titles.has(e.show.id));
	const clock = new Intl.DateTimeFormat("en", {
		timeZone: d.prefs.zone,
		dateStyle: "medium",
		timeStyle: "short",
	});
	return (
		<section>
			<h2>TV broadcast schedule</h2>
			<div className="line">
				<select
					aria-label="Broadcast market"
					value={country}
					onChange={(e) => setCountry(e.target.value)}
				>
					{Object.entries({
						IN: "India",
						JP: "Japan",
						US: "United States",
						GB: "United Kingdom",
						CA: "Canada",
						AU: "Australia",
						KR: "South Korea",
						DE: "Germany",
						FR: "France",
					}).map(([id, name]) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
				</select>
				<label>
					<input
						type="checkbox"
						checked={only}
						onChange={() => filter(!only)}
					/>{" "}
					Saved series only
				</label>
			</div>
			<p>
				Broadcast day {date} in the selected market. Times shown in{" "}
				{d.prefs.zone}. <a href="https://www.tvmaze.com/api#schedule">TVmaze</a>{" "}
				does not cover all regions or streaming releases.
			</p>
			{err ? (
				<p>Schedule unavailable. Your diary still works.</p>
			) : !visible ? (
				<p role="status">Checking broadcasts…</p>
			) : !visible.length ? (
				<p>No matching broadcasts reported.</p>
			) : (
				visible.map((e) => (
					<div key={e.episode} className="line rule">
						<button
							type="button"
							onClick={() =>
								edit(
									titles.get(e.show.id) || {
										...blank(e.show.category, day(d.prefs)),
										...e.show,
										detail: [
											e.season != null ? "S" + e.season : "",
											e.number != null ? "E" + e.number : "",
										].join(" "),
									},
								)
							}
						>
							{e.show.title}
						</button>
						{e.name} · {e.air ? clock.format(new Date(e.air)) : "Time unknown"}{" "}
						{e.minutes != null ? " · " + e.minutes + " min" : ""}{" "}
						<a href={e.show.url}>{e.network || "TVmaze"} ↗</a>
					</div>
				))
			)}
		</section>
	);
}
