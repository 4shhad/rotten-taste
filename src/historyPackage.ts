import {
	finishScan,
	scan,
	type Input,
	type Scanned,
	type Collection,
} from "./exports.ts";
import {
	legacyFilm,
	combine,
	indexLibrary,
	needsEpisodes,
	type Row,
} from "./history.ts";
import { item as journalItem, type Data, type Item } from "./schema.ts";

export async function dropped(transfer: DataTransfer) {
	const files: Input[] = [];
	const roots = Array.from(transfer.items).map((i) => ({
		entry: i.webkitGetAsEntry?.(),
		file: i.getAsFile(),
	}));
	const fallback = Array.from(transfer.files);
	let count = 0;
	async function walk(e: FileSystemEntry, depth = 0) {
		if (++count > 10000 || depth > 32)
			throw Error("Too many files or nested folders.");
		if (e.isFile) {
			const file = await new Promise<File>((ok, err) =>
				(e as FileSystemFileEntry).file(ok, err),
			);
			files.push({ path: e.fullPath.replace(/^\//, ""), file });
		} else {
			const reader = (e as FileSystemDirectoryEntry).createReader();
			for (;;) {
				const batch = await new Promise<FileSystemEntry[]>((ok, err) =>
					reader.readEntries(ok, err),
				);
				if (!batch.length) break;
				for (const child of batch) await walk(child, depth + 1);
			}
		}
	}
	for (const { entry, file } of roots) {
		if (entry) await walk(entry);
		else if (file) files.push({ path: file.name, file });
	}
	return files.length
		? files
		: fallback.map((file) => ({
				path: file.webkitRelativePath || file.name,
				file,
			}));
}
export async function read(files: Input[], today: string, signal: AbortSignal) {
	const scanned =
		typeof Worker === "undefined"
			? await scan(files, today)
			: await new Promise<Scanned>((resolve, reject) => {
					const worker = new Worker(
						new URL("./letter.worker.ts", import.meta.url),
						{ type: "module" },
					);
					const stop = () => {
						worker.terminate();
						signal.removeEventListener("abort", cancel);
					};
					const cancel = () => {
						stop();
						reject(Error("Reading cancelled."));
					};
					signal.addEventListener("abort", cancel, { once: true });
					worker.onmessage = ({ data }) => {
						stop();
						if (data.error) reject(Error(data.error));
						else resolve(data.scan);
					};
					worker.onerror = () => {
						stop();
						reject(Error("Reader unavailable. Reload and retry."));
					};
					worker.postMessage({ files, today });
				});
	signal.throwIfAborted();
	return finishScan(scanned, today);
}
function listChanges(d: Data, lists: Collection[]) {
	if (!lists.length) return { lists: d.lists, changed: 0 };
	const { links } = indexLibrary(d.items);
	const next = new Map(d.lists.map((l) => [l.id, l]));
	let changed = 0;
	for (const list of lists) {
		const old = next.get(list.id);
		if (old?.public || old?.tiers.length) continue;
		const members = new Set(old?.items.map((x) => x.id));
		const size = members.size;
		for (const k of list.keys) {
			const id = links.get(k)?.id;
			if (id) members.add(links.get(id)?.id || id);
		}
		if (members.size === size) continue;
		changed++;
		next.set(list.id, {
			...(old || {
				id: list.id,
				title: list.title,
				description: list.description,
				tiers: [],
				public: false,
				cover: "",
			}),
			items: [...members].map((id) => ({ id, tier: "" })),
		});
	}
	return { changed, lists: [...next.values()] };
}
export function report(rows: Row[], chosen: Set<Row>) {
	const counts: Record<string, number[]> = {};
	for (const r of rows) {
		const i = r.source,
			k = chosen.has(r)
				? 0
				: r.error && r.error !== "Pending"
					? 3
					: !r.target && !r.error
						? 2
						: 1;
		for (const [name, n] of Object.entries({
			Titles: 1,
			Ratings: Number(!!i.rating),
			Likes: Number(i.fav),
			Reviews: Math.max(
				Number(!!i.review),
				i.events.filter((e) => e.text).length,
			),
			Watchlist: Number(
				!!i.history?.watchlist ||
					(i.status === "Planned" && i.source === "MyAnimeList"),
			),
			Diary: i.events.length,
		})) {
			counts[name] ??= [0, 0, 0, 0];
			counts[name][k] += n;
		}
	}
	return counts;
}
export function detected(rows: Row[], lists: Collection[]) {
	const all = rows.map((r) => r.source);
	const events = all.flatMap((i) => i.events);
	return {
		Watched: all.filter(
			(i) =>
				["movies", "anime", "tv"].includes(i.category) &&
				i.status === "Completed",
		).length,
		Ratings: all.filter((i) => i.rating).length,
		Liked: all.filter((i) => i.fav).length,
		Reviews: all.reduce(
			(n, i) =>
				n + Math.max(Number(!!i.review), i.events.filter((e) => e.text).length),
			0,
		),
		"Watch / read later": all.filter(
			(i) =>
				i.history?.watchlist ||
				(i.source === "MyAnimeList" && i.status === "Planned"),
		).length,
		"Diary events": events.filter((e) => e.entry !== "lb:marked").length,
		"Marked watched only": events.filter((e) => e.entry === "lb:marked").length,
		Rewatches:
			events.filter((e) => e.kind === "Rewatch").length +
			all.reduce(
				(n, i) => n + (i.category === "anime" ? i.history?.repeats || 0 : 0),
				0,
			),
		"Custom lists": lists.length,
	};
}
export function highlights(i: Item) {
	return [
		i.status === "Completed" && i.category === "movies"
			? "Watched"
			: i.status === "Planned" && i.source === "Letterboxd"
				? ""
				: i.status,
		i.rating ? i.rating + "/10" : "",
		i.fav ? "Liked" : "",
		i.review ? "Review" : "",
		i.history?.watchlist ? "Watch later" : "",
		i.history?.profileRank ? "Profile favourite #" + i.history.profileRank : "",
		i.events.some((e) => e.entry !== "lb:marked")
			? "Diary"
			: i.history?.marked
				? "Marked " + i.history.marked
				: "",
		i.events.some((e) => e.kind === "Rewatch") ? "Rewatch" : "",
	]
		.filter(Boolean)
		.join(" · ");
}

// Resolve against the latest journal at commit time. Keep personal edits on replay.
export function mergeBatch(d: Data, rows: Row[], lists: Collection[]) {
	const items = new Map(d.items.map((i) => [i.id, i]));
	const { links } = indexLibrary(d.items);
	const replaced = new Map<string, string>();
	let changed = false;
	for (const r of rows) {
		const i = r.source;
		const legacy = legacyFilm(i, links);
		const prior = links.get(i.id);
		const linked =
			prior?.id.startsWith("lb:") || prior?.id.startsWith("letterboxd:")
				? undefined
				: prior;
		// A failed lookup must never replace a saved item with an unresolved stub.
		if ((legacy || (prior && !linked)) && !r.target) {
			r.outcome = "unmatched";
			r.target = undefined;
			continue;
		}
		const c = linked && linked.category !== "unmatched" ? linked : r.target;
		const target = c || { ...i, category: "unmatched" };
		const previous = items.get(target.id);
		const orphan =
			linked?.category === "unmatched"
				? linked
				: legacy || (prior?.id.startsWith("lb:") ? prior : undefined);
		if (
			(legacy && prior && prior.id !== legacy.id) ||
			(orphan && previous && previous.id !== orphan.id)
		) {
			// Conflicting personal records need reconciliation before either ID can be retired.
			r.outcome = "unmatched";
			r.target = undefined;
			continue;
		}
		const old = previous || orphan;
		const same = old?.history?.keys.includes(i.id);
		let next = combine(i, target, previous);
		if (orphan && !previous && c) {
			// Retain original notes, event IDs and any edits when resolving a saved record.
			const promoted = {
				...orphan,
				id: c.id,
				category: c.category,
				title: c.title,
				year: c.year,
				source: next.source,
				url: next.url,
				creator: next.creator,
				genres: next.genres,
				cover: next.cover,
				runtime: next.runtime,
				history: { ...orphan.history!, ...next.history },
			};
			next = combine(i, c, promoted);
		}
		if (old) {
			const events = new Map(
				old.events
					.filter((e) => e.entry)
					.map((e) => [JSON.stringify([e.entry, e.date, e.kind]), e]),
			);
			next.events = next.events.map((e) => {
				const existing = events.get(JSON.stringify([e.entry, e.date, e.kind]));
				return existing ? { ...e, ...existing } : e;
			});
			const series = needsEpisodes({ ...r, target });
			const sourceAdvanced =
				old.status === "Planned" &&
				!old.history?.statusEdited &&
				i.status === "Completed" &&
				((old === legacy &&
					old.added === i.history?.marked &&
					!old.history?.watchlist &&
					!old.events.some((e) => !e.entry)) ||
					(same &&
						old.history?.watchlist &&
						!old.history.marked &&
						!old.events.length));
			next = {
				...next,
				rating: old.rating ?? next.rating,
				fav:
					same && (old.history?.liked || old.history?.profileRank)
						? old.fav
						: next.fav || old.fav,
				review: old.review || next.review,
				spoiler: old.review ? old.spoiler : next.spoiler,
				status:
					sourceAdvanced || old.status === "Saved" ? i.status : old.status,
				total: old.total ?? next.total,
				progress: series && !previous ? 0 : old.progress || next.progress,
				history: {
					...next.history!,
					...old.history,
					keys: next.history!.keys,
					aliases: next.history!.aliases,
				},
			};
		}
		if (orphan && target.id !== orphan.id) {
			items.delete(orphan.id);
			replaced.set(orphan.id, target.id);
		}
		if (
			r.target &&
			i.source === "MyAnimeList" &&
			r.target.id === i.id &&
			next.id === i.id
		) {
			next.cover ||= r.target.cover || "";
			next.year ||= r.target.year || "";
			next.runtime ||= r.target.runtime;
		}
		const parsed = journalItem.parse(next);
		const modified =
			!previous ||
			JSON.stringify(journalItem.parse(previous)) !== JSON.stringify(parsed);
		changed ||= modified;
		items.set(parsed.id, parsed);
		links.set(i.id, parsed);
		r.target = c;
		r.error = undefined;
		r.options = [];
		r.outcome = !c
			? "unmatched"
			: modified
				? old
					? "repaired"
					: "imported"
				: "duplicate";
	}
	const data = {
		...d,
		items: [...items.values()],
		lists: replaced.size
			? d.lists.map((l) => ({
					...l,
					items: [
						...new Map(
							l.items.map((x) => {
								const id = replaced.get(x.id) || x.id;
								return [id, { ...x, id }];
							}),
						).values(),
					],
				}))
			: d.lists,
	};
	const change = listChanges(data, lists);
	return {
		data: { ...data, lists: change.lists },
		changed: changed || change.changed > 0,
		lists: change.changed,
	};
}
