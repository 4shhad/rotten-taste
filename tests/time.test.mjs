import { test } from "node:test";
import assert from "node:assert/strict";
import { blank, empty } from "../src/domain.ts";
import {
	duration,
	measure,
	aggregate,
	hours,
	expanded,
} from "../src/lifetime.ts";
import { TimeQueue, keyFor, timeSource } from "../src/timeQueue.ts";
import { seriesMetadata } from "../providers.mjs";
globalThis.matchMedia = () => ({ matches: false });
const date = "2026-12-24";
const prefs = empty().prefs;
const item = (category, values = {}) => ({
	...blank(category, date),
	title: "Example",
	status: "Completed",
	...values,
});
const logs = (quantity, minutes, kind = "Session", other = {}) => ({
	id: crypto.randomUUID(),
	quantity,
	minutes,
	kind,
	date,
	estimate: false,
	...other,
});
const eps = (times, season = 1) =>
	times.map((minutes, j) => ({
		id: season * 100 + j,
		minutes,
		number: j + 1,
		season,
	}));
const minutes = (i, m) => duration(i, prefs, m) / 60;
test("streaming reference editions, regular episodes only, series totals and 77 h slot reproduction", () => {
	// Prime Video seasons 1–5, https://www.primevideo.com/detail/0J99HLZ24FIDZDQWZM1USCBCJI
	// Netflix 81756069 and TVmaze 78570. Whole-minute listings, no private journal.
	const lost = item("tv", { id: "tvmaze:12", title: "Lost Girl" });
	const ad = item("tv", { id: "tvmaze:78570", title: "Adolescence" });
	const seasons = [13, 22, 13, 13, 16].flatMap((count, j) =>
		eps(
			Array.from({ length: count }, (_, k) => (j === 4 && k === 5 ? 43 : 44)),
			j + 1,
		),
	);
	const old = { episodes: seasons.map((e) => ({ ...e, minutes: 60 })) };
	const current = { episodes: [...seasons, ...eps([30, 60, 60], 0)] };
	const four = { episodes: eps([65, 51, 52, 60]) };
	assert.equal(hours(duration(lost, prefs, old)), "77.00");
	assert.equal(minutes(lost, current), 3387);
	assert.equal(minutes(ad, four), 228);
	const value = aggregate(
		[lost, ad],
		prefs,
		new Map([
			[lost.id, current],
			[ad.id, four],
		]),
	);
	assert.equal(value.total, 3615 * 60);
	assert.equal(hours(value.total), "60.25");
	assert.equal(expanded(value.total), "2 days, 12 hours and 15 minutes");
});
test("season cutoffs, specials, repeated sessions, actual minutes, planned and dropped progress", () => {
	const m = {
		episodes: [
			...eps([74, 41, 90]),
			{ ...eps([66], 2)[0], date: "2026-01-01" },
			...eps([18], 0),
		],
	};
	const tv = item("tv", { history: { keys: [], completedOn: "2025-03-04" } });
	assert.equal(minutes(tv, m), 205);
	tv.events = [logs(1, null, "Session", { episode: 1 })];
	m.episodes[4].id = 1;
	assert.equal(minutes(tv, m), 223);
	tv.events = [
		logs(1, 12, "Session", { episode: 101 }),
		logs(1, null, "Rewatch", { episode: 102 }),
	];
	assert.equal(minutes(tv, m), 266);
	for (const status of ["Dropped", "Planned", "Paused", "Active"]) {
		assert.equal(minutes({ ...tv, events: [], status, progress: 2 }, m), 115);
	}
	assert.equal(minutes({ ...tv, events: [], status: "Planned" }, m), 0);
});
test("anime broadcast suspicion, genuine 30, shorts, films, extended episodes, OVA, ONA and special", () => {
	const tv = item("anime", { total: 3, history: { keys: [], format: "TV" } });
	const metadata = {
		episodes: [{ ...eps([30])[0], slot: true }, ...eps([30, 55], 2)],
	};
	assert.equal(minutes(tv, metadata), 109);
	assert.equal(minutes(tv, { runtime: 30 }), 90);
	assert.equal(minutes(tv, { runtime: 23, episodes: metadata.episodes }), 108);
	assert.equal(measure(tv, prefs).quality, "estimate");
	for (const [format, runtime] of [
		["OVA", 51],
		["ONA", 8],
		["Movie", 96],
		["Special", 39],
		["Short", 4],
	]) {
		const i = item("anime", { total: 1, history: { format, keys: [] } });
		assert.equal(duration(i, prefs), null);
		assert.equal(minutes(i, { runtime }), runtime);
	}
});
test("edition and volume manga, reading formats, recorded sessions, word count, partial reading and repeats", () => {
	const manga = item("manga", { edition: "OL123M" });
	assert.equal(keyFor(manga), "OL123M");
	assert.equal(duration(manga, prefs), null);
	assert.equal(minutes(manga, { pages: 180 }), 60);
	for (const [format, pages] of [
		["standard", 19],
		["monthly", 45],
		["web", 10],
		["one-shot", 50],
	]) {
		assert.equal(
			duration(
				{
					...manga,
					history: { keys: [], format },
					progress: 2,
					status: "Active",
				},
				prefs,
			),
			2 * pages * 20,
		);
	}
	assert.equal(minutes({ ...manga, history: { keys: [], volumes: 2 } }), 120);
	assert.equal(
		minutes({
			...manga,
			status: "Paused",
			history: { keys: [], pagesRead: 30 },
		}),
		10,
	);
	assert.equal(minutes({ ...manga, total: 5, events: [logs(5, 17)] }), 17);
	const book = item("books", {
		total: 200,
		history: { keys: [], wordCount: 40000 },
	});
	assert.equal(minutes(book), 160);
	assert.equal(minutes({ ...book, status: "Planned", progress: 25 }), 20);
	assert.equal(
		minutes({ ...book, events: [logs(200, 100), logs(50, 30, "Reread")] }),
		130,
	);
	assert.equal(duration(item("books"), prefs), null);
	assert.equal(
		minutes(item("books", { history: { keys: [], readingMinutes: 55 } })),
		55,
	);
});
test("film edition, duplicate representations, timed partial sessions and five-category scope", () => {
	const film = item("movies", {
		runtime: 135,
		progress: 1,
		events: [logs(1, null), logs(1, null, "Rewatch")],
	});
	assert.equal(minutes(film, { runtime: 120 }), 270);
	assert.equal(minutes({ ...film, events: [logs(1, 42)] }), 42);
	assert.equal(
		minutes({ ...film, progress: 0.5, status: "Paused", events: [] }),
		67.5,
	);
	const entries = [
		film,
		...[
			"tv",
			"anime",
			"manga",
			"books",
			"songs",
			"albums",
			"games",
			"comics",
		].map((c) => item(c, { events: [logs(1, 10)], total: 1 })),
	];
	const out = aggregate(entries, prefs, new Map());
	assert.equal(out.total, 310 * 60);
	assert.equal(Object.keys(out.sums).length, 5);
});
function storage() {
	let cp;
	const data = new Map();
	return {
		load: () => cp,
		save: (v) => {
			cp = structuredClone(v);
		},
		read: async (keys) =>
			new Map(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)])),
		write: async (k, v) => data.set(k, v),
	};
}
async function until(fn) {
	for (let n = 0; n < 500; n++) {
		if (fn()) return;
		await new Promise((r) => setTimeout(r, 8));
	}
	assert.fail("Timed out");
}
test("1,000 titles, incremental edits, cross-route subscription, persistent cache, restart, isolation", async (t) => {
	const store = storage();
	const d = empty();
	d.items = Array.from({ length: 1000 }, (_, n) =>
		item("movies", { id: "tmdb:movie:" + (n + 1) }),
	);
	let calls = 0,
		live = 0,
		peak = 0;
	const opts = {
		storage: store,
		spacing: 0,
		lookup: async () => {
			calls++;
			live++;
			peak = Math.max(peak, live);
			await new Promise((r) => setTimeout(r, 4));
			live--;
			return { runtime: 91 };
		},
	};
	const q = new TimeQueue("one", opts);
	t.after(() => q.close());
	const start = performance.now();
	await q.update(d, "1");
	timeSource(d).subscribe(() => {})();
	await until(() => !q.snapshot().pending);
	const elapsed = performance.now() - start;
	console.log("1000 fixture lookups ms", elapsed.toFixed(1), "peak", peak);
	assert.equal(calls, 1000);
	assert.ok(peak <= 3);
	assert.equal(q.snapshot().value.total, 5460000);
	const before = q.calculations;
	const next = structuredClone(d);
	next.items[20].progress = 2;
	await q.update(next, "2");
	assert.equal(q.calculations - before, 1);
	q.close();
	const fresh = new TimeQueue("one", opts);
	t.after(() => fresh.close());
	const work = fresh.update(next, "2");
	assert.equal(fresh.snapshot().value.total, 5465460);
	await work;
	assert.equal(calls, 1000);
	const other = new TimeQueue("two", { ...opts, storage: storage() });
	await other.update(empty(), "2");
	assert.equal(other.snapshot().value.total, 0);
	other.close();
});
test("offline, interrupted requests, 429 checkpoints, reconnect and safe retry", async (t) => {
	globalThis.window = new EventTarget();
	navigator.onLine = false;
	t.after(() => {
		delete globalThis.window;
		navigator.onLine = true;
	});
	const store = storage(),
		d = empty();
	d.items = [
		item("books", { edition: "OL7M" }),
		item("books", { edition: "OL7M" }),
	];
	let count = 0;
	const opts = {
		storage: store,
		spacing: 0,
		lookup: async () => {
			if (++count === 1) throw Object.assign(Error("429"), { delay: 60000 });
			return { pages: 90 };
		},
	};
	const q = new TimeQueue("guest", opts);
	await q.update(d, "1");
	assert.equal(count, 0);
	navigator.onLine = true;
	window.dispatchEvent(new Event("online"));
	await until(() => store.load()?.retry.OL7M);
	assert.ok(store.load().retry.OL7M.due > Date.now() + 55000);
	q.close();
	const fresh = new TimeQueue("guest", opts);
	await fresh.update(d, "1");
	assert.equal(count, 1);
	window.dispatchEvent(new Event("online"));
	await new Promise((r) => setTimeout(r, 20));
	assert.equal(count, 1);
	fresh.close();
	const now = Date.now();
	t.mock.method(Date, "now", () => now + 61000);
	const resumed = new TimeQueue("guest", opts);
	await resumed.update(d, "1");
	await until(() => resumed.snapshot().pending === 0);
	assert.equal(resumed.snapshot().value.total, 10800);
	assert.equal(count, 2);
	resumed.close();
});
test("TVmaze identity cross-check replaces broadcast slots only with aligned episodes", async (t) => {
	const token = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "test-token-fixture-12345";
	t.after(() => {
		if (token === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = token;
	});
	t.mock.method(globalThis, "fetch", async (url) => {
		const path = new URL(url).pathname;
		if (path.endsWith("episodes"))
			return Response.json(
				[1, 2].map((id) => ({
					id,
					name: "E" + id,
					season: 1,
					number: id,
					runtime: 60,
					type: "regular",
				})),
			);
		if (path.includes("/shows/"))
			return Response.json({ network: {}, externals: { imdb: "tt1234567" } });
		if (path.includes("/find/"))
			return Response.json({ tv_results: [{ id: 123 }] });
		return Response.json({
			"season/1": {
				episodes: [
					{ name: "E1", season_number: 1, episode_number: 1, runtime: 42 },
					{
						name: "Different",
						season_number: 1,
						episode_number: 2,
						runtime: 20,
					},
				],
			},
		});
	});
	const out = await seriesMetadata("3321");
	assert.equal(out.episodes[0].minutes, 42);
	assert.equal(out.episodes[1].slot, true);
});
test("completed count stays pinned after a provider adds undated episodes", async () => {
	const d = empty();
	const i = item("tv", { id: "tvmaze:100" });
	d.items = [i];
	const store = storage();
	await store.write(i.id, { at: 1, data: { episodes: eps([21, 30]) } });
	const q = new TimeQueue("archived", {
		storage: store,
		spacing: 0,
		lookup: async () => ({ episodes: eps([21, 30, 44]) }),
	});
	await q.update(d, "1");
	await until(() => !q.snapshot().pending);
	assert.equal(q.snapshot().value.total, 51 * 60);
	q.close();
	const other = new TimeQueue("archived", { storage: store, spacing: 0 });
	await other.update(d, "1");
	assert.equal(other.snapshot().value.total, 3060);
	i.status = "Active";
	i.progress = 3;
	await other.update(d, "2");
	assert.equal(other.snapshot().value.total, 5700);
	other.close();
});
test("new device restores account metadata and ignores a cancelled lookup after close", async () => {
	const d = empty();
	const i = item("movies", { id: "tmdb:movie:7" });
	d.items = [i];
	let resolve;
	const local = storage();
	const q = new TimeQueue("owner", {
		storage: local,
		lookup: async () =>
			new Promise((r) => {
				resolve = r;
			}),
	});
	await q.update(d, "1");
	assert.equal(q.snapshot().pending, 1);
	q.close();
	resolve({ runtime: 48 });
	await new Promise((r) => setTimeout(r, 1));
	assert.equal((await local.read([i.id])).size, 0);
	const fresh = storage();
	const other = new TimeQueue("owner", {
		storage: fresh,
		remote: {
			read: async () => ({
				...local.load(),
				metadata: { [i.id]: { at: Date.now(), data: { runtime: 70 } } },
			}),
			write: async () => {},
		},
		lookup: () => assert.fail(),
	});
	await other.update(d, "1");
	assert.equal(other.snapshot().value.total, 4200);
	assert.equal(other.snapshot().pending, 0);
	other.close();
	assert.equal((await fresh.read([i.id])).size, 0);
});
test("missing edition uses consistent work samples and rejects mixed length editions", async (t) => {
	const { historyMetadata } = await import("../providers.mjs");
	t.mock.method(globalThis, "fetch", async (url) =>
		Response.json({
			size: 3,
			entries: (url.includes("OL71W") ? [180, 185, 190] : [90, 900, 200]).map(
				(number_of_pages) => ({ number_of_pages }),
			),
		}),
	);
	const manga = item("manga", { id: "ol:OL71W" });
	assert.equal(keyFor(manga), "OL71W");
	const meta = await historyMetadata(keyFor(manga));
	assert.equal(meta.pages, 185);
	assert.equal(duration(manga, prefs, meta), 3700);
	assert.deepEqual(await historyMetadata("OL72W"), {});
});
test("MAL mapping requires a unique category and external ID and rejects suspicious slot and film durations", async () => {
	const { mappedMedia, malBatch } = await import("../providers.mjs");
	const link = { type: "anime", id: "9" };
	const row = {
		attributes: { externalSite: "myanimelist/anime", externalId: "72" },
		relationships: { item: { data: link } },
	};
	const a = {
		subtype: "TV",
		episodeLength: 24,
		episodeCount: 12,
		startDate: "2020-01-01",
		posterImage: {
			small: "https://media.kitsu.app/anime/9/poster_image/small-deadbeef.jpg",
		},
	};
	const check = (rows = [row]) =>
		mappedMedia("anime", ["72"], {
			data: rows,
			included: [{ ...link, attributes: a }],
		})["mal:anime:72"];
	assert.equal(check().runtime, 24);
	assert.equal(check().cover, a.posterImage.small);
	assert.equal(check([row, row]), undefined);
	a.episodeLength = 30;
	assert.equal(check().runtime, undefined);
	a.subtype = "movie";
	a.episodeLength = 2;
	assert.equal(check().runtime, undefined);
	a.episodeLength = 105;
	assert.equal(check().runtime, 105);
	link.type = "manga";
	assert.equal(check(), undefined);
	await assert.rejects(malBatch("art:anime:3,https://bad"), /Invalid/);
});
test("feature suffix and localized film aliases deduplicate across categories without merging remakes", () => {
	const film = item("movies", {
		title: "Example: The Movie",
		year: "2016",
		runtime: 129,
	});
	const anime = item("anime", {
		title: "Localized",
		year: "2016",
		runtime: 130,
		total: 1,
		history: { keys: [], format: "Movie", aliases: ["Example"] },
	});
	for (const a of [
		[film, anime],
		[anime, film],
	])
		assert.equal(aggregate(a, prefs, new Map()).total, 130 * 60);
	assert.equal(
		aggregate([film, { ...anime, year: "2017" }], prefs, new Map()).total,
		259 * 60,
	);
});
