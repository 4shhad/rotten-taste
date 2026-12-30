import { item, type Item } from "./schema.ts";
import { api } from "./domain.ts";
import { norm } from "./exports.ts";
export type Candidate = Pick<Item, "id" | "category" | "title" | "year"> &
	Partial<Item> & { aliases?: string[] };
export type Row = {
	source: Item;
	outcome?: "repaired" | "imported" | "duplicate" | "unmatched";
	options: Candidate[];
	target?: Candidate;
	error?: string;
	selected: boolean;
	episodes?: number | "all";
};
const aliases = (i: Candidate) =>
	[i.title, ...(i.aliases || []), ...(i.history?.aliases || [])]
		.map(norm)
		.filter(Boolean);
export function exact(i: Item, choices: Candidate[]) {
	const names = aliases(i);
	const hits = [
		...new Map(choices.map((c, j) => [c.id || String(j), c])).values(),
	].filter(
		(c) =>
			i.year && c.year === i.year && aliases(c).some((n) => names.includes(n)),
	);
	return hits.length === 1 ? hits[0] : undefined;
}
export function indexLibrary(items: Item[]) {
	const links = new Map<string, Item>(),
		names = new Map<string, Item[]>();
	for (const i of items) {
		links.set(i.id, i);
		for (const k of i.history?.keys || []) links.set(k, i);
		for (const n of aliases(i)) {
			const a = names.get(n) || [];
			a.push(i);
			names.set(n, a);
		}
	}
	return { links, names };
}
const unique = (items: Candidate[]) => [
	...new Map(items.map((i) => [i.id, i])).values(),
];
// The former CSV reader used a film URL as the item ID and defaulted to Planned.
export function legacyFilm(i: Item, index: Map<string, Item>) {
	if (i.source !== "Letterboxd") return;
	for (const key of i.history?.keys || []) {
		if (!/^https:\/\/boxd\.it\/\w+$/.test(key)) continue;
		const old = index.get("letterboxd:" + key);
		if (
			old?.source === "Manual" &&
			old.category === "movies" &&
			old.year === i.year &&
			norm(old.title) === norm(i.title)
		)
			return old;
	}
}
export function localMatch(
	i: Item,
	index: ReturnType<typeof indexLibrary>,
): Row | Candidate[] {
	const old =
		index.links.get(i.id) ||
		i.history?.keys.map((k) => index.links.get(k)).find(Boolean);
	if (
		old &&
		old.category !== "unmatched" &&
		!old.id.startsWith("letterboxd:") &&
		!(i.source === "Letterboxd" && old.id.startsWith("lb:"))
	)
		return { source: i, target: old, options: [old], selected: false };
	const local = unique(
		aliases(i).flatMap((n) => index.names.get(n) || []),
	).filter(
		(c) =>
			!/^(letterboxd|lb):/.test(c.id) &&
			(i.category === "manga"
				? ["manga"]
				: i.category === "anime"
					? ["anime", "movies"]
					: ["movies", "anime", "tv"]
			).includes(c.category) &&
			(!i.year || !c.year || i.year === c.year),
	);
	if (i.source === "MyAnimeList") {
		const legacy = index.links.get("mal-" + i.id.split(":")[2]);
		if (legacy && legacy.category === "anime" && i.category === "anime")
			local.push(legacy);
		return {
			source: i,
			options: unique([...local, i]),
			target:
				legacy?.category === "anime" && i.category === "anime"
					? legacy
					: local.length
						? undefined
						: i,
			selected: !local.length,
		};
	}
	const existing = exact(
		i,
		local.filter((c) => c.source !== "Manual"),
	);
	if (existing)
		return { source: i, target: existing, options: local, selected: false };
	return local.filter((c) => c.source !== "Manual");
}
export async function analyse(
	i: Item,
	index: ReturnType<typeof indexLibrary>,
	signal: AbortSignal,
	lookup = query,
): Promise<Row> {
	const local = localMatch(i, index);
	if (!Array.isArray(local)) return local;
	try {
		const matches: Candidate[] = await lookup(i, i.title, signal);
		const options = unique([...matches, ...local]);
		const target = exact(i, options);
		return {
			source: i,
			options,
			target,
			selected: !!target && !index.links.has(target.id),
		};
	} catch {
		return {
			source: i,
			options: local,
			error: "Lookup failed",
			selected: false,
		};
	}
}
export async function query(
	i: Item,
	q: string,
	signal?: AbortSignal,
): Promise<Candidate[]> {
	const url =
		i.source === "Letterboxd" || /movie|film/i.test(i.history?.format || "")
			? "history?q="
			: "search?cat=" + i.category + "&q=";
	const rows = await api(
		url +
			encodeURIComponent(q.trim().slice(0, 100)) +
			(url === "history?q=" && q === i.title && /^\d{4}$/.test(i.year)
				? "&year=" + i.year
				: ""),
		undefined,
		signal,
	);
	return Array.isArray(rows) ? rows : [];
}
export function needsEpisodes(row: Row) {
	return (
		row.source.source === "Letterboxd" &&
		row.source.status === "Completed" &&
		!!row.target &&
		["anime", "tv"].includes(row.target.category)
	);
}
export function combine(
	i: Item,
	c: Candidate,
	old?: Item,
	episodes?: Row["episodes"],
): Item {
	const h = i.history!;
	const episodic =
		i.source === "Letterboxd" && ["tv", "anime"].includes(c.category);
	const hasDiary = (e: Item["events"][number]) =>
		e.entry && e.entry !== "lb:marked" && !e.entry.startsWith("mal:");
	const events = (old?.events || []).filter(
		(e) => e.entry !== "lb:marked" || !i.events.some(hasDiary),
	);

	for (const e of i.events) {
		if (e.entry === "lb:marked" && events.some(hasDiary)) continue;
		const k = events.findIndex(
			(x) =>
				x.entry &&
				x.entry === e.entry &&
				x.date === e.date &&
				x.kind === e.kind,
		);
		if (k < 0) events.push(e);
		else
			events[k] = {
				...events[k],
				...e,
				id: events[k].id,
				minutes: events[k].minutes,
				text: e.text || events[k].text,
			};
	}
	const history = {
		...old?.history,
		...Object.fromEntries(Object.entries(h).filter(([, v]) => v !== undefined)),
		...(episodic && !episodes && !old && i.status === "Completed"
			? { unknownEpisodes: true }
			: {}),
		imported: old?.history?.imported || h.imported,
		keys: [...new Set([...(old?.history?.keys || []), ...h.keys, i.id])],
		aliases: [
			...new Set([
				...(old?.history?.aliases || []),
				...(h.aliases || []),
				i.title,
				...(c.aliases || []),
			]),
		],
	};
	const base = old || {
		...i,
		id: c.id,
		title: c.title,
		year: c.year,
		category: c.category,
		source: c.source || i.source,
		url: c.url || "",
		creator: c.creator || "",
		genres: c.genres || "",
		cover: c.cover || "",
		runtime: c.runtime,
	};
	const planned = i.status === "Planned" && old;
	return {
		...base,
		history,
		events,
		rating: i.rating ?? base.rating,
		fav: base.fav || i.fav,
		review: i.review || base.review,
		spoiler: i.review ? i.spoiler : base.spoiler,
		status: planned
			? old.status
			: episodic && typeof episodes === "number"
				? "Active"
				: episodic && old && !episodes
					? old.status
					: i.status,
		total: i.total || base.total,
		progress: planned
			? old.progress
			: episodic
				? typeof episodes === "number"
					? episodes
					: episodes === "all"
						? 0
						: old?.progress || 0
				: i.category === "movies"
					? Math.max(
							i.progress,
							events.filter((e) => e.entry && !e.entry.startsWith("mal:"))
								.length,
						)
					: i.progress,
	};
}
export function verdict(row: Row, links: Map<string, Item>) {
	if (!row.target) return "Unmatched";
	const old = links.get(row.target.id);
	if (!old) return "Matched";
	return JSON.stringify(old) ===
		JSON.stringify(
			item.safeParse(combine(row.source, row.target, old, row.episodes)).data,
		)
		? "Duplicate"
		: "Conflict";
}
