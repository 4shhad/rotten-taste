import { Lifetime } from "./LifetimePanel";
import { Schedule } from "./Schedule";
import { useState } from "react";
import { day, summary, uid, words, type Category } from "./domain";
import type { Data, Item, List } from "./schema";
import { Cover } from "./Browse";
import { Upload } from "./Editor";
type Props = {
	d: Data;
	save: (d: Data) => void;
	edit: (i: Item) => void;
	cats: Category[];
	route: string;
	user: string;
};
export function LinkShare({ user, id = "" }: { user: string; id?: string }) {
	return user ? (
		<a href={"#share/" + user + "/" + id}>Open local share link ↗</a>
	) : (
		<small>Sign in to share on this Mac.</small>
	);
}
export function Collections({ d, save, route, user }: Props) {
	const [q, Q] = useState(""),
		[search, S] = useState("");
	const l = d.lists.find((x) => x.id === route.split("/")[1]);
	function add(tiers: string[]) {
		const title = prompt("List name")?.trim();
		if (!title) return;
		const id = uid();
		save({
			...d,
			lists: [
				{
					title,
					id,
					tiers,
					public: false,
					description: "",
					cover: "",
					items: [],
				},
				...d.lists,
			],
		});
		location.hash = "collections/" + id;
	}
	if (!l)
		return (
			<main>
				<h1>Collections</h1>
				<div className="line">
					<input
						placeholder="Find a list"
						value={q}
						onChange={(e) => Q(e.target.value)}
					/>
					<button type="button" className="primary" onClick={() => add([])}>
						New list
					</button>
					<button type="button" onClick={() => add(["S", "A", "B", "C", "D"])}>
						New tier list
					</button>
				</div>
				{d.lists
					.filter((v) => v.title.toLowerCase().includes(q.toLowerCase()))
					.map((v, j) => (
						<div key={v.id} className="line spread rule">
							{v.cover && <img className="thumb" src={v.cover} alt="" />}
							<a href={"#collections/" + v.id}>
								<h2>{v.title}</h2>
								{v.description} · {v.items.length} titles
							</a>
							{!q && j > 0 && (
								<button
									type="button"
									onClick={() => {
										const lists = d.lists.slice();
										lists.splice(j, 1);
										lists.splice(j - 1, 0, v);
										save({ ...d, lists });
									}}
								>
									Move up
								</button>
							)}
						</div>
					))}
			</main>
		);
	function update(a: Partial<List>) {
		save({
			...d,
			lists: d.lists.map((x) => (x.id === l?.id ? { ...x, ...a } : x)),
		});
	}
	function move(id: string, tier: string, before?: string) {
		if (!l) return;
		const items = l.items.filter((x) => x.id !== id);
		const n = items.findIndex((x) => x.id === before);
		items.splice(n < 0 ? items.length : n, 0, { id, tier });
		update({ items });
	}
	return (
		<main>
			<a href="#collections">← Collections</a>
			<h1>{l.title}</h1>
			<p>{l.description}</p>
			<div className="line">
				<button
					type="button"
					onClick={() => {
						const title = prompt("List name", l.title)?.trim();
						if (title)
							update({
								title,
								description:
									prompt("Description", l.description) ?? l.description,
							});
					}}
				>
					Edit list
				</button>
				{l.tiers.length > 0 && (
					<button
						type="button"
						onClick={() => {
							const ts = prompt("Comma-separated tier names", l.tiers.join(","))
								?.split(",")
								.map((x) => x.trim())
								.filter(Boolean);
							if (ts?.length && new Set(ts).size === ts.length)
								update({
									tiers: ts,
									items: l.items.map((i) => ({
										...i,
										tier: ts[l.tiers.indexOf(i.tier)] || ts[ts.length - 1],
									})),
								});
						}}
					>
						Edit tiers
					</button>
				)}
				{user && (
					<label>
						<input
							type="checkbox"
							checked={l.public}
							onChange={() => update({ public: !l.public })}
						/>{" "}
						Public on this Mac
					</label>
				)}
				{l.public && <LinkShare user={user} id={l.id} />}
				<button
					type="button"
					onClick={() => {
						if (confirm("Delete this list? Library entries will remain.")) {
							save({ ...d, lists: d.lists.filter((x) => x.id !== l.id) });
							location.hash = "collections";
						}
					}}
				>
					Delete list
				</button>
			</div>
			<Upload set={(cover) => update({ cover })} />
			<input
				placeholder="Find titles to add"
				value={search}
				onChange={(e) => S(e.target.value)}
			/>
			<div className="line">
				{d.items
					.filter(
						(i) =>
							!l.items.some((x) => x.id === i.id) &&
							i.title.toLowerCase().includes(search.toLowerCase()),
					)
					.slice(0, 12)
					.map((i) => (
						<button
							type="button"
							key={i.id}
							onClick={() => move(i.id, l.tiers[0] || "")}
						>
							+ {i.title}
						</button>
					))}
			</div>
			{(l.tiers.length ? l.tiers : [""]).map((t) => {
				const group = l.items.filter((x) => x.tier === t);
				return (
					<section
						aria-label={t || "List items"}
						key={t}
						className="line rule"
						onDragOver={(e) => e.preventDefault()}
						onDrop={(e) => {
							e.preventDefault();
							const id = e.dataTransfer.getData("text/plain");
							if (l.items.some((x) => x.id === id)) move(id, t);
						}}
					>
						<h2>{t || "Titles"}</h2>
						{group.map(({ id }, j) => {
							const i = d.items.find((x) => x.id === id);
							if (!i) return null;
							return (
								<fieldset
									aria-label={i.title}
									className="member"
									key={id}
									draggable
									onDragStart={(e) => e.dataTransfer.setData("text/plain", id)}
									onDrop={(e) => {
										e.stopPropagation();
										e.preventDefault();
										const from = e.dataTransfer.getData("text/plain");
										if (from !== id && l.items.some((x) => x.id === from))
											move(from, t, id);
									}}
								>
									<Cover item={i} />
									{i.title}
									<div>
										<button
											type="button"
											disabled={!j}
											onClick={() => move(id, t, group[j - 1].id)}
										>
											←
										</button>
										<button
											type="button"
											disabled={j === group.length - 1}
											onClick={() => move(id, t, group[j + 2]?.id)}
										>
											→
										</button>
										{t && (
											<select
												aria-label="Tier"
												value={t}
												onChange={(e) => move(id, e.target.value)}
											>
												{l.tiers.map((k) => (
													<option key={k}>{k}</option>
												))}
											</select>
										)}
										<button
											type="button"
											aria-label="Remove"
											onClick={() =>
												update({ items: l.items.filter((x) => x.id !== id) })
											}
										>
											×
										</button>
									</div>
								</fieldset>
							);
						})}
					</section>
				);
			})}
		</main>
	);
}
export function Journal({ d, route, cats, edit, user }: Props) {
	const today = day(d.prefs),
		[year, Y] = useState(route === "recap" ? today.slice(0, 4) : ""),
		[month, M] = useState(today.slice(0, 7)),
		[selected, D] = useState(""),
		[cat, C] = useState("");
	const items = d.items.filter((i) => !cat || cat === i.category),
		{ logs, measured, estimated, unknown } = summary(items, year);
	const fav = items.filter((i) => i.fav),
		years = [
			...new Set([
				today.slice(0, 4),
				...summary(items).logs.map((e) => e.date.slice(0, 4)),
			]),
		];
	const shelf = (a: Item[]) => (
		<div className="line">
			{a.length ? (
				a.map((i) => (
					<button
						type="button"
						key={i.id}
						className="member"
						onClick={() => edit(i)}
					>
						<Cover item={i} />
						{i.title}
						{i.fav && i.history?.profileRank && (
							<small>Profile favourite #{i.history.profileRank}</small>
						)}
						<small>
							{i.status} · {i.progress}
							{i.total ? " / " + i.total : ""}
							{i.rating ? " · " + i.rating + "/10" : ""}
							{i.status === "Planned" && i.history?.listed
								? " · Listed " + i.history.listed
								: ""}
						</small>
					</button>
				))
			) : (
				<p>No titles yet.</p>
			)}
		</div>
	);
	if (route === "profile")
		return (
			<main>
				{d.prefs.avatar && (
					<img className="thumb" src={d.prefs.avatar} alt="" />
				)}
				<h1>{d.prefs.name}</h1>
				<p>{d.prefs.bio}</p>
				{d.prefs.public && <LinkShare user={user} />}{" "}
				<a href="#settings">Edit profile</a>
				<Lifetime d={d} />
				{items.some((i) => i.category === "unmatched") && (
					<details>
						<summary>
							Unmatched imports (
							{items.filter((i) => i.category === "unmatched").length})
						</summary>
						<p>
							Original records saved. Choose a title to edit it or import again
							to retry matching. These titles are excluded from viewing time.
						</p>
						{shelf(items.filter((i) => i.category === "unmatched"))}
					</details>
				)}
				<h2>Continue</h2>
				{shelf(items.filter((i) => i.status === "Active"))}
				<h2>Favourites · Liked titles ({fav.length})</h2>
				{shelf(
					[...fav].sort(
						(a, b) =>
							(a.history?.profileRank ?? Infinity) -
							(b.history?.profileRank ?? Infinity),
					),
				)}
				<h2>Recently added</h2>
				{shelf(
					[...items].sort((a, b) => b.added.localeCompare(a.added)).slice(0, 8),
				)}
				<h2>Recently completed</h2>
				{shelf(
					[
						...new Set(
							logs.filter((e) => e.kind === "Completed").map((e) => e.item),
						),
					].slice(0, 8),
				)}
				<h2>
					Watch later / Read later (
					{items.filter((i) => i.status === "Planned").length})
				</h2>
				{shelf(items.filter((i) => i.status === "Planned"))}
				<h2>Library</h2>
				<div className="line">
					<a href="#diary">Personal Diary</a>
					<a href="#collections">Collections</a>
				</div>
				{["Completed", "Paused", "Dropped"].map((status) => {
					const titles = items.filter((i) => i.status === status);
					return (
						<details key={status}>
							<summary>
								{status === "Completed" ? "Completed · Watched / Read" : status}{" "}
								({titles.length})
							</summary>
							{shelf(titles)}
						</details>
					);
				})}
				<h2>
					Reviews (
					{items.filter((i) => i.review || i.events.some((e) => e.text)).length}
					)
				</h2>
				{items
					.filter((i) => i.review || i.events.some((e) => e.text))
					.map((i) => {
						const reviews = i.events.filter((e) => e.text);
						return (
							<details key={i.id}>
								<summary>
									{i.title} {i.rating ? " · " + i.rating + "/10" : ""}
								</summary>
								{reviews.map((e) => (
									<article key={e.id}>
										<small>
											{e.published ? "Published " + e.published : ""}{" "}
											{e.reviewRating ? " · " + e.reviewRating + "/10" : ""}
										</small>
										{e.reviewSpoiler ? (
											<details>
												<summary>Reveal spoiler</summary>
												<p style={{ whiteSpace: "pre-wrap" }}>{e.text}</p>
											</details>
										) : (
											<p style={{ whiteSpace: "pre-wrap" }}>{e.text}</p>
										)}
									</article>
								))}
								{i.review && !reviews.some((e) => e.text === i.review) && (
									<p style={{ whiteSpace: "pre-wrap" }}>
										{i.spoiler
											? "Spoiler · open the review to reveal"
											: i.review}
									</p>
								)}
								<button type="button" onClick={() => edit(i)}>
									Edit reviews
								</button>
							</details>
						);
					})}
			</main>
		);
	const stats = ["stats", "recap"].includes(route),
		releases = items
			.filter((i) => i.release && i.release >= today)
			.sort((a, b) => (a.release || "").localeCompare(b.release || ""));
	const period = logs.filter((e) => e.date.startsWith(selected || month)),
		rated = year ? [...new Set(logs.map((e) => e.item))] : items;
	const days = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(),
		first = new Date(month + "-01T12:00").getDay();
	function bars(values: string[]) {
		const counts = new Map<string, number>();
		for (const s of values) counts.set(s, (counts.get(s) || 0) + 1);
		return [...counts]
			.sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
			.map(([s, n]) => (
				<div className="bar" key={s}>
					<span>{s}</span>
					<meter value={n} max={values.length} />
					{n}
				</div>
			));
	}
	return (
		<main>
			<div className="line spread">
				<h1>
					{stats
						? route === "stats"
							? "Statistics"
							: "Year in review"
						: "Diary"}
				</h1>
				<a href={stats ? (route === "stats" ? "#recap" : "#stats") : "#stats"}>
					{route === "stats" ? "Year in review" : "Statistics"} →
				</a>
			</div>
			{route === "stats" && <Lifetime d={d} />}
			<div className="line">
				<select
					aria-label="Filter media"
					value={cat}
					onChange={(e) => C(e.target.value)}
				>
					<option value="">All media</option>
					{cats.map((c) => (
						<option value={c.id} key={c.id}>
							{c.name}
						</option>
					))}
				</select>
				{stats ? (
					<select
						aria-label="Year"
						value={year}
						onChange={(e) => Y(e.target.value)}
					>
						{route !== "recap" && <option value="">All years</option>}
						{years.map((y) => (
							<option key={y}>{y}</option>
						))}
					</select>
				) : (
					<input
						type="month"
						value={month}
						onChange={(e) => {
							if (e.target.value) M(e.target.value);
							D("");
						}}
					/>
				)}
				{!stats && logs.length > 0 && (
					<select
						aria-label="Months with activity"
						value={month}
						onChange={(e) => {
							M(e.target.value);
							D("");
						}}
					>
						{[...new Set([month, ...logs.map((e) => e.date.slice(0, 7))])]
							.sort()
							.reverse()
							.map((m) => (
								<option key={m}>{m}</option>
							))}
					</select>
				)}
				<small>{d.prefs.zone}</small>
			</div>
			{stats ? (
				<>
					{route === "recap" && logs.length > 0 && (
						<section className="yearprint">
							<div>
								<small>ROTTEN TASTE / {year}</small>
								<h2>{new Set(logs.map((e) => e.date)).size} active days</h2>
								<p>
									{rated.length} titles across{" "}
									{new Set(rated.map((i) => i.category)).size} categories
								</p>
								<p>First log · {logs.at(-1)?.item.title}</p>
								<p>Most recent · {logs[0].item.title}</p>
							</div>
							<div className="yearcovers">
								{[...rated]
									.sort((a, b) => (b.rating || 0) - (a.rating || 0))
									.slice(0, 3)
									.map((i) => (
										<button
											type="button"
											key={i.id}
											aria-label={i.title}
											onClick={() => edit(i)}
										>
											<Cover item={i} />
										</button>
									))}
							</div>
						</section>
					)}
					<h2>
						{logs.length} events · {Math.round(measured * 100) / 100} min
						recorded
					</h2>
					<p>
						{estimated.toFixed(1)} estimated minutes · {unknown} events without
						time
					</p>
					{!logs.length && <p>Log a diary event to see your time here.</p>}
					{cats.map((c) => {
						const r = summary(
							items.filter((i) => i.category === c.id),
							year,
						);
						return r.logs.length ? (
							<p key={c.id}>
								{c.name} · {r.logs.length} events · {r.measured.toFixed(1)}{" "}
								recorded + {r.estimated.toFixed(1)} estimated min
							</p>
						) : null;
					})}
					<div className="fields">
						<section>
							<h2>Ratings · {rated.length} titles</h2>
							{bars(rated.map((i) => String(i.rating ?? "Unrated")))}
						</section>
						<section>
							<h2>Activity by month</h2>
							{bars(logs.map((e) => e.date.slice(0, 7)))}
						</section>
						<section>
							<h2>Genres</h2>
							{bars(rated.flatMap((i) => words(i.genres)))}
						</section>
					</div>
					<h2>Favourites</h2>
					{shelf(rated.filter((i) => i.fav))}
				</>
			) : (
				<>
					<div className="calendar">
						{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((s) => (
							<strong key={s}>{s}</strong>
						))}
						{Array.from({ length: days }, (_, n) => {
							const date = month + "-" + String(n + 1).padStart(2, "0"),
								count = logs.filter((e) => e.date === date).length;
							return (
								<button
									type="button"
									key={date}
									style={{
										gridColumnStart: n === 0 ? first + 1 : undefined,
										background: count
											? "rgba(74,115,90," +
												Math.min(0.65, 0.18 + count * 0.08) +
												")"
											: "",
									}}
									aria-pressed={date === selected}
									onClick={() => D(date === selected ? "" : date)}
								>
									{n + 1}
									{count > 0 && <small>{count} logs</small>}
									{releases.some((i) => i.release === date) && " ◇"}
								</button>
							);
						})}
					</div>
					{!period.length && (
						<p>
							No activity recorded for {selected || month}. Open an entry and
							choose “Log a diary event”.
						</p>
					)}
					{period.map((e, j) => (
						<section key={e.id}>
							{period[j - 1]?.date !== e.date && <h2>{e.date}</h2>}
							<button type="button" onClick={() => edit(e.item)}>
								{e.item.title} · {e.kind} ·{" "}
								{e.minutes === null
									? e.item.category === "movies" && e.item.runtime && e.entry
										? e.item.runtime + " min runtime"
										: "Time unknown"
									: (e.estimate ? "~" : "") + e.minutes + " min"}
								{e.context && " · " + e.context}
								{e.logged && e.logged !== e.date ? " · Logged " + e.logged : ""}
								{e.stars ? " · " + e.stars + "/10" : ""}
								{e.published ? " · Reviewed " + e.published : ""}
							</button>
						</section>
					))}
					<Schedule
						d={d}
						date={
							selected || (month === today.slice(0, 7) ? today : month + "-01")
						}
						edit={edit}
					/>
					<h2>Upcoming saved releases</h2>
					<p>
						Saved dates only. Region and availability may vary.{" "}
						{items.filter((i) => !i.release).length} dates unknown.
					</p>
					{releases.map((i) => (
						<button type="button" key={i.id} onClick={() => edit(i)}>
							{i.release} · {i.title}
						</button>
					))}
				</>
			)}
		</main>
	);
}
