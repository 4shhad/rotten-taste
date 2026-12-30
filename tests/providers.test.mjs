import { test } from "node:test";
import assert from "node:assert/strict";
import { search } from "../providers.mjs";

test("custom categories stay local, invalid pages and short input never issue requests", async (t) => {
	const fetch = t.mock.method(globalThis, "fetch", () => {
		throw Error("Unexpected network request");
	});
	assert.deepEqual(await search("tv", "x"), []);
	assert.deepEqual(await search("__proto__", "anything"), []);
	assert.deepEqual(await search("custom", "anything"), []);
	await assert.rejects(search("movies", "Dune", -1), /page/);
	assert.equal(fetch.mock.callCount(), 0);
});

test("TVmaze fixture separates anime, deduplicates concurrent queries and never invents session length", async (t) => {
	const episode = {
		id: 1,
		name: "Example",
		averageRuntime: 45,
		url: "https://www.tvmaze.com/shows/1",
		genres: [],
	};
	const fetch = t.mock.method(globalThis, "fetch", async () =>
		Response.json([
			{ show: episode },
			{ show: episode },
			{ show: { ...episode, id: 2, genres: ["Anime"] } },
		]),
	);
	const [tv, anime] = await Promise.all([
		search("tv", "program"),
		search("anime", "program"),
	]);
	assert.deepEqual(
		tv.map((x) => x.id),
		["tvmaze:1"],
	);
	assert.deepEqual(
		anime.map((x) => x.id),
		["tvmaze:2"],
	);
	assert.equal(tv[0].runtime, undefined);
	assert.equal(tv[0].cover, "");
	assert.deepEqual(await search("tv", "program"), tv);
	assert.equal(fetch.mock.callCount(), 1);
});

test("Open Library fixture preserves work identity and leading zero ISBN", async (t) => {
	const fetch = t.mock.method(globalThis, "fetch", async () =>
		Response.json({
			docs: [
				{
					title: "Example",
					key: "/works/OL1W",
					first_publish_year: 1955,
					cover_i: 1,
				},
				{ title: "Example", key: "/works/OL2W", subject: ["form:manga"] },
				{ title: "Example", key: "/works/OL3W" },
			],
		}),
	);
	const rows = await search("books", "0-441-17271-7");
	assert.equal(
		new URL(fetch.mock.calls[0].arguments[0]).searchParams.get("q"),
		"isbn:0441172717",
	);
	assert.deepEqual(
		rows.map((x) => x.id),
		["ol:OL1W", "ol:OL3W"],
	);
	assert.equal(rows[0].year, "1955");
	assert.match(rows[0].cover, /\/id\/1-M/);
});

test("provider failures do not expose transport details or masquerade as no matches", async (t) => {
	t.mock.method(globalThis, "fetch", async () => {
		throw Error("sensitive upstream details");
	});
	await assert.rejects(
		search("movies", "missing"),
		/^Error: Wikidata did not respond\. Try again or add manually\.$/,
	);
});

test("busy source honours long Retry-After without immediately retrying", async (t) => {
	// The simulated two-minute cooldown must not leak into other provider tests.
 const {search}=await import("../providers.mjs?throttle-test");
 const fetch = t.mock.method(
		globalThis,
		"fetch",
		async () =>
			new Response("", { status: 429, headers: { "Retry-After": "120" } }),
	);
	await assert.rejects(search("tv", "throttle"), /busy/);
	await assert.rejects(search("tv", "later"), /busy/);
	assert.equal(fetch.mock.callCount(), 1);
});

test("Wikidata album fixture joins tracks by ordinal and keeps cover IDs scoped to releases", async (t) => {
	const old = process.env.MUSICBRAINZ_USER_AGENT;
	delete process.env.MUSICBRAINZ_USER_AGENT;
	const { search: lookup } = await import("../providers.mjs?fixture=album");
	if (old !== undefined) process.env.MUSICBRAINZ_USER_AGENT = old;
	const entry = (id, n) => ({
		mainsnak: { datavalue: { value: { id } } },
		qualifiers: { P1545: [{ datavalue: { value: n } }] },
	});
	t.mock.method(globalThis, "fetch", async (url) => {
		const params = new URL(url).searchParams;
		if (params.get("action") === "query")
			return Response.json({
				query: {
					pages: [
						{
							title: "Q1",
							entityterms: {
								label: ["Sample"],
								description: ["1994 album by Example"],
							},
						},
					],
				},
			});
		if (params.get("props") === "claims")
			return Response.json({
				entities: {
					Q1: {
						claims: {
							P436: [
								{
									mainsnak: {
										datavalue: {
											value: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
										},
									},
								},
							],
							P658: [entry("Q2", "2"), entry("Q3", "1")],
						},
					},
				},
			});
		return Response.json({
			entities: {
				Q3: { labels: { en: { value: "Opener" } } },
				Q2: { labels: { en: { value: "Finale" } } },
			},
		});
	});
	const [album] = await lookup("albums", "Sample");
	assert.equal(album.tracks, "Opener\nFinale");
	assert.equal(album.creator, "Example");
	assert.match(
		album.cover,
		/release-group\/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa\/front-250$/,
	);
});

test("MusicBrainz fixture with contact selects recording IDs and converts milliseconds", async (t) => {
	const old = process.env.MUSICBRAINZ_USER_AGENT;
	process.env.MUSICBRAINZ_USER_AGENT = "TrashTaste/1.0 (https://example.org)";
	const { search: lookup } = await import("../providers.mjs?fixture=recording");
	if (old === undefined) delete process.env.MUSICBRAINZ_USER_AGENT;
	else process.env.MUSICBRAINZ_USER_AGENT = old;
	t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.equal(new URL(url).pathname, "/ws/2/recording");
		assert.equal(
			options.headers["User-Agent"],
			"TrashTaste/1.0 (https://example.org)",
		);
		return Response.json({
			recordings: [
				{
					title: "Sample",
					id: "one",
					length: 145500,
					"artist-credit": [{ name: "Example" }],
				},
			],
		});
	});
	const [song] = await lookup("songs", "Sample");
	assert.equal(song.runtime, 2.425);
	assert.equal(song.id, "mb:recording:one");
});

test("Illustrated starter shelves separate manga subdivisions from comics", async (t) => {
	const fetch = t.mock.method(globalThis, "fetch", async () =>
		Response.json({
			docs: [
				{
					key: "/works/OL101W",
					title: "Ink",
					subject: ["Comics", "Comics & graphic novels, manga, fantasy"],
				},
				{
					key: "/works/OL102W",
					title: "Panels",
					subject: ["Graphic novels", "nyt:graphic-books-and-manga=2022-01-01"],
				},
			],
		}),
	);
	assert.deepEqual(
		(await search("manga", "")).map((i) => i.title),
		["Ink"],
	);
	assert.deepEqual(
		(await search("comics", "")).map((i) => i.title),
		["Panels"],
	);
	assert.equal(
		new URL(fetch.mock.calls[0].arguments[0]).searchParams.get("limit"),
		"60",
	);
});
test("Descriptions only resolve Open Library works and remain plain bounded text", async (t) => {
	const { bookDescription } = await import("../providers.mjs");
	const mock = t.mock.method(globalThis, "fetch", async () =>
		Response.json({ description: { value: "a".repeat(890) } }),
	);
	await assert.rejects(bookDescription("../not-a-work"));
	assert.equal(mock.mock.callCount(), 0);
	assert.equal((await bookDescription("OL415W")).description.length, 600);
});
test("The artwork cache rejects traversal, redirects as input and non-JPEG paths", async (t) => {
	const { poster } = await import("../poster-cache.mjs");
	const mock = t.mock.method(globalThis, "fetch", () => {
		throw Error("unexpected");
	});
	for (const path of [
		"../1.jpg",
		"2/3.jpg?foo",
		"https://localhost/",
		"1/2.svg",
		"1/2.jpg/..",
	])
		await assert.rejects(poster(path), /Unknown artwork/);
	assert.equal(mock.mock.callCount(), 0);
});

test("Episode guide is scoped to one show and never guesses unknown durations", async (t) => {
	const { episodes } = await import("../providers.mjs");
	const mock = t.mock.method(globalThis, "fetch", async () =>
		Response.json([
			{ id: 4, name: "Episode", season: 1, number: 2, runtime: 43 },
			{ id: 5, name: "Extra", season: 1, number: null, runtime: null },
			{ name: "Invalid" },
		]),
	);
	await assert.rejects(episodes("2/../3"));
	const rows = await episodes("17");
	assert.equal(
		mock.mock.calls[0].arguments[0],
		"https://api.tvmaze.com/shows/17/episodes?specials=1",
	);
	assert.deepEqual(
		rows.map((x) => x.minutes),
		[43, null],
	);
	assert.equal(rows[1].number, null);
});
