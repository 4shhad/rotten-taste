import test from "node:test";
import assert from "node:assert/strict";
import { reconcileGuide } from "../providers.mjs";
import { duration } from "../src/lifetime.ts";
import { tvGuide, freshGuide } from "../src/tvGuide.ts";
import { blank, empty } from "../src/domain.ts";
globalThis.matchMedia = () => ({ matches: false });
const today = "2026-12-26",
	date = "2024-08-21";
const tv = {
	...blank("tv", today),
	id: "tvmaze:42",
	status: "Completed",
	progress: 0,
};
const prefs = empty().prefs;
const row = (season, number, id, minutes) => ({
	season,
	number,
	id,
	minutes,
	date,
	title: "E" + id,
});
const guide = (rows, groups, options = {}) => {
	const parts = new Map(
		groups.map((group, j) => [
			j + 1,
			group.map((runtime, k) => ({
				episode_number: k + 1,
				season_number: j + 1,
				name: "E" + (10 * j + k + 1),
				id: 10 * j + k + 1,
				runtime,
				air_date: date,
			})),
		]),
	);
	const index = {
		seasons: groups.map((group, j) => ({
			season_number: j + 1,
			episode_count: group.length,
			air_date: date,
		})),
	};
	options.edit?.(index, parts);
	return reconcileGuide(rows, index, parts, today, options.broadcast);
};
test("repair missing season, retain event IDs and exclude future releases and specials", () => {
	const rows = [row(1, 1, 1, 60), { ...row(0, 1, 2, 50), special: true }];
	const g = guide(rows, [[42], [80, 44]], {
		edit: (_, p) => {
			p.get(2)[1].air_date = "2027-01-01";
		},
	});
	assert.deepEqual(
		g.seasons.map((s) => s.count),
		[1, 1],
	);
	assert.equal(g.episodes[0].id, 1);
	assert.deepEqual(
		g,
		guide(rows, [[42], [80, 44]], {
			edit: (_, p) => {
				p.get(2)[1].air_date = "2027-01-01";
			},
		}),
	);
	assert.equal(duration(tv, prefs, g), 122 * 60);
	assert.equal(
		duration({ ...tv, status: "Active", progress: 1 }, prefs, g),
		42 * 60,
	);
	assert.equal(duration({ ...tv, status: "Planned" }, prefs, g), 0);
	assert.equal(
		duration({ ...tv, history: { repeats: 1 } }, prefs, g),
		244 * 60,
	);
	assert.equal(duration(tv, prefs, { ...g, cutoff: "2023-01-01" }), null);
});
test("repartitioning never appends duplicated episodes and keeps old IDs", () => {
	const a = row(1, 1, 1, 41),
		b = row(1, 2, 2, 40);
	const g = guide([a, a, b], [[41], [40]]);
	assert.deepEqual(
		g.episodes.map((e) => [e.id, e.season]),
		[
			[1, 1],
			[2, 2],
		],
	);
	assert.equal(guide([a, b], [[81]]).layout, "original");
});
test("missing seasons, duplicate identifiers and malformed episode indexes fail closed", () => {
	for (const edit of [
		(i) => (i.number_of_seasons = 3),
		(_, p) => p.delete(2),
		(_, p) => (p.get(2)[0].id = 1),
		(_, p) => (p.get(1)[0].episode_number = 5),
	])
		assert.throws(() => guide([], [[31], [41]], { edit }));
});
test("slot conflict, verified extended episode and missing runtime fallback", () => {
	const g = guide(
		[row(1, 1, 1, 60), row(1, 2, 2, 60), row(1, 3, 3, 49)],
		[[43, 91, null]],
		{ broadcast: true },
	);
	assert.deepEqual(
		g.episodes.map((e) => e.minutes),
		[43, 91, 49],
	);
	assert.equal(g.episodes[2].source, "TVmaze");
	assert.equal(duration(tv, prefs, g), 183 * 60);
});
test("shared request, interrupted guide, rate limit and cache version", async (t) => {
	let calls = 0;
	t.mock.method(globalThis, "fetch", async () =>
		++calls === 1
			? new Response("", { status: 429 })
			: Response.json(guide([], [[42]])),
	);
	const first = tvGuide(tv.id);
	assert.equal(first, tvGuide(tv.id));
	await assert.rejects(first, (e) => e.delay === 60000);
	assert.equal(freshGuide({ data: {}, at: Date.now() }), false);
	assert.equal(
		freshGuide({ data: await tvGuide(tv.id), at: Date.now() }),
		true,
	);
	assert.equal(calls, 2);
});
test("a linked TMDB-only episode remains one session after TVmaze catches up", () => {
	const g = guide([row(1, 1, 11, 30), row(1, 2, 12, 70)], [[30, 70]]);
	const events = [10000000002, 12].map((episode) => ({
		episode,
		kind: "Session",
		quantity: 1,
		id: String(episode),
	}));
	assert.equal(
		duration({ ...tv, status: "Active", events }, prefs, g),
		70 * 60,
	);
	assert.equal(
		duration(
			{
				...tv,
				status: "Active",
				events: [...events, { episode: 12, kind: "Rewatch", quantity: 1 }],
			},
			prefs,
			g,
		),
		140 * 60,
	);
	assert.equal(duration({ ...tv, total: 40 }, prefs, g), 100 * 60);
});
test("reject mismatched external IDs and retain a provisional TVmaze guide", async (t) => {
	const old = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "example-fixture-token";
	t.after(() => {
		if (old === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = old;
	});
	const { seriesMetadata } = await import("../providers.mjs?untrusted-match");
	t.mock.method(globalThis, "fetch", async (url) => {
		const path = new URL(url).pathname;
		if (path.endsWith("/episodes"))
			return Response.json([
				{ id: 3, name: "A", season: 1, number: 1, runtime: 41, airdate: date },
			]);
		if (path.includes("/shows/"))
			return Response.json({ externals: { imdb: "tt1234567" } });
		if (path.includes("/find/"))
			return Response.json({ tv_results: [{ id: 99 }] });
		return Response.json({
			id: 99,
			seasons: [],
			external_ids: { imdb: "tt3333333" },
		});
	});
	const data = await seriesMetadata("345");
	assert.equal(data.partial, true);
	assert.equal(data.episodes[0].minutes, 41);
});
test("translated title and premiere date outrank a similarly titled remake without changing the stored ID", async (t) => {
	const old = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "example-fixture-token";
	t.after(() => {
		if (old === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = old;
	});
	const { search } = await import("../providers.mjs?translation");
	t.mock.method(globalThis, "fetch", async (url) =>
		url.includes("tvmaze.com")
			? Response.json([
					{ show: { name: "Example: Korea", id: 99 } },
					{ show: { name: "Ejemplo", id: 444, premiered: date } },
				])
			: Response.json({
					results: [
						{
							id: 88,
							name: "Example",
							original_name: "Ejemplo",
							first_air_date: date,
						},
					],
				}),
	);
	const [first] = await search("tv", "Example", 1);
	assert.equal(first.title, "Example");
	assert.equal(first.id, "tvmaze:444");
	assert.deepEqual(first.aliases, ["Ejemplo"]);
});
test("split episode preserves both diary IDs while counting a single combined runtime", () => {
	const g = guide(
		[
			{ ...row(1, 1, 11, 30), title: "Visit (1)" },
			{ ...row(1, 2, 12, 30), title: "Visit (2)" },
		],
		[[43]],
		{ broadcast: true, edit: (_, p) => (p.get(1)[0].name = "Visit") },
	);
	assert.equal(duration(tv, prefs, g), 43 * 60);
	assert.equal(
		duration({ ...tv, status: "Paused", progress: 1 }, prefs, g),
		43 * 30,
	);
	assert.deepEqual(
		g.episodes.map((e) => e.id),
		[11, 12],
	);
	assert.ok(g.episodes.every((e) => e.allocated));
});
