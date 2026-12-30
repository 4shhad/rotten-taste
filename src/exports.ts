import Papa from "papaparse";
import { blank, uid } from "./domain.ts";
import type { Item } from "./schema.ts";

const limit = 32 * 1024 * 1024;
const decode = (bytes: Uint8Array) =>
	new TextDecoder("utf-8", { fatal: true }).decode(bytes);
const pause = () => new Promise((r) => setTimeout(r, 0));
function check(
	ok: unknown,
	why = "Malformed or unsupported export",
): asserts ok {
	if (!ok) throw Error(why);
}
async function inflate(
	bytes: Uint8Array,
	format: CompressionFormat,
	max: number,
) {
	const reader = new Blob([Uint8Array.from(bytes)])
		.stream()
		.pipeThrough(new DecompressionStream(format))
		.getReader();
	const parts: Uint8Array<ArrayBuffer>[] = [];
	let n = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		n += value.length;
		if (n > max) {
			await reader.cancel();
			throw Error("Expanded file too large");
		}
		parts.push(Uint8Array.from(value));
	}
	return new Uint8Array(await new Blob(parts).arrayBuffer());
}
const crcTable = Uint32Array.from({ length: 256 }, (_, v) => {
	for (let j = 0; j < 8; j++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
	return v;
});
const allowed = /^(?:watched|ratings|watchlist|diary|reviews|films)\.csv$/i;
// Read only named CSV members. No paths are extracted to disk.
const baseName = (path: string) => path.split("/").at(-1)!.toLowerCase();
function supported(path: string) {
	const name = path.toLowerCase(),
		base = baseName(name);
	if (
		/(^|\/)(\.\.|\.|__macosx|deleted|orphaned|\.[^/]*)(\/|$)/.test(name) ||
		name.includes("\\") ||
		name.startsWith("/")
	)
		return false;
	if (/(^|\/)lists\//.test(name)) return base.endsWith(".csv");
	if (/(^|\/)likes\//.test(name)) return base === "films.csv";
	return (
		base === "profile.csv" || allowed.test(base) || /\.(xml|gz)$/.test(base)
	);
}
export type Input = { path: string; file: File };
async function archive(
	b: Uint8Array,
	receive: (path: string, bytes: Uint8Array) => Promise<void>,
	skip: (path: string) => void,
) {
	const v = new DataView(b.buffer, b.byteOffset, b.length),
		u = (p: number) => v.getUint32(p, true),
		w = (p: number) => v.getUint16(p, true);
	let end = b.length - 22;
	while (end >= Math.max(0, b.length - 65557) && u(end) !== 0x06054b50) end--;
	check(
		end >= 0 &&
			u(end) === 0x06054b50 &&
			end + 22 + w(end + 20) === b.length &&
			!u(end + 4) &&
			w(end + 10) < 10000,
	);
	let p = u(end + 16),
		remaining = limit;

	for (let i = 0; i < w(end + 10); i++) {
		check(u(p) === 0x02014b50);
		const name = decode(b.subarray(p + 46, p + 46 + w(p + 28)));
		const k = p;
		p += 46 + w(p + 28) + w(p + 30) + w(p + 32);
		if (name.endsWith("/")) continue;
		if (!supported(name)) {
			skip(name);
			continue;
		}
		const off = u(k + 42),
			size = u(k + 24),
			method = w(k + 10),
			len = u(k + 20);
		check(
			!(w(k + 8) & 1) &&
				[0, 8].includes(method) &&
				size <= remaining &&
				u(off) === 0x04034b50,
		);
		const start = off + 30 + w(off + 26) + w(off + 28);
		check(start + len <= u(end + 16));
		const raw = b.subarray(start, start + len),
			bytes = method ? await inflate(raw, "deflate-raw", size) : raw;
		let crc = -1;
		for (const x of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ x) & 255];
		check(
			bytes.length === size && ~crc >>> 0 === u(k + 16),
			"Damaged ZIP member",
		);
		await receive(name, bytes);
		remaining -= size;
	}
	check(p === end);
}
function date(s: string) {
	if (!s || s === "0000-00-00") return undefined;
	check(
		/^\d{4}-\d\d-\d\d$/.test(s) &&
			Number.isFinite(Date.parse(s)) &&
			new Date(s).toISOString().startsWith(s),
		"Invalid calendar date",
	);
	return s;
}
function count(v: string) {
	check(/^\d{1,7}$/.test(v || "0"), "Invalid count");
	return Number(v || 0);
}
export const norm = (t: string) =>
	t
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
export async function letter(files: Map<string, string>, today: string) {
	const map = new Map<string, Item>(),
		seen = new Set<string>();
	for (const file of [
		"watchlist",
		"films",
		"watched",
		"diary",
		"reviews",
		"ratings",
	]) {
		const input = files.get(file + ".csv");
		if (!input?.trim()) continue;
		const result = Papa.parse<Record<string, string>>(input, {
			delimiter: ",",
			header: true,
			skipEmptyLines: "greedy",
			transformHeader: (h) => h.trim(),
		});
		check(
			!result.errors.length &&
				result.meta.fields?.includes("Name") &&
				result.meta.fields.includes("Year") &&
				(!["diary", "reviews"].includes(file) ||
					result.meta.fields.includes("Watched Date")) &&
				(file !== "ratings" || result.meta.fields.includes("Rating")) &&
				(file !== "reviews" || result.meta.fields.includes("Review")),
			"Check CSV headings, quoting and field counts",
		);
		let j = 0;
		for (const r of result.data) {
			if (++j % 250 === 0) await pause();
			const name = r.Name.trim(),
				year = r.Year.trim(),
				uri = r["Letterboxd URI"] || "";
			check(
				name &&
					name.length <= 500 &&
					/^([0-9]{4})?$/.test(year) &&
					uri.length < 400,
			);
			const key = "lb:" + name.normalize("NFC") + "|" + year;
			check(key.length <= 500);
			const i = map.get(key) ?? {
				...blank("movies", today),
				status: "Saved" as const,
				title: name,
				year,
				id: key,
				source: "Letterboxd",
				history: { keys: [key], imported: today },
			};
			map.set(key, i);
			const h = i.history!,
				marked = date(r.Date),
				watched = date(r["Watched Date"]);
			if (marked && marked < i.added) i.added = marked;
			if (
				uri &&
				!["diary", "reviews"].includes(file) &&
				/^https:\/\/boxd\.it\/[a-zA-Z0-9]+$/.test(uri) &&
				!h.keys.includes(uri)
			) {
				check(
					!h.keys.some((k) => k.startsWith("https://boxd.it/")),
					"Different Letterboxd IDs share a title and year. Import the affected CSVs separately.",
				);
				h.keys.push(uri);
			}
			if (file === "films") {
				i.fav = true;
				h.liked = marked;
				continue;
			}
			if (file === "watchlist") {
				if (i.status === "Saved") i.status = "Planned";
				h.watchlist = true;
				h.listed = marked;
				continue;
			}
			if (file === "watched") h.marked = marked;

			if (
				file === "watched" ||
				file === "diary" ||
				(file === "reviews" && watched)
			)
				i.status = "Completed";
			const score = Number(r.Rating || 0) * 2;
			check(!r.Rating || score >= 1, "Invalid rating");
			check(
				Number.isInteger(score) && score >= 0 && score <= 10,
				"Invalid Letterboxd rating",
			);
			if (score) {
				i.rating = score;
				if (file === "ratings") h.rated = marked;
			}
			const reviewMeta = r.Review
				? {
						published: marked,
						reviewRating: score || undefined,
						reviewSpoiler: /^(true|yes|1)$/i.test(
							r.Spoiler ||
								r.Spoilers ||
								r["Contains Spoilers"] ||
								r["Contains Spoiler"] ||
								"",
						),
					}
				: {};
			if (r.Review) {
				i.spoiler = !!reviewMeta.reviewSpoiler;
				i.review = r.Review;
			}
			if (file !== "diary" && file !== "reviews") continue;
			const again = /^(yes|true|1)$/i.test(r.Rewatch || "");
			const entry = uri || [marked, watched, again, score].join("|");
			const token = JSON.stringify([key, entry, watched, again]);
			if (file === "reviews" && r.Review) {
				const associated = i.events.find(
					(e) =>
						!e.text &&
						e.date === (watched || marked) &&
						(!!watched || e.logged === marked) &&
						(e.kind === "Rewatch") === again,
				);
				if (associated) {
					Object.assign(associated, reviewMeta, { text: r.Review });
					seen.add(token);
					continue;
				}
			}
			if (seen.has(token)) {
				const e = i.events.find(
					(e) => e.entry === entry && e.date === (watched || marked),
				);
				if (e && r.Review) Object.assign(e, reviewMeta, { text: r.Review });
				continue;
			}
			seen.add(token);
			const when = watched || marked;
			if (when)
				i.events.push({
					id: uid(),
					entry,
					date: when,
					logged: marked,
					stars: score || undefined,
					text: r.Review || undefined,
					...reviewMeta,
					estimate: !watched,
					context: watched ? "Letterboxd" : "Letterboxd · activity date only",
					kind: again ? "Rewatch" : "Completed",
					minutes: null,
					quantity: 1,
				});
		}
	}
	for (const i of map.values()) {
		if (i.history?.marked && !i.events.length)
			i.events.push({
				id: uid(),
				entry: "lb:marked",
				date: i.history.marked,
				kind: "Marked watched",
				estimate: true,
				quantity: 1,
				minutes: null,
				context: "Letterboxd activity date · viewing date unknown",
			});
		if (i.status === "Completed") i.progress = Math.max(1, i.events.length);
	}
	return [...map.values()];
}
export async function mal(input: string, today: string) {
	check(
		!/<!DOCTYPE|<!ENTITY/i.test(input),
		"XML declarations with external or custom entities are unsupported",
	);
	const doc = new DOMParser().parseFromString(input, "application/xml");
	check(
		!doc.querySelector("parsererror") &&
			doc.documentElement.localName === "myanimelist",
		"Invalid MAL XML",
	);
	return malRecords(
		Array.from(
			doc.querySelectorAll("myanimelist > anime, myanimelist > manga"),
		),
		today,
	);
}
export async function malRecords(
	records: Pick<Element, "children" | "localName">[],
	today: string,
) {
	const map = new Map<string, Item>();
	let j = 0;
	for (const a of records) {
		if (++j % 200 === 0) await pause();
		const fields = new Map(
			Array.from(a.children, (c) => [c.localName, c.textContent?.trim() || ""]),
		);
		const get = (...ks: string[]) =>
			ks.map((k) => fields.get(k)).find(Boolean) || "";
		const anime = a.localName === "anime",
			cat = a.localName;
		const id = get(
				anime ? "series_animedb_id" : "manga_mangadb_id",
				"series_mangadb_id",
			),
			title = get("series_title", "manga_title");
		check(
			/^[1-9]\d{0,9}$/.test(id) && title && title.length <= 500,
			"Missing MAL identifier or title",
		);
		const key = "mal:" + cat + ":" + id;
		const i = blank(cat, today);
		i.id = key;
		i.title = title;
		i.source = "MyAnimeList";
		i.year =
			get("series_start", "series_start_date", "manga_start_date").match(
				/^[1-9]\d{3}/,
			)?.[0] || "";
		i.url = "https://myanimelist.net/" + cat + "/" + id;
		const state = norm(get("my_status"));
		const statuses: Record<string, Item["status"]> = {
			completed: "Completed",
			watching: "Active",
			reading: "Active",
			dropped: "Dropped",
			"on hold": "Paused",
			"plan to watch": "Planned",
			"plan to read": "Planned",
		};
		check(Object.hasOwn(statuses, state), "Unknown MAL status for " + title);
		i.status = statuses[state];
		i.rating = count(get("my_score")) || null;
		check(!i.rating || i.rating <= 10);
		i.progress = count(
			get(
				anime ? "my_watched_episodes" : "my_read_chapters",
				"my_chapters_read",
			),
		);
		i.total =
			count(
				get(anime ? "series_episodes" : "manga_chapters", "series_chapters"),
			) || null;
		const partial = (s: string) => {
			if (/^\d{4}-(0[1-9]|1[012]|00)-00$/.test(s))
				return s === "0000-00-00" ? undefined : s;
			return date(s);
		};
		const started = partial(get("my_start_date")),
			finished = partial(get("my_finish_date"));
		i.history = {
			keys: [key],
			imported: today,
			started,
			finished,
			format: get("series_type", "manga_type"),
			aliases: [
				get("series_english", "manga_english"),
				get("series_japanese", "manga_japanese"),
			].filter(Boolean),
			volumes: anime
				? undefined
				: count(get("my_read_volumes", "my_volumes_read")),
			volumeTotal: anime
				? undefined
				: count(get("manga_volumes", "series_volumes")),
			repeats: count(get("my_times_watched", "my_times_read")),
			repeating: /^(1|yes|true)$/i.test(get("my_rewatching", "my_rereading")),
			repeatProgress: count(
				get("my_rewatching_ep", "my_rereading_chap", "my_rereading_chapter"),
			),
		};
		if (started && !started.endsWith("-00")) i.added = started;
		if (finished && !finished.endsWith("-00") && i.status === "Completed")
			i.events.push({
				date: finished,
				id: uid(),
				kind: "Completed",
				entry: key + ":finish",
				quantity: 0,
				minutes: null,
				estimate: false,
			});
		if (started && !started.endsWith("-00"))
			i.events.push({
				id: uid(),
				date: started,
				kind: anime ? "Started watching" : "Started reading",
				entry: key + ":start",
				quantity: 0,
				minutes: null,
				estimate: false,
			});
		else if (finished && !finished.endsWith("-00")) i.added = finished;
		const prev = map.get(key);
		check(
			!prev ||
				JSON.stringify({ ...prev, events: [] }) ===
					JSON.stringify({ ...i, events: [] }),
			"Conflicting MAL rows for " + title,
		);
		map.set(key, i);
	}
	return [...map.values()];
}
export type Collection = {
	id: string;
	title: string;
	description: string;
	keys: string[];
};
export type Package = {
	rows: Item[];
	lists: Collection[];
	warnings: string[];
	files: number;
};
export type Scanned = Package & { xml: string[] };
function parseList(
	path: string,
	text: string,
	items: Map<string, Item>,
	today: string,
) {
	const csv = Papa.parse<string[]>(text, {
		delimiter: ",",
		skipEmptyLines: "greedy",
	});
	const at = csv.data.findIndex(
		(r) => r.includes("Position") && r.includes("Name") && r.includes("Year"),
	);
	if (at < 0 || csv.errors.length) return;
	const pre = csv.data.slice(0, at),
		meta = pre.findIndex((r) => r.includes("Name"));
	const get = (field: string) =>
		meta < 0 ? "" : pre[meta + 1]?.[pre[meta].indexOf(field)]?.trim() || "";
	const title = get("Name") || path.split("/").at(-1)!.slice(0, -4);
	const id =
		"lb-list:" +
		encodeURIComponent(get("URL") || get("Letterboxd URI") || title);
	check(
		id.length <= 500 && title.length <= 500,
		"List name or identifier too long",
	);
	const keys = new Set<string>();
	for (const row of csv.data.slice(at + 1)) {
		const name = row[csv.data[at].indexOf("Name")]?.trim(),
			year = row[csv.data[at].indexOf("Year")]?.trim() || "";
		check(name && /^([0-9]{4})?$/.test(year), "Invalid list entry in " + path);
		const key = "lb:" + name.normalize("NFC") + "|" + year;
		check(key.length <= 500);
		keys.add(key);
		if (!items.has(key))
			items.set(key, {
				...blank("movies", today),
				status: "Saved" as const,
				title: name,
				id: key,
				year,
				source: "Letterboxd",
				history: { keys: [key], imported: today },
			});
	}
	return {
		id,
		title,
		description: get("Description").slice(0, 500),
		keys: [...keys],
	};
}
// One shared expansion budget applies across loose files and every archive member.
export async function scan(inputs: Input[], today: string): Promise<Scanned> {
	const csv = new Map<string, string>(),
		lists: Collection[] = [],
		xml: string[] = [],
		warnings: string[] = [],
		custom: [string, string][] = [];
	let budget = limit,
		files = 0,
		raw = 0,
		entries = 0;
	const skip = (path: string) => {
		if (warnings.length < 100)
			warnings.push(
				(/(^|\/)deleted\//i.test(path)
					? "Deleted activity excluded · "
					: /(^|\/)orphaned\//i.test(path)
						? "Orphaned activity excluded · "
						: /(^|\/)likes\//i.test(path)
							? "Non-film likes excluded · "
							: /comments.csv$/i.test(path)
								? "Comments excluded · "
								: "Ignored · ") + path.slice(-120),
			);
		else if (warnings.length === 100)
			warnings.push("Further unsupported files omitted");
	};
	const receive = async (path: string, bytes: Uint8Array) => {
		check(
			++entries <= 10000 && bytes.length <= budget,
			"Expanded package exceeds 32 MiB or 10,000 files",
		);
		const name = baseName(path);
		if (!bytes.length) {
			skip(path);
			return;
		}
		if (name.endsWith(".gz")) bytes = await inflate(bytes, "gzip", budget);
		budget -= bytes.length;
		const text = decode(bytes);
		if (/\.(gz|xml)$/.test(name)) {
			if (!/<myanimelist[\s>]/i.test(text)) {
				skip(path);
				return;
			}
			xml.push(text);
		} else if (
			/(^|\/)lists\//i.test(path) ||
			/^Letterboxd list export/i.test(text)
		)
			custom.push([path, text]);
		else {
			if (csv.has(name)) {
				if (csv.get(name) === text) {
					skip(path);
					return;
				}
				throw Error(
					"Different copies of " +
						name +
						" found. Choose a single Letterboxd export.",
				);
			}
			csv.set(name, text);
		}
		files++;
	};
	check(inputs.length <= 10000, "Select up to 10,000 files");
	for (const { path, file } of inputs) {
		if (!supported(path) && !path.toLowerCase().endsWith(".zip")) {
			skip(path);
			continue;
		}
		raw += file.size;
		check(raw <= limit, "Choose an export up to 32 MiB");
		const bytes = new Uint8Array(await file.arrayBuffer());
		if (/\.zip$/i.test(path)) await archive(bytes, receive, skip);
		else await receive(path, bytes);
	}
	const items = new Map((await letter(csv, today)).map((i) => [i.id, i]));
	const profile = csv.get("profile.csv");
	if (profile) {
		const field = Papa.parse<Record<string, string>>(profile, {
			header: true,
			delimiter: ",",
			preview: 1,
		}).data[0]?.["Favorite Films"];
		if (field) {
			const refs = new Map(
				[...items.values()].flatMap((i) =>
					i.history!.keys.map((k) => [k, i] as const),
				),
			);
			for (const [rank, url] of field.split(",").entries()) {
				const record = refs.get(url.trim());
				if (record?.history) {
					record.history.profileRank = rank + 1;
					record.fav = true;
				} else
					warnings.push(
						"Profile favourite " +
							(rank + 1) +
							" has no corresponding film record.",
					);
			}
		} else {
			files--;
			skip("profile.csv (no favourite references)");
		}
	}
	for (const [path, text] of custom) {
		const list = parseList(path, text, items, today);
		if (list) lists.push(list);
		else {
			skip(path);
			files--;
		}
	}
	return { rows: [...items.values()], lists, xml, warnings, files };
}
export async function finishScan(
	scan: Scanned,
	today: string,
): Promise<Package> {
	const { xml, rows, lists, warnings, files } = scan;
	const items = new Map(rows.map((i) => [i.id, i]));
	for (const input of xml) {
		const records = await mal(input, today);
		for (const i of records) {
			const existing = items.get(i.id);
			if (existing) {
				check(
					JSON.stringify({ ...existing, events: [] }) ===
						JSON.stringify({ ...i, events: [] }),
					"Conflicting MAL exports for " + i.title + ". Select one version.",
				);
				continue;
			}
			items.set(i.id, i);
		}
	}
	check(
		items.size,
		"No supported titles found. " + warnings.slice(0, 3).join(", "),
	);
	return { rows: [...items.values()], lists, warnings, files };
}
export async function parseExport(f: File, _source: string, today: string) {
	return (
		await finishScan(await scan([{ path: f.name, file: f }], today), today)
	).rows;
}
