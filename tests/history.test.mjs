import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "three/examples/jsm/libs/fflate.module.js";
import { parseExport, letter, malRecords, mal } from "../src/exports.ts";
import {
	indexLibrary,
	analyse,
	combine,
	exact,
	verdict,
} from "../src/history.ts";
import { duration, expanded, hours, aggregate } from "../src/lifetime.ts";
import { blank, empty } from "../src/domain.ts";
import { journal, item } from "../src/schema.ts";
globalThis.matchMedia = () => ({ matches: false });
const today = "2026-12-24",
	p = empty().prefs;
const header = "Date,Name,Year,Letterboxd URI";
const film = '2025-01-01,"A, B",1990,https://boxd.it/abc';
const row = film + ",3.5,,x,2024-12-31";
const diary = header + ",Rating,Rewatch,Tags,Watched Date";
const zipped = zipSync(
	Object.fromEntries(
		Object.entries({
			"watched.csv": header + "\n" + film,
			"ratings.csv": header + ",Rating\n" + film + ",4.5",
			"watchlist.csv": header + "\n2026-10-25,Other,2020,https://boxd.it/f",
			"likes/films.csv": header + "\n" + film,
			"reviews.csv": diary + ",Review\n" + row + ',"line 1\nline 2"',
			"diary.csv": [diary, row, row, film + ",4,Yes,,2025-01-01"].join("\n"),
			"lists/films.csv": "unrelated",
		}).map(([k, v]) => [k, strToU8(v)]),
	),
);
const parse = (b) =>
	parseExport(new File([b], "export.zip"), "Letterboxd", today);
test("ZIP joins ratings, watchlist, likes, dated diary and multiline review without counting mirrors", async () => {
	const list = await parse(zipped);
	assert.equal(list.length, 2);
	const i = list.find((x) => x.fav);
	assert.equal(i.rating, 9);
	assert.equal(i.review, "line 1\nline 2");
	assert.equal(i.events.length, 2);
	assert.equal(i.events[0].date, "2024-12-31");
	assert.equal(i.events[0].logged, "2025-01-01");
	assert.equal(i.events[1].kind, "Rewatch");
	assert.equal(duration(i, p, { runtime: 85 }), 10200);
	assert.equal(
		duration(
			list.find((x) => !x.fav),
			p,
			{ runtime: 90 },
		),
		0,
	);
	const saved = item.parse(combine(i, { ...i, id: "tmdb:movie:1" }));
	const index = indexLibrary([saved]);
	const r = await analyse(
		(await parse(zipped)).find((x) => x.fav),
		index,
		new AbortController().signal,
	);
	assert.equal(verdict(r, index.links), "Duplicate");
	saved.rating = 6;
	assert.equal(verdict(r, index.links), "Conflict");
	assert.equal(r.selected, false);
});
test("damage, invalid ratings, CSV quoting and DTDs are rejected", async () => {
	const bad = zipped.slice();
	bad[50] ^= 64;
	await assert.rejects(parse(bad));
	await assert.rejects(parse(bad.slice(0, 20)));
	for (const line of [film + ",6", '"oops'])
		await assert.rejects(
			letter(new Map([["ratings.csv", header + ",Rating\n" + line]]), today),
		);
	await assert.rejects(mal("<!DOCTYPE x><myanimelist/>", today));
});
test("matching respects remakes, aliases, cross-type ambiguity and sequel numbers", () => {
	const i = { title: "A", year: "2001" },
		movie = { title: "B", aliases: ["A"], year: "2001", category: "movies" };
	assert.equal(exact(i, [movie, { ...movie, year: "1999" }]), movie);
	assert.equal(exact(i, [movie, { ...movie, category: "tv" }]), undefined);
	assert.equal(exact(i, [{ ...movie, aliases: ["A 2"] }]), undefined);
});
const element = (localName, fields) => ({
	localName,
	children: Object.entries(fields).map(([localName, textContent]) => ({
		localName,
		textContent,
	})),
});
test("MAL maps statuses, distinct IDs, partial dates, volumes, repeats and finish history", async () => {
	const anime = element("anime", {
		series_animedb_id: "13",
		series_title: "Title",
		series_type: "OVA",
		series_episodes: "6",
		my_status: "Completed",
		my_watched_episodes: "6",
		my_times_watched: "1",
		my_score: "8",
		my_start_date: "2021-01-00",
		my_finish_date: "2021-02-03",
	});
	const manga = element("manga", {
		manga_mangadb_id: "13",
		manga_title: "Book",
		manga_chapters: "100",
		manga_volumes: "10",
		my_status: "On-Hold",
		my_read_chapters: "20",
		my_read_volumes: "2",
		my_times_read: "1",
	});
	const [a, b] = await malRecords([anime, anime, manga], today);
	assert.equal(a.history.started, "2021-01-00");
	assert.equal(a.events[0].date, "2021-02-03");
	assert.equal(a.rating, 8);
	assert.equal(duration(a, p, { runtime: 36 }), 12 * 36 * 60);
	assert.equal(b.history.volumes, 2);
	assert.equal(b.status, "Paused");
	assert.equal(duration(b, p), 120 * 19 * 20);
	const saved = journal.parse({
		...empty(),
		items: [a, b].map((i) => combine(i, i)),
	});
	const index = indexLibrary(saved.items);
	assert.equal(
		verdict(await analyse(a, index, new AbortController().signal), index.links),
		"Duplicate",
	);
});
test("series progress, explicit episodes, missing runtimes, rewatch and completion", () => {
	const i = { ...blank("tv", today), status: "Active", progress: 2 },
		m = {
			episodes: [40, 70, null].map((minutes, j) => ({
				id: j + 1,
				number: j + 1,
				minutes,
			})),
		};
	assert.equal(duration(i, p, m), 6600);
	assert.equal(duration(i, p), null);
	i.events = [{ episode: 2, kind: "Rewatch", quantity: 1 }];
	assert.equal(duration(i, p, m), 10800);
	i.status = "Completed";
	assert.equal(duration(i, p, m), 235 * 60);
	i.events = [{ episode: 2, kind: "Session", quantity: 1 }];
	i.progress = 1;
	i.status = "Active";
	assert.equal(duration(i, p, m), 4200);
});
test("speed, format, partial book, reread and deduplicated anime film", () => {
	const i = {
		...blank("books", today),
		status: "Active",
		progress: 50,
		total: 200,
		history: { keys: [], wordCount: 40000 },
	};
	assert.equal(duration(i, p), 2400);
	assert.equal(duration(i, { ...p, bookSpeed: 500 }), 1200);
	i.history.repeats = 1;
	assert.equal(duration(i, p), 12000);
	i.category = "manga";
	i.history = { keys: [], format: "web" };
	assert.equal(duration(i, { ...p, mangaSpeed: 5 }), 6000);
	const film = {
		...blank("movies", today),
		title: "Test",
		year: "2000",
		runtime: 90,
		status: "Completed",
	};
	const a = {
		...film,
		category: "anime",
		history: { keys: [], format: "Movie" },
	};
	const t = aggregate([a, film, { ...film, category: "games" }], p, new Map());
	assert.equal(t.total, 5400);
	assert.equal(t.sums.anime, 5400);
});
test("durations preserve unrounded seconds and use fixed month/year units", () => {
	assert.equal(hours(187503), "52.08");
	assert.equal(expanded(187503), "2 days, 4 hours, 5 minutes and 3 seconds");
	assert.equal(
		expanded(31536000 + 2592000 + 1),
		"1 year, 1 month and 1 second",
	);
	assert.equal(expanded(0), "0 seconds");
});
test("5,000 CSV records yield to the event loop and validate as a single journal", async () => {
	const input = [
		header,
		...Array.from(
			{ length: 5000 },
			(_, j) => "2025-10-10,Title " + j + ",2000,https://boxd.it/" + j,
		),
	].join("\n");
	let yielded = false;
	setTimeout(() => (yielded = true), 0);
	const rows = await letter(new Map([["watched.csv", input]]), today);
	assert.ok(yielded);
	assert.equal(journal.parse({ ...empty(), items: rows }).items.length, 5000);
});
test("a Letterboxd series uses confirmed progress and respects diary rewatches only for full views", async () => {
	const source = (await parse(zipped)).find((x) => x.fav);
	const target = {
		category: "tv",
		id: "tvmaze:9",
		title: source.title,
		year: "1990",
	};
	const meta = {
		episodes: [25, 45, 65].map((minutes, id) => ({
			minutes,
			number: id + 1,
			id,
		})),
	};
	assert.equal(duration(combine(source, target, undefined, 2), p, meta), 4200);
	assert.equal(
		duration(combine(source, target, undefined, "all"), p, meta),
		16200,
	);
});
test("gateway routes use verified providers and never include request credentials in responses", async (t) => {
	const { default: handler } = await import("../scripts/preview-api.mjs");
	const old = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "test-token-fixture-12345";
	t.after(() => {
		if (old === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = old;
	});
	const urls = [];
	t.mock.method(globalThis, "fetch", async (url, o) => {
		const u = new URL(url);
		urls.push(u);
		if (u.hostname === "api.themoviedb.org") {
			assert.equal(o.headers.Authorization, "Bearer test-token-fixture-12345");
			return Response.json(
				u.pathname.includes("search")
					? {
							results: [
								{
									id: 11,
									title: "Film",
									original_title: "Alternative",
									release_date: "2018-04-10",
								},
							],
						}
					: { runtime: 119 },
			);
		}
		assert.equal(o.headers.Authorization, undefined);
		if (u.hostname === "openlibrary.org")
			return Response.json({ number_of_pages: 349 });
		assert.equal(u.hostname, "api.tvmaze.com");
		return Response.json([
			{
				show: {
					id: 2,
					name: "Film",
					premiered: "2017-01-01",
					url: "https://www.tvmaze.com/shows/2",
				},
			},
		]);
	});
	const call = (args) =>
		handler(
			{ method: "GET", query: { route: "history", ...args } },
			{
				setHeader() {},
				status(code) {
					assert.equal(code, 200);
					return this;
				},
				json(x) {
					return x;
				},
			},
		);
	const rows = await call({ q: "Film" });
	assert.equal(rows.length, 2);
	assert.equal(
		exact({ title: "Alternative", year: "2018" }, rows).id,
		"tmdb:movie:11",
	);
	assert.equal(exact({ title: "Film", year: "2017" }, rows).category, "tv");
	assert.deepEqual(await call({ id: "tmdb:movie:11" }), { runtime: 119 });
	assert.deepEqual(await call({ id: "OL321M" }), { pages: 349 });
	assert.deepEqual(await call({ id: "https://example.invalid/" }), {});
	assert.equal(urls.length, 4);
});
test("activity dates stay distinct from consumption, publication and later imports", async () => {
	const input = new Map([["watched.csv", header + "\n" + film]]);
	const [a] = await letter(input, today);
	assert.equal(a.events[0].kind, "Marked watched");
	assert.equal(a.events[0].date, "2025-01-01");
	const old = item.parse(combine(a, a));
	input.set("diary.csv", diary + "\n" + row);
	input.set(
		"reviews.csv",
		diary +
			",Review,Spoiler\n" +
			row.replace("2025-01-01", "2025-07-01") +
			',"long, full text",Yes',
	);
	const [b] = await letter(input, "2026-12-25");
	const saved = item.parse(combine(b, old, old));
	assert.equal(saved.events.length, 1);
	assert.equal(saved.events[0].published, "2025-07-01");
	assert.equal(saved.events[0].logged, "2025-01-01");
	assert.equal(saved.events[0].date, "2024-12-31");
	assert.equal(saved.history.imported, today);
	assert.equal(saved.spoiler, true);
	assert.equal(saved.review, "long, full text");
	assert.equal(duration(saved, p, { runtime: 100 }), 6000);
});
test("profile ranks use only film references and deleted records stay excluded", async () => {
	const { scan } = await import("../src/exports.ts");
	const { detected, highlights } = await import("../src/historyPackage.ts");
	const files = {
		"profile.csv": "Username,Favorite Films\nPRIVATE,https://boxd.it/abc",
		"watched.csv": header + "\n" + film,
		"likes/films.csv": header + "\n" + film,
		"deleted/diary.csv": diary + "\n" + row,
	};
	const p = await scan(
		Object.entries(files).map(([path, text]) => ({
			path,
			file: new File([text], path),
		})),
		today,
	);
	assert.equal(p.files, 3);
	assert.equal(p.rows.length, 1);
	assert.equal(JSON.stringify(p).includes("PRIVATE"), false);
	assert.equal(p.rows[0].history.profileRank, 1);
	assert.match(highlights(p.rows[0]), /Liked/);
	const counts = detected([{ source: p.rows[0] }], []);
	assert.equal(counts["Diary events"], 0);
	assert.equal(counts["Marked watched only"], 1);
});
test("title/year search disambiguates remakes, not distinct same-year IDs", async (t) => {
	const { query } = await import("../src/history.ts");
	const title = { title: "Example", year: "2016", source: "Letterboxd" };
	t.mock.method(globalThis, "fetch", async (url) => {
		assert.ok(url.endsWith("&year=2016"));
		return Response.json([
			{ ...title, id: "a" },
			{ ...title, id: "a" },
		]);
	});
	const hits = await query(title, title.title);
	assert.equal(exact(title, hits).id, "a");
	assert.equal(exact(title, [...hits, { ...title, id: "b" }]), undefined);
});

test("only explicit plans enter Watch Later and watched evidence wins", async () => {
	const csv = (row) => header + "\n" + row;
	const [saved] = await letter(
		new Map([
			["films.csv", csv(film)],
			["ratings.csv", header + ",Rating\n" + film + ",5"],
			["watchlist.csv", header + "\n"],
		]),
		today,
	);
	assert.equal(saved.status, "Saved");
	assert.equal(saved.progress, 0);
	const [later] = await letter(
		new Map([
			["watchlist.csv", csv(film)],
			["films.csv", csv(film)],
		]),
		today,
	);
	assert.equal(later.status, "Planned");
	assert.equal(duration(later, p), 0);
	const [watched] = await letter(
		new Map([
			["watchlist.csv", csv(film)],
			["watched.csv", csv(film)],
		]),
		today,
	);
	assert.equal(watched.status, "Completed");
});
test("verified legacy film links are rematched once with lists, notes and edits preserved", async () => {
	const { mergeBatch } = await import("../src/historyPackage.ts");
	const [source] = await letter(
		new Map([["watched.csv", header + "\n" + film]]),
		today,
	);
	const legacy = {
		...source,
		source: "Manual",
		id: "letterboxd:https://boxd.it/abc",
		status: "Planned",
		notes: "private",
		rating: 7,
	};
	const target = {
		id: "tmdb:movie:99",
		title: source.title,
		year: source.year,
		source: "TMDB",
		category: "movies",
		cover: "https://example.org/image",
		runtime: 93,
	};
	const d = empty();
	d.items = [legacy];
	d.lists = [
		{
			id: "l",
			title: "L",
			description: "",
			public: false,
			tiers: [],
			cover: "",
			items: [{ id: legacy.id, tier: "" }],
		},
	];
	const row = await analyse(
		source,
		indexLibrary(d.items),
		new AbortController().signal,
		async () => [target],
	);
	assert.equal(row.target.id, target.id);
	const result = mergeBatch(d, [row], []);
	const a = result.data.items[0];
	assert.equal(row.outcome, "repaired");
	assert.equal(a.id, target.id);
	assert.equal(a.cover, target.cover);
	assert.equal(a.notes, legacy.notes);
	assert.equal(a.status, "Completed");
	assert.equal(a.rating, 7);
	assert.equal(duration(a, p), 5580);
	assert.equal(result.data.lists[0].items[0].id, target.id);
	assert.equal(
		mergeBatch(result.data, [{ source, target }], []).changed,
		false,
	);
	legacy.history.statusEdited = true;
	assert.equal(
		mergeBatch(d, [{ source, target }], []).data.items[0].status,
		"Planned",
	);
	assert.deepEqual(mergeBatch(d, [{ source }], []).data, d);
});
