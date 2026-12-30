import { useEffect, useState } from "react";
import { tvGuide } from "./tvGuide";
import { regularEpisodes, type Meta } from "./lifetime";
import type { Item } from "./schema";

export function SeasonProgress({
	show,
	item,
	change,
}: {
	show: string;
	item: Item;
	change: (n: number, available: number) => void;
}) {
	const [guide, set] = useState<Meta | null>();
	const [retry, again] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry explicitly starts another fetch after a provider error.
	useEffect(() => {
		let active = true;
		set(undefined);
		tvGuide(show)
			.then((g) => {
				if (active) set(g);
			})
			.catch(() => {
				if (active) set(null);
			});
		return () => {
			active = false;
		};
	}, [show, retry]);
	if (guide === undefined) return <small role="status">Loading seasons…</small>;
	if (!guide)
		return (
			<button type="button" onClick={() => again(retry + 1)}>
				Retry episode guide
			</button>
		);
	const rows = regularEpisodes(
		{ ...item, events: [], history: undefined },
		guide,
	);
	const progress =
		item.status === "Completed" && !item.history?.unknownEpisodes
			? item.total || regularEpisodes(item, guide).length || item.progress
			: item.progress;
	const seasons = [...new Set(rows.map((e) => e.season))];
	return (
		<label>
			Watched through · {seasons.length}{" "}
			{seasons.length === 1 ? "season" : "seasons"} · {rows.length} episodes
			{guide.partial ? " · partial guide" : ""}
			<select
				value={progress}
				onChange={(e) => change(Number(e.target.value), rows.length)}
			>
				<option value={0}>No episodes watched</option>
				{progress > rows.length && (
					<option value={progress}>{progress} episodes recorded</option>
				)}
				{seasons.map((n) => (
					<optgroup
						key={n}
						label={
							"Season " +
							n +
							" · " +
							rows.filter((e) => e.season === n).length +
							" episodes"
						}
					>
						{rows.map(
							(e, j) =>
								e.season === n && (
									<option key={e.id} value={j + 1}>
										S{n} E{e.number} · {e.title}
										{e.minutes && !e.slot
											? (e.allocated ? " · ≈" : " · ") + e.minutes + " min"
											: ""}
									</option>
								),
						)}
					</optgroup>
				))}
			</select>
		</label>
	);
}
