import test from "node:test";
import assert from "node:assert/strict";
import { search } from "../providers.mjs";
test("Movie lookup sends its fixture credential only to TMDB and normalises authorised thumbnail paths", async (t) => {
	const previous = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "fixture-only-not-a-credential";
	t.after(() => {
		if (previous === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = previous;
	});
	const f = t.mock.method(globalThis, "fetch", async (url, options) => {
		if (new URL(url).hostname === "api.themoviedb.org") {
			assert.equal(
				options.headers.Authorization,
				"Bearer fixture-only-not-a-credential",
			);
			return Response.json({
				results: [
					{
						id: 14,
						title: "Film",
						genre_ids: [18, 878, 999999],
						poster_path: "/ABC123.jpg",
						release_date: "1984-12-10",
					},
					{
						id: 15,
						title: "Untitled",
						poster_path: "https://elsewhere.invalid/pic.jpg",
					},
					{ id: 16, title: "Excluded", adult: true },
				],
			});
		}
		assert.ok(!options.headers.Authorization);
		return Response.json({ query: { pages: [] } });
	});
	const rows = await search("movies", "Fixture film");
	assert.deepEqual(
		rows.map((r) => r.id),
		["tmdb:movie:14", "tmdb:movie:15"],
	);
	assert.equal(rows[0].cover, "https://image.tmdb.org/t/p/w342/ABC123.jpg");
	assert.equal(rows[1].cover, "");
	assert.equal(rows[0].year, "1984");
	assert.equal(rows[0].genres, "Drama, Science Fiction");
	await search("games", "Fixture game");
	assert.equal(f.mock.callCount(), 2);
});
test("Unavailable movie credentials retain the key-free Wikidata search", async (t) => {
	const prev = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "mock-rejected-token-only";
	t.after(() => {
		if (prev === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = prev;
	});
	t.mock.method(globalThis, "fetch", async (url, opts) => {
		if (new URL(url).hostname === "api.themoviedb.org")
			return new Response(null, { status: 401 });
		assert.ok(!opts.headers.Authorization);
		return Response.json({
			query: {
				pages: [
					{
						title: "Q4823",
						entityterms: {
							label: ["Fixture historical film"],
							description: ["1918 film by Test director"],
						},
					},
				],
			},
		});
	});
	assert.equal(
		(await search("movies", "Fixture no permission"))[0].source,
		"Wikidata",
	);
});
test("TV editor resolves one IMDb match without disclosing the token to TVmaze", async (t) => {
	const { televisionDetails } = await import("../providers.mjs?tv-info");
	const old = process.env.TMDB_READ_ACCESS_TOKEN;
	t.after(() => {
		if (old === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = old;
	});
	process.env.TMDB_READ_ACCESS_TOKEN = "fixture-only-not-a-credential";
	const calls = t.mock.method(globalThis, "fetch", async (url, opts) => {
		const target = new URL(url);
		if (target.hostname === "api.tvmaze.com") {
			assert.equal(opts.headers.Authorization, undefined);
			return Response.json({ externals: { imdb: "tt1234567" } });
		}
		assert.equal(target.pathname, "/3/find/tt1234567");
		assert.equal(target.searchParams.get("external_source"), "imdb_id");
		assert.equal(
			opts.headers.Authorization,
			"Bearer fixture-only-not-a-credential",
		);
		return Response.json({
			tv_results: [{ id: 24, poster_path: "/xyz.jpg", overview: "Series" }],
		});
	});
	assert.equal(await televisionDetails("../bad"), null);
	const info = await televisionDetails("42");
	assert.equal(info.cover, "https://image.tmdb.org/t/p/w500/xyz.jpg");
	assert.equal(info.overview, "Series");
	assert.deepEqual(await televisionDetails("42"), info);
	assert.equal(calls.mock.callCount(), 2);
});

test("movie discovery asks for popularity order and preserves the provider ranking", async () => {
	const { movieSearch } = await import("../tmdb.mjs");
	const rows = await movieSearch(
		async (source, url, params) => {
			assert.equal(source, "TMDB");
			assert.ok(url.endsWith("/discover/movie"));
			assert.equal(params.sort_by, "popularity.desc");
			assert.equal(params.page, "2");
			assert.equal(params.query, undefined);
			return {
				results: [
					{ id: 91, title: "Z" },
					{ id: 16, title: "A" },
				],
			};
		},
		"",
		2,
	);
	assert.deepEqual(
		rows.map((r) => r.title),
		["Z", "A"],
	);
});
