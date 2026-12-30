import assert from "node:assert/strict";
import test from "node:test";
test("TV index keeps late entries, deduplicates, skips sparse anime and terminates", async (t) => {
	const { search } = await import("../providers.mjs?tv-index");
	t.mock.method(globalThis, "fetch", async (url) => {
		const n = Number(new URL(url).searchParams.get("page"));
		return n > 1
			? new Response(null, { status: 404 })
			: Response.json([
					...Array.from({ length: 210 }, (_, i) => ({
						id: 250 * n + i + 1,
						name: "Title " + i,
					})),
					{ id: 250 * n + 1, name: "Title 0" },
				]);
	});
	const a = await search("tv", "", 1),
		b = await search("tv", "", 2);
	assert.equal(a.length, 210);
	assert.equal(new Set([...a, ...b].map((i) => i.id)).size, 420);
	assert.equal((await search("anime", "", 1)).skip, true);
	assert.deepEqual(await search("tv", "", 3), []);
});
test("RAWG discovery restricts images to provider and returns no key", async (t) => {
	const { search } = await import("../providers.mjs?game-index");
	const old = process.env.RAWG_API_KEY;
	process.env.RAWG_API_KEY = "a".repeat(32);
	t.after(() => {
		if (old === undefined) delete process.env.RAWG_API_KEY;
		else process.env.RAWG_API_KEY = old;
	});
	t.mock.method(globalThis, "fetch", async (url) => {
		assert.equal(new URL(url).hostname, "api.rawg.io");
		return Response.json({
			results: [
				{
					id: 1,
					name: "Test",
					slug: "test",
					background_image: "https://invalid.example/x",
				},
			],
		});
	});
	const rows = await search("games", "", 25);
	assert.equal(rows[0].cover, "");
	assert.ok(!JSON.stringify(rows).includes(process.env.RAWG_API_KEY));
});

test("Song discovery preserves release precision even if linked artwork is unavailable", async (t) => {
	const old = process.env.MUSICBRAINZ_USER_AGENT;
	delete process.env.MUSICBRAINZ_USER_AGENT;
	const { search } = await import("../providers.mjs?song-dates");
	if (old !== undefined) process.env.MUSICBRAINZ_USER_AGENT = old;
	const date = (time, precision, rank = "normal") => ({
		rank,
		mainsnak: {
			datavalue: { value: { time: "+" + time + "T00:00:00Z", precision } },
		},
	});
	t.mock.method(globalThis, "fetch", async (url) => {
		const params = new URL(url).searchParams;
		if (params.get("action") === "query")
			return Response.json({
				query: {
					pages: ["Q1", "Q2", "Q3"].map((title, index) => ({
						title,
						index,
						entityterms: { label: [title] },
					})),
				},
			});
		return Response.json({
			entities: {
				Q1: {
					claims: {
						P577: [date("1994-02-06", 11), date("1993-05-19", 11, "preferred")],
					},
				},
				Q2: {
					claims: {
						P577: [date("2004-00-00", 9), date("1984-01-01", 11, "deprecated")],
					},
				},
				Q3: { claims: { P577: [date("2011-02-30", 11)] } },
			},
		});
	});
	const rows = await search("songs", "", 1);
	assert.deepEqual(
		rows.map((x) => [x.year, x.release]),
		[
			["1993", "1993-05-19"],
			["2004", undefined],
			["2011", undefined],
		],
	);
});
