import type { Item, Prefs } from "./schema.ts";
import { norm } from "./exports.ts";
export type Meta = {
	guideVersion?: number;
	status?: string;
	source?: string;
	format?: string;
	broadcast?: boolean;
	partial?: boolean;
	tmdb?: string;
	volumeTotal?: number;
	cutoff?: string;
	limit?: number;
	runtime?: number;
	pages?: number;
	total?: number;
	year?: string;
	aliases?: string[];
	episodes?: {
		title?: string;
		url?: string;
		tmdbId?: number;
		season?: number | null;
		date?: string;
		special?: boolean;
		allocated?: boolean;
		slot?: boolean;
		source?: string;
		id: number;
		number: number | null;
		minutes: number | null;
	}[];
};
export const categories = {
	movies: "Movies",
	tv: "TV shows",
	anime: "Anime",
	manga: "Manga",
	books: "Books",
};
export type Group = keyof typeof categories;
export const hours = (s: number) =>
	(s / 3600).toLocaleString("en-US", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
export function expanded(seconds: number) {
	let rest = Math.round(seconds);
	const parts = [];
	for (const [unit, size] of Object.entries({
		year: 31536000,
		month: 2592000,
		day: 86400,
		hour: 3600,
		minute: 60,
		second: 1,
	})) {
		const n = Math.floor(rest / size);
		rest %= size;
		if (n)
			parts.push(n.toLocaleString("en-US") + " " + unit + (n === 1 ? "" : "s"));
	}
	return parts.length > 1
		? parts.slice(0, -1).join(", ") + " and " + parts.at(-1)
		: parts[0] || "0 seconds";
}
export type Quality =
	| "recorded"
	| "runtime"
	| "estimate"
	| "unresolved"
	| "none";
export type Contribution = {
	seconds: number;
	quality: Quality;
	missing: boolean;
};
export function measure(i: Item, p: Prefs, m: Meta = {}): Contribution {
	const finish = (
		minutes: number,
		quality: Quality,
		missing = false,
	): Contribution => ({
		seconds: Math.round(minutes * 60),
		quality: minutes ? quality : missing ? "unresolved" : "none",
		missing,
	});
	if (!Object.hasOwn(categories, i.category)) return finish(0, "none");
	const h = i.history,
		done = i.status === "Completed",
		repeats = h?.repeats || 0;
	const format = (h?.format || m.format || "").toLowerCase();
	// A TMDB-only episode may later acquire its original provider ID.
	const aliases = new Map<number, number>();
	if (i.category === "tv")
		for (const e of m.episodes || [])
			if (e.tmdbId) aliases.set(10000000000 + e.tmdbId, e.id);
	const ids = new Set<string>(),
		seen = new Set<number>();
	const logs = (
		aliases.size
			? i.events.map((e) =>
					e.episode && aliases.has(e.episode)
						? { ...e, episode: aliases.get(e.episode) }
						: e,
				)
			: i.events
	).filter((e) => {
		if (e.entry) return false;
		if (e.id && ids.has(e.id)) return false;
		if (e.id) ids.add(e.id);
		if (e.episode && e.kind !== "Rewatch") {
			if (seen.has(e.episode)) return false;
			seen.add(e.episode);
		}
		return true;
	});
	type Logs = typeof logs;
	const repeat = logs.filter((e) => ["Rewatch", "Reread"].includes(e.kind));
	const first = logs.filter((e) => !["Rewatch", "Reread"].includes(e.kind));
	const qty = (a: Logs) => a.reduce((s, e) => s + e.quantity, 0);
	const timed = (a: Logs) => a.reduce((s, e) => s + (e.minutes || 0), 0);
	const covered = (a: Logs) => qty(a.filter((e) => e.minutes));
	const time = timed(logs);
	const actual: Quality = logs.some((e) => e.minutes && e.estimate)
		? "estimate"
		: "recorded";
	const progress = Math.max(i.progress, qty(first));
	const extra = h?.repeatProgress || 0;
	if (i.category === "books" || i.category === "manga") {
		const book = i.category === "books",
			one = /one.?shot/.test(format);
		const length = /web|manhwa|manhua|short/.test(format)
			? 10
			: /monthly/.test(format)
				? 45
				: one
					? 50
					: 19;
		const total = i.total || (!book && one ? 1 : 0) || m.total || 0;
		const pages = h?.pages || (book ? total : 0) || m.pages || 0;
		const volumes = h?.volumeTotal || m.volumeTotal || 0;
		const volumePages = pages && volumes ? pages / volumes : 180;
		const speed = p.bookSpeed || 250;
		const perPage = book ? 250 / speed : 1 / (p.mangaSpeed || 3);
		const chapter = pages && total ? pages / total : length;
		const unit = book
			? pages && h?.wordCount
				? h.wordCount / speed / pages
				: perPage
			: chapter * perPage;
		const full = book
			? h?.wordCount
				? h.wordCount / speed
				: pages
					? pages * perPage
					: h?.readingMinutes || 0
			: pages
				? pages * perPage
				: total
					? total * unit
					: volumes * volumePages * perPage;
		const read =
			!book && h?.pagesRead
				? h.pagesRead * perPage
				: progress
					? progress * unit
					: !book
						? (h?.volumes || 0) * volumePages * perPage
						: 0;
		const base =
			done && !h?.repeating ? full || read : h?.repeating && extra ? 0 : read;
		const passes = repeats + Number(!!(done && h?.repeating));
		const fullyTimed =
			first.length > 0 &&
			covered(first) >= Math.max(total, progress) &&
			first.every((e) => e.minutes) &&
			!h?.pagesRead &&
			!h?.volumes;
		const estimated =
			(fullyTimed ? 0 : Math.max(0, base - covered(first) * unit)) +
			(extra + qty(repeat) - covered(repeat)) * unit +
			passes * (full || read);
		const missing = !full && !read && (passes > 0 || (done && !time));
		return finish(time + estimated, estimated ? "estimate" : actual, missing);
	}
	const runtime = i.runtime || m.runtime || 0;
	const lb = new Set(
		i.events
			.filter((e) => e.entry && !e.entry.startsWith("mal:"))
			.map((e) => [e.entry, e.date, e.kind].join("|")),
	).size;
	if (i.category === "movies") {
		const count =
			Math.max(progress, Number(done), lb) -
			covered(first) +
			qty(repeat) -
			covered(repeat) +
			repeats;
		return finish(
			time + count * runtime,
			count ? "runtime" : actual,
			!!count && !runtime,
		);
	}
	if (h?.unknownEpisodes && !progress && !logs.length)
		return finish(0, "unresolved", true);
	const eps = m.episodes || [];
	const ordered = regularEpisodes(i, m);
	const anime = i.category === "anime";
	const tvAnime =
		anime &&
		/^(tv|television|tv series)$/.test(format) &&
		!eps.some((e) => !e.special && e.minutes && e.minutes < 15);
	const known = ordered.filter((e) => e.minutes && !e.slot);
	const seasonMeans = new Map<number, { sum: number; n: number }>();
	for (const e of known)
		if (e.season) {
			const a = seasonMeans.get(e.season) || { sum: 0, n: 0 };
			a.sum += e.minutes!;
			a.n++;
			seasonMeans.set(e.season, a);
		}
	const average = known.length
		? known.reduce((s, e) => s + e.minutes!, 0) / known.length
		: 0;
	const single = /movie|film|^special$/.test(format);
	const limit =
		!anime && m.guideVersion && !m.partial && eps.length
			? Math.min(i.total || m.limit || ordered.length, ordered.length)
			: i.total || m.limit;
	const n = limit || ordered.length || m.total || (single ? 1 : 0);
	const byId = new Map(eps.map((e) => [e.id, e]));
	const isSpecial = (e: Logs[number]) => {
		const ep = byId.get(e.episode || 0);
		return !!ep && (ep.special || ep.number === null || ep.season === 0);
	};
	const specials = qty(first.filter(isSpecial));
	const base =
		done && !h?.unknownEpisodes && !h?.repeating
			? Math.max(
					progress - specials,
					limit || (i.source === "MyAnimeList" && progress ? progress : 0) || n,
				) + specials
			: h?.repeating && extra
				? 0
				: progress;
	const rounds =
		repeats +
		(done && !h?.unknownEpisodes ? Math.max(0, lb - 1) : 0) +
		Number(!!(done && h?.repeating));
	let estimate = false,
		missing = !!((done && !base && !time && !h?.repeating) || (rounds && !n)),
		derived = false;
	const minutes = (e?: (typeof eps)[number]) => {
		derived = true;
		if (e?.allocated) estimate = true;
		if (e?.minutes && !e.slot) return e.minutes;
		if (runtime) return runtime;
		estimate = true;
		const season = e?.season ? seasonMeans.get(e.season) : undefined;
		if (
			season &&
			(!e?.slot || (season.n >= 3 && season.sum / season.n < e.minutes!))
		)
			return season.sum / season.n;
		if (e?.slot && e.minutes === 30 && tvAnime) return 24;
		if (e?.slot && anime && !tvAnime && average) return average;
		if (e?.slot && e.minutes) return Math.round(e.minutes * 0.75);
		if (average) return average;
		if (tvAnime) return 24;
		missing = true;
		return 0;
	};
	const viewed = (a: Logs, count: number) => {
		let sum = 0,
			left = count;
		const explicit = new Set<number>();
		for (const e of a) {
			const ep = e.episode ? byId.get(e.episode) : undefined;
			if (!e.minutes && !e.episode) continue;
			if (e.episode) explicit.add(e.episode);
			sum += e.minutes || minutes(ep) * e.quantity;
			left -= e.quantity;
		}
		for (const e of ordered) {
			if (left <= 0) break;
			if (!explicit.has(e.id)) {
				sum += minutes(e) * Math.min(1, left);
				left--;
			}
		}
		if (left > 0) sum += left * minutes();
		return sum;
	};
	const sum =
		viewed(first, base) +
		(rounds ? viewed([], n) * rounds : 0) +
		viewed([], extra) +
		viewed(repeat, qty(repeat));
	return finish(
		sum,
		estimate || actual === "estimate"
			? "estimate"
			: derived
				? "runtime"
				: actual,
		missing,
	);
}
export function duration(i: Item, p: Prefs, m: Meta = {}) {
	const result = measure(i, p, m);
	return result.missing && !result.seconds ? null : result.seconds;
}
function subtotal(items: Item[], prefs: Prefs, metadata: Map<string, Meta>) {
	const sums = { movies: 0, tv: 0, anime: 0, manga: 0, books: 0 };
	const films = new Map<string, { seconds: number; used: boolean }>();
	let missing = 0;
	const unresolved = { ...sums };
	const quality = {
		recorded: 0,
		runtime: 0,
		estimate: 0,
		unresolved: 0,
		none: 0,
	};
	for (const i of items) {
		if (!Object.hasOwn(categories, i.category)) continue;
		const m = metadata.get(i.id),
			cat = i.category as Group;
		const contribution = measure(i, prefs, m),
			s = contribution.seconds;
		quality[contribution.quality]++;
		if (contribution.missing) {
			missing++;
			unresolved[cat]++;
		}
		if (!s) continue;
		if (
			cat === "movies" ||
			(cat === "anime" &&
				/movie|film/i.test(i.history?.format || m?.format || ""))
		) {
			const year = i.year || m?.year;
			const names = [
				i.title,
				...(i.history?.aliases || []),
				...(m?.aliases || []),
			]
				// Only group feature films across categories in the same release year.
				.map((name) => norm(name.replace(/:\s*the movie$/i, "")))
				.filter(Boolean);
			const other = cat === "movies" ? "anime" : "movies";
			const key = names.find(
				(name) => films.get(other + year + "|" + name)?.used === false,
			);
			if (key) {
				const old = films.get(other + year + "|" + key)!;
				old.used = true;
				sums[other] -= old.seconds;
				sums.anime += Math.max(s, old.seconds);
				continue;
			}
			const entry = { seconds: s, used: false };
			if (year)
				for (const name of names) films.set(cat + year + "|" + name, entry);
		}
		sums[cat] += s;
	}
	return {
		sums,
		unresolved,
		quality,
		missing,
		total: Math.round(Object.values(sums).reduce((a, b) => a + b, 0)),
	};
}
export type Totals = ReturnType<typeof subtotal>;
export function emptyTotals(): Totals {
	const sums = { movies: 0, tv: 0, anime: 0, manga: 0, books: 0 };
	return {
		sums,
		unresolved: { ...sums },
		missing: 0,
		total: 0,
		quality: { recorded: 0, runtime: 0, estimate: 0, unresolved: 0, none: 0 },
	};
}
// A film and its anime counterpart can cancel each other. Recompute only
// the affected release-year bucket, other records have independent buckets.
export class Ledger {
	private buckets = new Map<string, Map<string, Item>>();
	private rows = new Map<string, { key: string; signature: string }>();
	private subtotals = new Map<string, Totals>();
	private dirty = new Set<string>();
	private totals = emptyTotals();
	calculations = 0;
	remove(id: string) {
		const row = this.rows.get(id);
		if (!row) return;
		this.buckets.get(row.key)?.delete(id);
		this.rows.delete(id);
		this.dirty.add(row.key);
	}
	put(i: Item, p: Prefs, m?: Meta, force = false) {
		const signature = JSON.stringify([
			i.category,
			i.title,
			i.year,
			i.progress,
			i.total,
			i.runtime,
			i.edition,
			i.status,
			i.history,
			i.events.map((e) => [
				e.id,
				e.episode,
				e.date,
				e.kind,
				e.entry,
				e.minutes,
				e.quantity,
				e.estimate,
			]),
			i.category === "books"
				? p.bookSpeed
				: i.category === "manga"
					? p.mangaSpeed
					: null,
		]);
		if (!force && this.rows.get(i.id)?.signature === signature) return false;
		this.remove(i.id);
		const film =
			i.category === "movies" ||
			(i.category === "anime" &&
				/film|movie/i.test(i.history?.format || m?.format || ""));
		const year = i.year || m?.year;
		const key = film && year ? "film:" + year : "item:" + i.id;
		const bucket = this.buckets.get(key) || new Map();
		bucket.set(i.id, i);
		this.buckets.set(key, bucket);
		this.rows.set(i.id, { key, signature });
		this.dirty.add(key);
		return true;
	}
	flush(p: Prefs, meta: Map<string, Meta>) {
		const t = this.totals;
		for (const key of this.dirty) {
			const bucket = this.buckets.get(key)!;
			const before = this.subtotals.get(key) || emptyTotals();
			const after = subtotal([...bucket.values()], p, meta);
			this.calculations += bucket.size;
			for (const k of Object.keys(categories) as Group[]) {
				t.sums[k] += after.sums[k] - before.sums[k];
				t.unresolved[k] += after.unresolved[k] - before.unresolved[k];
			}
			for (const k of Object.keys(t.quality) as Quality[])
				t.quality[k] += after.quality[k] - before.quality[k];
			t.total += after.total - before.total;
			t.missing += after.missing - before.missing;
			if (bucket.size) this.subtotals.set(key, after);
			else {
				this.subtotals.delete(key);
				this.buckets.delete(key);
			}
		}
		this.dirty.clear();
		return {
			...t,
			sums: { ...t.sums },
			unresolved: { ...t.unresolved },
			quality: { ...t.quality },
		};
	}
}
export function aggregate(
	items: Item[],
	prefs: Prefs,
	metadata: Map<string, Meta>,
) {
	return subtotal(items, prefs, metadata);
}

export function regularEpisodes(i: Item, m: Meta) {
	const eps = m.episodes || [],
		h = i.history;
	const cutoff =
		[
			m.cutoff,
			h?.completedOn,
			h?.finished,
			i.events.find(
				(e) =>
					e.kind === "Completed" && !e.estimate && !e.entry?.startsWith("http"),
			)?.date,
		]
			.filter((s): s is string => !!s && !s.endsWith("-00"))
			.sort()[0] || new Date().toISOString().slice(0, 10);
	return eps.filter(
		(e) =>
			!e.special &&
			e.number !== null &&
			e.number > 0 &&
			e.season !== 0 &&
			(!e.date ? !m.guideVersion : e.date <= cutoff),
	);
}
