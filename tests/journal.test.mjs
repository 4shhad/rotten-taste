import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { blank, empty, summary } from "../src/domain.ts";
import { journal } from "../src/schema.ts";
import { preview } from "../src/backup.ts";
globalThis.matchMedia = () => ({ matches: false });
const today = "2026-12-10",
	d = empty(),
	movie = {
		...blank("movies", today),
		title: "Test Film",
		rating: 7.5,
		notes: "PRIVATE",
		review: "private review",
		fav: true,
		progress: 2,
	},
	book = { ...blank("books", today), title: "Test book" };
movie.events = [15, null, 8, 35].map((minutes, n) => ({
	id: String(n),
	minutes,
	kind: "Session",
	quantity: 1,
	date: n === 3 ? "2025-02-01" : today,
	estimate: n === 2,
}));
d.items = [movie, book];
d.lists = [
	{
		id: "mixed",
		title: "Personal",
		description: "",
		items: [book, movie].map((i) => ({ id: i.id, tier: "S" })),
		tiers: ["S", "A"],
		public: false,
		cover: "",
	},
];
test("rating, progress, duplicate and event guards", () => {
	assert.ok(journal.safeParse(d).success);
	for (const change of [
		{ rating: 0 },
		{ rating: 10.5 },
		{ rating: 7.25 },
		{ progress: -1 },
		{ events: [movie.events[0], movie.events[0]] },
		{ url: "javascript:alert(1)" },
	])
		assert.equal(
			journal.safeParse({ ...d, items: [{ ...movie, ...change }, book] })
				.success,
			false,
		);
});
test("date groups keep unknown and estimated time separate", () => {
	const { measured, estimated, unknown, logs } = summary(d.items, "2026");
	assert.deepEqual([measured, estimated, unknown, logs.length], [15, 8, 1, 3]);
	assert.equal(summary(d.items).measured, 50);
});
test("backup roundtrip, mixed ordering and duplicate imports", () => {
	assert.deepEqual(preview(JSON.stringify(d), empty(), today).data, d);
	const csv =
		"Name,Year,Rating,Watched Date\nFilm,2009,4.5,2025-01-02\nFilm,2009,4,2025-03-10";
	const x = preview(csv, empty(), today).data;
	assert.equal(x.items.length, 1);
	assert.equal(x.items[0].rating, 9);
	assert.equal(x.items[0].events.length, 2);
	assert.deepEqual(preview(csv, x, today).data, x);
});
test("local API enforces two owners, public allowlist, conflict, recovery, sign out and deletion", async (t) => {
	const port = 44179,
		origin = "http://127.0.0.1:" + port;
	const child = spawn(process.execPath, ["server.mjs"], {
		env: { ...process.env, DB_PATH: ":memory:", PORT: String(port) },
	});
	t.after(() => child.kill());
	await once(child.stdout, "data");
	async function call(route, cookie = "", body, host = origin) {
		const r = await fetch(origin + "/api/" + route, {
			headers: { cookie, origin: host, "content-type": "application/json" },
			...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
		});
		return {
			status: r.status,
			cookie: r.headers.get("set-cookie")?.split(";")[0],
			data: await r.json(),
		};
	}
	const pass = { password: "test-only-password", email: "a@example.test" };
	const a = await call("signup", "", pass),
		b = await call("signup", "", { ...pass, email: "b@example.test" });
	assert.equal(a.status, 200);
	assert.equal(b.status, 200);
	const me = await call("me", a.cookie),
		id = me.data.id;
	assert.equal(
		(
			await call(
				"save",
				a.cookie,
				{ data: d, revision: 0 },
				"https://example.com",
			)
		).status,
		403,
	);
	assert.equal(
		(await call("save", a.cookie, { data: d, revision: 0 })).status,
		200,
	);
	assert.equal(
		(await call("save", a.cookie, { data: d, revision: 0 })).status,
		409,
	);
	assert.equal((await call("me?user=" + id, b.cookie)).data.data, null);
	assert.equal(
		(await call("share?user=" + id + "&list=mixed", b.cookie)).status,
		404,
	);
	await call("save", b.cookie, { user: id, data: empty(), revision: 0 });
	assert.deepEqual((await call("me", a.cookie)).data.data, d);
	const pub = structuredClone(d);
	pub.lists[0].public = true;
	assert.equal(
		(await call("save", a.cookie, { data: pub, revision: 1 })).status,
		200,
	);
	const shared = (await call("share?user=" + id + "&list=mixed", b.cookie))
		.data;
	assert.deepEqual(
		shared.items.map((i) => i.title),
		["Test book", "Test Film"],
	);
	assert.doesNotMatch(
		JSON.stringify(shared),
		/private|notes|review|events|progress/i,
	);
	await call("logout", a.cookie, {});
	assert.equal((await call("me", a.cookie)).data, null);
	const login = await call("login", "", pass);
	assert.deepEqual((await call("me", login.cookie)).data.data, pub);
	const reset = await call("reset", "", {
		...pass,
		password: "different-new-password",
		code: a.data.recovery,
	});
	assert.equal(reset.status, 200);
	assert.equal((await call("me", login.cookie)).data, null);
	assert.equal(
		(await call("delete", reset.cookie, { password: "different-new-password" }))
			.status,
		200,
	);
	assert.equal((await call("me", reset.cookie)).data, null);
	assert.equal((await call("share?user=" + id + "&list=mixed")).status, 404);
});

test("Album slots require an album in this journal and unique positive positions", () => {
	const album = { ...blank("albums", today), title: "Release" };
	const song = {
		...blank("songs", today),
		title: "Recording",
		albumId: album.id,
		trackNumber: 1,
	};
	const valid = (items) => journal.safeParse({ ...empty(), items }).success;
	assert.ok(valid([album, song]));
	assert.ok(!valid([song]));
	assert.ok(!valid([album, song, { ...song, id: "another" }]));
	assert.ok(!valid([album, { ...song, trackNumber: 0 }]));
});
