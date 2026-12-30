import test from "node:test";
import assert from "node:assert/strict";
import { seriesPoster, televisionArt } from "../providers.mjs";
const season = (season_number, poster_path) => ({ season_number, poster_path });
const base = "https://image.tmdb.org/t/p/w500";
test("Launch poster beats later campaigns, ignoring specials and season order", () => {
	const seasons = [
		season(4, "/new.jpg"),
		season(0, "/special.jpg"),
		season(1, "/launch.jpg"),
	];
	assert.equal(
		seriesPoster({ seasons, poster_path: "/campaign.jpg" }),
		base + "/launch.jpg",
	);
	assert.equal(
		seriesPoster({ seasons: seasons.slice(1), poster_path: "/series.jpg" }),
		base + "/series.jpg",
	);
});
test("Avoid later-season duplicates, missing images and arbitrary URLs", () => {
	const seasons = [season(2, "/same.jpg"), season(1, "/same.jpg")];
	assert.equal(
		seriesPoster({ seasons, poster_path: "/series.jpg" }),
		base + "/series.jpg",
	);
	assert.equal(seriesPoster({ seasons, poster_path: "/same.jpg" }), "");
	assert.equal(seriesPoster({ poster_path: "https://example.org/p.jpg" }), "");
	assert.equal(seriesPoster({}), "");
});
test("Artwork deduplicates lookups, checks both IDs and requests no episodes or image galleries", async (t) => {
	const old = process.env.TMDB_READ_ACCESS_TOKEN;
	process.env.TMDB_READ_ACCESS_TOKEN = "fixture-only-not-a-credential";
	t.after(() => {
		if (old === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = old;
	});
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url) => {
		const u = new URL(url);
		calls.push(u.pathname);
		if (u.hostname === "api.tvmaze.com")
			return Response.json({ externals: { imdb: "tt1234567" } });
		if (u.pathname.includes("/find/"))
			return Response.json({ tv_results: [{ id: 12 }] });
		assert.equal(u.searchParams.get("append_to_response"), "external_ids");
		return Response.json({
			id: 12,
			external_ids: { imdb_id: "tt7654321" },
			poster_path: "/wrong.jpg",
		});
	});
	assert.deepEqual(
		await Promise.all([televisionArt("42"), televisionArt("42")]),
		[null, null],
	);
	assert.equal(calls.length, 3);
});
