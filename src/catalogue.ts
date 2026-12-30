import { localPhase, environments } from "./environment";
import albums from "./album-selection.json";
import { warmArt } from "./artwork";
import { api } from "./domain";
import type { Item } from "./schema";
export const posterPath = (url: string) =>
	import.meta.env.VITE_HOSTED
		? url
		: url.replace(
				"https://static.tvmaze.com/uploads/images/medium_portrait/",
				"/api/poster/",
			);
const hosts: Record<string, string> = {
	movies: "image.tmdb.org",
	tv: "static.tvmaze.com",
	anime: "static.tvmaze.com",
	books: "covers.openlibrary.org",
	comics: "covers.openlibrary.org",
	manga: "covers.openlibrary.org",
	games: "media.rawg.io",
	songs: "coverartarchive.org",
	albums: "coverartarchive.org",
};
const connected = new Set<string>();
function connect(category: string) {
	const host = hosts[category];
	if (["songs", "albums", "books", "manga"].includes(category))
		connectHost("archive.org");
	if (!import.meta.env.VITE_HOSTED && host === "static.tvmaze.com") return;
	connectHost(host);
}
function connectHost(host: string) {
	if (!host || connected.has(host)) return;
	const link = document.createElement("link");
	link.rel = "preconnect";
	link.href = "https://" + host;
	document.head.append(link);
	connected.add(host);
}
// At most one anonymous first page per built-in category. No account data.
const pending = new Map<string, { expiry: number; result: Promise<Item[]> }>();
export function allowAhead() {
	const c = (
		navigator as Navigator & {
			connection?: { saveData?: boolean; effectiveType?: string };
		}
	).connection;
	return !c?.saveData && !c?.effectiveType?.includes("2g");
}
export const initialCase = (length: number) =>
	Math.min(14, Math.floor((length - 1) / 2));
// The initial cases exist before the live catalogue returns. Start their
// redirect chains during the approach, in the same order as the shelf.
function startCases(studio: boolean) {
	const center = studio ? initialCase(albums.length) : 0;
	for (const delta of studio ? [0, 1, 2, 3, 4, -1] : [0, 1, 2]) {
		const url = albums[center + delta]?.cover;
		if (url) warmArt(url, delta === 0 ? 0 : 1);
	}
}
const landing = (category: string) => "search?cat=" + category + "&q=&page=1";
function firstPage(category: string) {
	const path = landing(category);
	const old = pending.get(path);
	if (old && old.expiry > Date.now()) return old.result;
	const result: Promise<Item[]> = api(path);
	pending.set(path, { expiry: Date.now() + 60000, result });
	result.catch(() => {
		if (pending.get(path)?.result === result) pending.delete(path);
	});
	return result;
}
function warmRows(rows: Item[], limit: number, rank: number) {
	if (!Array.isArray(rows)) return;
	const links = new Set<string>();
	for (const row of rows) {
		if (!row.cover || links.has(row.cover)) continue;
		links.add(row.cover);
		warmArt(posterPath(row.cover), rank);
		if (links.size >= limit) break;
	}
}
// Preconnect Books, but leave its catalogue request to hover or navigation.
// An upstream outage should not affect visitors who never open that shelf.
let prepared = false;
export function prepareShelves(room: HTMLElement, studio: boolean) {
	if (prepared || !allowAhead()) return;
	let timer = 0;
	const idle = () =>
		document.visibilityState === "visible" &&
		room.isConnected &&
		room.dataset.ready &&
		!location.hash.replace(/^#room$/, "");
	function prepare() {
		if (!idle() || prepared) return;
		prepared = true;
		connect("albums");
		const first = albums[studio ? initialCase(albums.length) : 0];
		if (first?.cover) warmArt(first.cover, 8);
		const hint = (category: string) => {
			if (!idle()) return;
			connect(category);
			firstPage(category)
				.then((rows) => {
					if (idle()) warmRows(rows, 2, 8);
				})
				.catch(() => {});
		};
		hint("songs");
		connect("books");
	}
	const watch = new MutationObserver(() => {
		if (room.dataset.ready) {
			watch.disconnect();
			timer = window.setTimeout(prepare, 450);
		}
	});
	if (room.dataset.ready) timer = window.setTimeout(prepare, 450);
	else
		watch.observe(room, { attributes: true, attributeFilter: ["data-ready"] });
	return () => {
		watch.disconnect();
		clearTimeout(timer);
	};
}
// Deliberate interaction expands the small idle hint to nearby artwork.
export function prime(category: string, studio = true) {
	if (!Object.hasOwn(hosts, category)) return;
	connect(category);
	if (category === "albums" && allowAhead()) startCases(studio);
	if (category === "movies" && studio && allowAhead()) {
		void import("./VideoShop").catch(() => {});
		const background = new Image();
		background.src = environments.movies[localPhase("movies")].room;
	}
	const result = firstPage(category);
	result
		.then((items) => {
			if (
				pending.get(landing(category))?.result !== result ||
				category === "albums" ||
				!allowAhead()
			)
				return;
			if (category === "movies" && studio) {
				warmRows(
					items.slice(0, 6).map((i) => ({
						...i,
						cover: i.cover?.replace("/w342/", "/w185/"),
					})),
					6,
					1,
				);
				return;
			}
			warmRows(
				items,
				category === "manga" ? 6 : category === "songs" ? 5 : 3,
				1,
			);
		})
		.catch(() => {});
}
export function catalogue(path: string, signal: AbortSignal) {
	const cat = new URLSearchParams(path.split("?")[1]).get("cat");
	if (cat && Object.hasOwn(hosts, cat)) connect(cat);
	const entry = pending.get(path);
	pending.delete(path);
	if (entry && entry.expiry > Date.now()) return entry.result;
	return api(path, undefined, signal);
}
