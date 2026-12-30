import type { Data, Item, Prefs } from "./schema.ts";
export const builtins = [
	["tv", "TV shows", "episodes", "Watching", "Season / episode"],
	["movies", "Movies", "viewings", "Watching", "Edition"],
	["anime", "Anime", "episodes", "Watching", "Season / arc"],
	["manga", "Manga", "chapters", "Reading", "Volume"],
	["books", "Books", "pages", "Reading", "Edition / ISBN"],
	["songs", "Songs", "plays", "Listening", "Album"],
	["albums", "Albums", "tracks", "Listening", "Release"],
	["games", "Video games", "hours", "Playing", "Platform / achievements"],
	["comics", "Comics", "issues", "Reading", "Series / volume"],
].map(([id, name, unit, verb, field]) => ({
	id,
	name,
	unit,
	verb,
	field,
	shape: ["albums", "songs"].includes(id) ? "Square" : "Portrait",
}));
export type Category = (typeof builtins)[number];
export function empty(): Data {
	return {
		version: 1,
		items: [],
		lists: [],
		custom: [],
		prefs: {
			name: "My journal",
			bio: "",
			avatar: "",
			public: false,
			zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			view: "Studio",
			motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
			lite: false,
			sound: false,
			volume: 0.35,
			ambient: true,
			effects: true,
			originalRoom: false,
			plant: true,
			light: 1,
			art: false,
			layout: false,
			preferred: "",
		},
	};
}
export const uid = () => crypto.randomUUID();
export const day = (p: Pick<Prefs, "zone">) =>
	new Intl.DateTimeFormat("sv-SE", {
		timeZone: p.zone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
export function blank(category: string, date: string): Item {
	return {
		category,
		id: uid(),
		title: "",
		year: "",
		cover: "",
		creator: "",
		source: "Manual",
		url: "",
		genres: "",
		status: "Planned",
		rating: null,
		progress: 0,
		total: null,
		detail: "",
		tags: "",
		fav: false,
		review: "",
		spoiler: false,
		notes: "",
		quote: "",
		added: date,
		events: [],
	};
}
export const statuses = [
	"Saved",
	"Planned",
	"Active",
	"Completed",
	"Paused",
	"Dropped",
] as const;
export function summary(items: Item[], year = "") {
	const logs = items
		.flatMap((i) =>
			i.events
				.filter((e) => e.date.startsWith(year))
				.map((e) => ({ ...e, item: i })),
		)
		.sort((a, b) => b.date.localeCompare(a.date));
	const timed = (est: boolean) =>
		logs.reduce((s, e) => s + ((e.estimate === est && e.minutes) || 0), 0);
	return {
		logs,
		measured: timed(false),
		estimated: timed(true),
		unknown: logs.filter((e) => e.minutes === null).length,
	};
}
export const words = (s: string) =>
	s
		.toLowerCase()
		.split(",")
		.map((v) => v.trim())
		.filter(Boolean);
export const signals = (i: Item) =>
	words([i.creator, i.tags, i.genres].join(","));
export function suggestions(items: Item[], pool: Item[]) {
	const likes = new Set(
		items.filter((i) => i.fav || (i.rating || 0) >= 8).flatMap(signals),
	);
	return pool
		.filter((i) => i.status === "Planned" && !i.fav)
		.map((item) => ({ item, why: signals(item).filter((s) => likes.has(s)) }))
		.filter((x) => x.why.length)
		.sort((a, b) => b.why.length - a.why.length);
}
export async function api(path: string, body?: unknown, signal?: AbortSignal) {
	const r = await fetch("/api/" + path, {
		signal,
		...(body === undefined
			? {}
			: {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}),
	});
	const x = await r.json();
	if (!r.ok) throw Error(String(x));
	return x;
}
