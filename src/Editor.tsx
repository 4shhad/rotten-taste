import { SeasonProgress } from "./SeasonProgress";
import { EpisodePicker } from "./EpisodePicker";
import { artwork } from "./film-selection";
import { useRef, useState, useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Item, Data } from "./schema";
import {
	api,
	blank,
	statuses,
	uid,
	day,
	type Category,
	signals,
} from "./domain";
import { Cover, Source } from "./Browse";
export function Dialog({
	children,
	close,
}: {
	children: ReactNode;
	close: () => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		ref.current?.showModal();
	}, []);
	return (
		<dialog ref={ref} onCancel={close}>
			<button
				type="button"
				className="close"
				aria-label="Close"
				onClick={close}
			>
				<X />
			</button>
			{children}
		</dialog>
	);
}
export function Upload({
	set,
	label = "Cover",
}: {
	set: (s: string) => void;
	label?: string;
}) {
	return (
		<label>
			{label} · JPG, PNG or WebP under 280 KB
			<input
				type="file"
				accept="image/jpeg,image/png,image/webp"
				onChange={(e) => {
					const f = e.target.files?.[0];
					if (!f) return;
					if (f.size > 280000 || !/^image\/(jpeg|png|webp)$/.test(f.type))
						return alert("Choose a smaller JPEG, PNG or WebP.");
					const r = new FileReader();
					r.onload = () => set(String(r.result));
					r.readAsDataURL(f);
				}}
			/>
		</label>
	);
}
export function Editor({
	item,
	quick,
	cats,
	d,
	save,
	close,
}: {
	item: Item;
	quick: boolean;
	cats: Category[];
	d: Data;
	save: (d: Data) => void;
	close: () => void;
}) {
	const [chosenTracks, chooseTracks] = useState<number[]>([]);
	const [vinyl, slide] = useState(false);
	const [i, set] = useState(item),
		[simple, toggle] = useState(quick),
		[hidden, reveal] = useState(item.spoiler),
		[log, logSet] = useState(false);
	const [tv, details] = useState<{
		url: string;
		cover: string;
		overview: string;
	} | null>(null);
	useEffect(() => {
		details(null);
		if (simple || !/^tvmaze:[1-9]\d{0,8}$/.test(item.id)) return;
		const abort = new AbortController();
		api("television?show=" + item.id.slice(7), undefined, abort.signal)
			.then((data) => {
				if (!abort.signal.aborted) details(data);
			})
			.catch(() => {});
		return () => abort.abort();
	}, [item.id, simple]);
	const [evt, eventSet] = useState({
		date: day(d.prefs),
		kind: "Session",
		minutes: "",
		estimate: false,
		quantity: "1",
		context: "",
		episode: undefined as number | undefined,
	});
	const primary = item.events.findLast((e) => e.text && e.text === item.review);
	const [runtimeFrom, rememberRuntime] = useState<number>();
	function amend(id: string, patch: Partial<Item["events"][number]>) {
		set((current) => ({
			...current,
			events: current.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
		}));
	}
	const update = (a: Partial<Item>) => set({ ...i, ...a }),
		exists = d.items.some((x) => x.id === i.id),
		c = cats.find((x) => x.id === i.category) || cats[0];
	function field(k: keyof Item, label: string, type = "text") {
		return (
			<label>
				{label}
				<input
					type={type}
					required={k === "title"}
					value={String(i[k] ?? "")}
					onChange={(e) => {
						if (k === "tracks") chooseTracks([]);
						update({ [k]: e.target.value });
					}}
				/>
			</label>
		);
	}
	function area(k: keyof Item, label: string) {
		return (
			<label>
				{label}
				<textarea
					rows={3}
					value={String(i[k] || "")}
					onChange={(e) => {
						if (k === "tracks") chooseTracks([]);
						update({ [k]: e.target.value });
					}}
				/>
			</label>
		);
	}
	function remove() {
		if (confirm("Remove this title, its logs and list memberships?"))
			save({
				...d,
				items: d.items
					.filter((x) => x.id !== i.id)
					.map((x) =>
						x.albumId === i.id
							? { ...x, albumId: undefined, trackNumber: undefined }
							: x,
					),
				lists: d.lists.map((l) => ({
					...l,
					items: l.items.filter((x) => x.id !== i.id),
				})),
			});
	}
	const changedOrder = i.tracks !== item.tracks || i.category !== item.category;
	const attached = d.items.filter((r) => r.albumId === i.id);
	const linked = new Set(
		changedOrder ? [] : attached.map((r) => r.trackNumber),
	);
	const tracks =
		i.category === "albums"
			? i.tracks?.split("\n").map((t) => t.trim()) || []
			: [];
	const related = d.items.filter(
		(r) =>
			r.id !== i.id &&
			(r.albumId === i.id ||
				i.albumId === r.id ||
				signals(r).some((s) => signals(i).includes(s))),
	);
	return (
		<Dialog close={close}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (!i.title.trim()) return alert("Enter a title.");
					const result = {
						...i,
						...(i.status === "Completed" &&
						item.status !== "Completed" &&
						["tv", "anime"].includes(i.category)
							? {
									history: {
										keys: [],
										...i.history,
										completedOn: day(d.prefs),
									},
								}
							: {}),
						title: i.title.trim(),
						events: log
							? [
									...i.events,
									{
										...evt,
										id: uid(),
										minutes: evt.minutes === "" ? null : +evt.minutes,
										quantity: +evt.quantity,
									},
								]
							: i.events,
					};
					if (primary)
						result.events = result.events.map((e) =>
							e.id === primary.id
								? {
										...e,
										text: i.review || undefined,
										reviewSpoiler: i.spoiler,
									}
								: e,
						);
					const songs = tracks.flatMap((title, k) =>
						chosenTracks.includes(k + 1) && !linked.has(k + 1) && title
							? [
									{
										...blank("songs", day(d.prefs)),
										title,
										creator: result.creator,
										year: result.year,
										detail: result.title,
										albumId: result.id,
										trackNumber: k + 1,
										source: "Album track",
									},
								]
							: [],
					);
					save({
						...d,
						items: [
							...songs,
							...(exists
								? d.items.map((x) =>
										x.id === result.id
											? result
											: changedOrder && x.albumId === i.id
												? { ...x, albumId: undefined, trackNumber: undefined }
												: x,
									)
								: [result, ...d.items]),
						],
					});
				}}
			>
				<div className="line head">
					{i.category === "albums" ? (
						<button
							type="button"
							className="vinylDetail"
							aria-label="Slide record"
							aria-pressed={vinyl}
							onClick={() => slide(!vinyl)}
						>
							<Cover item={i} />
						</button>
					) : (
						(artwork(i) || tv?.cover) && (
							<Cover
								eager
								item={i.cover || !tv?.cover ? i : { ...i, cover: tv.cover }}
							/>
						)
					)}
					<div>
						<small>
							{c.name} · {i.year} <Source i={i} />
						</small>
						<h2>{i.title || "New entry"}</h2>
						{i.creator}
					</div>
				</div>
				{tv && !simple && (
					<details>
						<summary>Series information from TMDB</summary>
						<p>{tv.overview}</p>
						<a href={tv.url} target="_blank" rel="noreferrer">
							View on TMDB ↗
						</a>
						{tv.cover && tv.cover !== i.cover && (
							<button
								type="button"
								onClick={() =>
									update({ cover: tv.cover, original: i.original ?? i.cover })
								}
							>
								Use TMDB poster
							</button>
						)}
					</details>
				)}
				<div className="fields">
					{!simple && (
						<>
							{(i.source === "Manual" || item.category === "unmatched") && (
								<label>
									Category
									<select
										value={i.category}
										onChange={(e) => {
											const category = e.target.value;
											if (
												item.category === "unmatched" &&
												item.source === "Letterboxd" &&
												["anime", "tv"].includes(category)
											) {
												update({
													category,
													progress: 0,
													history: { ...item.history!, unknownEpisodes: true },
												});
											} else update({ category });
										}}
									>
										{item.category === "unmatched" && (
											<option value="unmatched">Unmatched</option>
										)}
										{cats.map((x) => (
											<option key={x.id} value={x.id}>
												{x.name}
											</option>
										))}
									</select>
								</label>
							)}
							{field("title", "Title")}
						</>
					)}
					<label>
						Status
						<select
							value={i.status}
							onChange={(e) =>
								update({
									status: e.target.value as Item["status"],
									...(i.history || i.id.startsWith("letterboxd:")
										? {
												history: { keys: [], ...i.history, statusEdited: true },
											}
										: {}),
								})
							}
						>
							{statuses.map((s) => (
								<option key={s} value={s}>
									{s === "Active" ? c.verb : s}
								</option>
							))}
						</select>
					</label>
					<label>
						Progress · {c.unit}
						<input
							type="number"
							min="0"
							step="any"
							value={i.progress}
							onChange={(e) => update({ progress: +e.target.value })}
						/>
					</label>
					{i.category === "tv" && /^tvmaze:[1-9]\d*$/.test(i.id) && (
						<SeasonProgress
							key={i.id}
							show={i.id}
							item={i}
							change={(progress, available) =>
								update({
									progress,
									...(i.history?.unknownEpisodes && progress
										? { history: { ...i.history, unknownEpisodes: false } }
										: {}),
									...(i.status === "Completed" && progress < available
										? { status: "Active" }
										: {}),
									...(progress && i.status === "Planned"
										? { status: "Active" }
										: {}),
								})
							}
						/>
					)}
					{!simple && (
						<>
							<label>
								Total · {c.unit}
								<input
									type="number"
									min="0"
									value={i.total ?? ""}
									onChange={(e) =>
										update({ total: e.target.value ? +e.target.value : null })
									}
								/>
							</label>
							{field("detail", c.field || "Details")}
							{["manga", "books", "anime", "tv"].includes(i.category) && (
								<details>
									<summary>Lifetime time and repeats</summary>
									{(i.category === "manga"
										? [
												["volumes", "Volumes read"],
												["volumeTotal", "Total volumes"],
												["pagesRead", "Pages read"],
												["pages", "Total pages"],
												["format", "Format (standard, web, monthly, one-shot)"],
											]
										: i.category === "books"
											? [
													["wordCount", "Word count"],
													["readingMinutes", "Edition reading minutes"],
												]
											: [["format", "Format (TV, movie, OVA, ONA, special)"]]
									)
										.concat([
											[
												"repeats",
												"Extra full passes (excluding separate logs)",
											],
										])
										.map(([key, label]) => (
											<label key={key}>
												{label}
												<input
													type={key === "format" ? "text" : "number"}
													min="0"
													value={String(
														i.history?.[
															key as keyof NonNullable<Item["history"]>
														] ?? "",
													)}
													onChange={(e) =>
														update({
															history: {
																keys: [],
																...i.history,
																[key]:
																	e.target.value === ""
																		? undefined
																		: key === "format"
																			? e.target.value
																			: +e.target.value,
															},
														})
													}
												/>
											</label>
										))}
								</details>
							)}
							<label>
								Rating / 10
								<select
									value={i.rating ?? ""}
									onChange={(e) =>
										update({ rating: e.target.value ? +e.target.value : null })
									}
								>
									<option value="">Unrated</option>
									{Array.from({ length: 19 }, (_, j) => 10 - j / 2).map(
										(value) => (
											<option key={value}>{value}</option>
										),
									)}
								</select>
							</label>
							<label>
								<input
									type="checkbox"
									checked={i.fav}
									onChange={() => update({ fav: !i.fav })}
								/>{" "}
								Favourite
							</label>
						</>
					)}
				</div>
				{!simple && (
					<>
						{tracks.length > 0 && (
							<details>
								<summary>Track list</summary>
								<p>
									Select tracks to save as planned songs. Listening time is
									logged separately.
								</p>
								<ol>
									{tracks.map((t, k) => (
										<li key={t + String(k)}>
											<label>
												<input
													type="checkbox"
													disabled={linked.has(k + 1) || !t || t.length > 500}
													checked={
														linked.has(k + 1) || chosenTracks.includes(k + 1)
													}
													onChange={(e) =>
														chooseTracks(
															e.target.checked
																? [...chosenTracks, k + 1]
																: chosenTracks.filter((n) => n !== k + 1),
														)
													}
												/>{" "}
												{t}
												{linked.has(k + 1) ? " · saved" : ""}
											</label>
										</li>
									))}
								</ol>
							</details>
						)}
						{i.history && (
							<details>
								<summary>History and original dates</summary>
								{Object.entries({
									Imported: i.history.imported,
									"Marked watched": i.history.marked,
									Rated: i.history.rated,
									Liked: i.history.liked,
									"Added to watchlist": i.history.listed,
									Started: i.history.started,
									Finished: i.history.finished,
								}).map(([name, v]) =>
									v ? (
										<div key={name}>
											{name} · {v}
										</div>
									) : null,
								)}
							</details>
						)}
						{primary && (
							<small>
								{primary.published ? "Published " + primary.published : ""}
								{primary.reviewRating
									? " · " + primary.reviewRating + "/10"
									: ""}
							</small>
						)}
						{hidden ? (
							<button type="button" onClick={() => reveal(false)}>
								Reveal spoiler review
							</button>
						) : (
							area("review", "Review")
						)}
						<label>
							<input
								type="checkbox"
								checked={i.spoiler}
								onChange={() => update({ spoiler: !i.spoiler })}
							/>{" "}
							Contains spoilers
						</label>
						{i.review && (
							<button
								type="button"
								onClick={() => {
									update({ review: "", spoiler: false });
									reveal(false);
								}}
							>
								Delete review
							</button>
						)}
						{i.events
							.filter((e) => e.text && e.id !== primary?.id)
							.map((e) => (
								<details key={e.id}>
									<summary>
										{e.reviewSpoiler ? "Spoiler review" : "Review"}{" "}
										{e.published || ""}{" "}
										{e.reviewRating ? e.reviewRating + "/10" : ""}
									</summary>
									<textarea
										aria-label="Historical review"
										rows={5}
										value={e.text}
										onChange={(x) => amend(e.id, { text: x.target.value })}
									/>
									<button
										type="button"
										onClick={() => amend(e.id, { text: undefined })}
									>
										Delete historical review
									</button>
								</details>
							))}
						<details>
							<summary>Metadata, artwork and private notes</summary>
							<div className="fields">
								{field("year", "Year")}
								{field("creator", "Creator / artist")}
								{field("genres", "Genres")}
								{field("tags", "Tags, comma separated")}
								{field("release", "Release date", "date")}
								{field("added", "Added", "date")}
								<label>
									Runtime in minutes
									<input
										type="number"
										min="0"
										step="any"
										value={i.runtime ?? ""}
										onChange={(e) =>
											update({
												runtime: e.target.value ? +e.target.value : undefined,
											})
										}
									/>
								</label>
							</div>
							{i.category === "albums" && area("tracks", "Track list")}
							{area("notes", "Private notes")}
							{area("quote", "Favourite quotes · private")}
							<Upload
								set={(cover) =>
									update({ cover, original: i.original ?? i.cover })
								}
							/>
							{i.original !== undefined && (
								<button
									type="button"
									onClick={() =>
										update({ cover: i.original, original: undefined })
									}
								>
									Restore cover
								</button>
							)}
						</details>
						{related.length > 0 && (
							<details>
								<summary>Related in your library</summary>
								{related.map((r) => (
									<p key={r.id}>{r.title}</p>
								))}
							</details>
						)}
						{d.lists.length > 0 && (
							<p>
								Manage list membership in <a href="#collections">Collections</a>
							</p>
						)}
						{i.events.map((ev) => (
							<details key={ev.id}>
								<summary>
									{ev.date} · {ev.kind} · {ev.context || ""} {ev.minutes ?? "?"}{" "}
									min
								</summary>
								<div className="fields">
									<label>
										Log date
										<input
											type="date"
											required
											value={ev.date}
											onChange={(e) => amend(ev.id, { date: e.target.value })}
										/>
									</label>
									<label>
										Logged minutes
										<input
											type="number"
											min="0"
											step="any"
											value={ev.minutes ?? ""}
											onChange={(e) =>
												amend(ev.id, {
													minutes:
														e.target.value === ""
															? null
															: Number(e.target.value),
												})
											}
										/>
									</label>
									<label>
										Logged quantity · {c.unit}
										<input
											type="number"
											min="0"
											step="any"
											required
											value={ev.quantity}
											onChange={(e) =>
												amend(ev.id, { quantity: Number(e.target.value) })
											}
										/>
									</label>
									<label>
										<input
											type="checkbox"
											checked={ev.estimate}
											onChange={(e) =>
												amend(ev.id, { estimate: e.target.checked })
											}
										/>{" "}
										Estimated
									</label>
									<label>
										Session details
										<input
											maxLength={500}
											value={ev.context || ""}
											onChange={(e) =>
												amend(ev.id, {
													context: e.target.value,
													episode: undefined,
												})
											}
										/>
									</label>
								</div>
								<button
									type="button"
									onClick={() => {
										if (confirm("Remove log?"))
											update({
												events: i.events.filter((v) => v.id !== ev.id),
											});
									}}
								>
									Remove log
								</button>
							</details>
						))}
						<label>
							<input
								type="checkbox"
								checked={log}
								onChange={() => logSet(!log)}
							/>{" "}
							Log a diary event
						</label>
						{log && (
							<>
								{/^(tv|anime)$/.test(i.category) &&
									/^tvmaze:[1-9]\d*$/.test(i.id) && (
										<EpisodePicker
											show={i.id.slice(7)}
											television={i.category === "tv"}
											onSelect={(episode, context) => {
												eventSet((v) => ({
													...v,
													episode,
													context,
													minutes:
														runtimeFrom !== undefined && episode !== runtimeFrom
															? ""
															: v.minutes,
												}));
												rememberRuntime(undefined);
											}}
											onRuntime={(minutes) => {
												rememberRuntime(evt.episode);
												eventSet((v) => ({
													...v,
													minutes: String(minutes),
													estimate: false,
												}));
											}}
										/>
									)}
								<label>
									Session details
									<input
										maxLength={500}
										value={evt.context}
										placeholder={c.field || "Optional"}
										onChange={(e) =>
											eventSet({
												...evt,
												context: e.target.value,
												episode: undefined,
											})
										}
									/>
								</label>
								<div className="fields">
									<label>
										Date
										<input
											required
											type="date"
											value={evt.date}
											onChange={(e) =>
												eventSet({ ...evt, date: e.target.value })
											}
										/>
									</label>
									<label>
										Activity
										<select
											value={evt.kind}
											onChange={(e) =>
												eventSet({ ...evt, kind: e.target.value })
											}
										>
											{[
												"Session",
												"Completed",
												"Rewatch",
												"Reread",
												"Relisten",
												"Replay",
											].map((k) => (
												<option key={k}>{k}</option>
											))}
										</select>
									</label>
									<label>
										Minutes · blank if unknown
										<input
											type="number"
											step="any"
											min="0"
											value={evt.minutes}
											onChange={(e) => {
												rememberRuntime(undefined);
												eventSet({ ...evt, minutes: e.target.value });
											}}
										/>
									</label>
									<label>
										Quantity · {c.unit}
										<input
											type="number"
											step="any"
											min="0"
											value={evt.quantity}
											onChange={(e) =>
												eventSet({ ...evt, quantity: e.target.value })
											}
										/>
									</label>
									{i.runtime && (
										<button
											type="button"
											onClick={() =>
												eventSet({ ...evt, minutes: String(i.runtime) })
											}
										>
											Use runtime
										</button>
									)}
									<label>
										<input
											type="checkbox"
											checked={evt.estimate}
											onChange={() =>
												eventSet({ ...evt, estimate: !evt.estimate })
											}
										/>{" "}
										Estimated time
									</label>
								</div>
							</>
						)}
					</>
				)}
				{changedOrder && attached.length > 0 && (
					<p>
						Changing the track list or category will unlink the existing songs.
						Their entries and listening history will stay in Songs.
					</p>
				)}
				<div className="line footer">
					<button type="submit" className="primary">
						{exists ? "Save changes" : "Save to library"}
					</button>
					{simple && (
						<button type="button" onClick={() => toggle(false)}>
							Review / log
						</button>
					)}
					{exists && (
						<button type="button" onClick={remove}>
							Delete
						</button>
					)}
				</div>
			</form>
		</Dialog>
	);
}
