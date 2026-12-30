import { useSyncExternalStore } from "react";
import { categories, hours, expanded, type Group } from "./lifetime";
import { timeSource } from "./timeQueue";
import type { Data } from "./schema";
export function Lifetime({ d }: { d: Data }) {
	const source = timeSource(d);
	const { value: result, pending } = useSyncExternalStore(
		source.subscribe,
		source.snapshot,
		source.snapshot,
	);
	return (
		<section className="history-panel lifetime">
			<div className="line">
				<h2>Lifetime media time</h2>
				<details>
					<summary aria-label="How time is estimated">About estimates</summary>
					<p>
						Recorded sessions take priority. Episode times follow catalogue
						order unless logged individually. Missing times use a title average
						when available. Suspected broadcast slots use an estimated 75% of
						the slot, or 24 minutes for standard TV anime in a 30-minute slot.
						Other standard TV anime may use 24 minutes when no runtime is known.
						Specials count only when logged.
					</p>
					<p>
						Books use word counts, then 250 words per page or edition reading
						minutes. Without an edition, a sole edition or the median of closely
						agreeing editions can be used. Manga uses supplied pages or
						approximately 10 pages per short or web chapter, 19 standard, 45
						monthly, 50 per one-shot or 180 per volume. Adjust reading speeds in
						Settings. Unresolved time is excluded. Months are 30 days and years
						are 365 days.
					</p>
				</details>
			</div>
			{!result.total && result.missing > 0 ? (
				<p>Waiting for runtime or reading data</p>
			) : (
				<>
					<strong>
						{hours(result.total)} {result.total === 3600 ? "hour" : "hours"}
					</strong>
					<div>({expanded(result.total)})</div>
				</>
			)}
			<dl>
				{(Object.keys(categories) as Group[]).map((k) => (
					<div key={k}>
						<dt>{categories[k]}</dt>
						<dd>
							{!result.sums[k] && result.unresolved[k]
								? "—"
								: hours(result.sums[k]) + " h"}
						</dd>
					</div>
				))}
			</dl>
			<small>
				{result.quality.estimate > 0 &&
					"Includes estimated reading or viewing time. "}
				{result.missing > 0 && result.missing + " missing durations. "}
				{pending > 0 && "Updating in the background · " + pending}
			</small>
		</section>
	);
}
