import { PGlite } from "@electric-sql/pglite";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("Postgres RLS isolates cloud journals and deletion with simulated auth identities", async () => {
	const db = new PGlite();
	try {
		await db.exec(`create schema auth;create role authenticated;create role anon;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.subject')::uuid $$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');`);
		const migration = readFileSync("migrations/supabase.sql", "utf8");
		await db.exec(migration);
		await db.exec(migration);
		await db.exec(readFileSync("migrations/lifetime.sql", "utf8"));
		const set = async (n) =>
			db.exec(
				"set role authenticated; set test.subject='00000000-0000-4000-8000-00000000000" +
					n +
					"'",
			);
		await set(1);
		await db.exec(
			`insert into journals(revision,data) values(1,'{"notes":"private"}')`,
		);
		await db.exec(
			"insert into lifetime_cache(revision,payload) values(1,'{}')",
		);
		await set(2);
		assert.equal(
			(await db.query("select * from lifetime_cache")).rows.length,
			0,
		);
		assert.equal(
			(await db.query("update lifetime_cache set revision=2 returning owner"))
				.rows.length,
			0,
		);
		assert.equal((await db.query("select * from journals")).rows.length, 0);
		assert.equal(
			(await db.query("update journals set revision=2 returning revision")).rows
				.length,
			0,
		);
		await assert.rejects(
			db.exec(
				`insert into journals(owner,revision,data) values('00000000-0000-4000-8000-000000000001',1,'{}')`,
			),
			/row-level security/,
		);
		await db.exec(
			"insert into journals(revision,data) values(1,'{}');select remove_own_account()",
		);
		await set(1);
		assert.equal(
			(await db.query("select data from journals")).rows[0].data.notes,
			"private",
		);
		await db.exec("update journals set revision=2 where revision=1");
		await assert.rejects(
			db.exec("update lifetime_cache set revision=1"),
			/row-level security/,
		);
		assert.equal(
			(
				await db.query(
					"update journals set revision=3 where revision=1 returning revision",
				)
			).rows.length,
			0,
		);
		await db.exec("reset role; set role anon");
		await assert.rejects(
			db.exec("select * from journals"),
			/permission denied/,
		);
		await assert.rejects(
			db.exec("select remove_own_account()"),
			/permission denied/,
		);
	} finally {
		await db.close();
	}
});
test("Migration preview retains a private mixed journal without changing either input", async () => {
	globalThis.matchMedia = () => ({ matches: false });
	const { empty, blank } = await import("../src/domain.ts");
	const { preview } = await import("../src/backup.ts");
	const local = empty(),
		cloud = empty();
	local.custom.push({
		id: "custom-1",
		name: "Plays",
		unit: "acts",
		verb: "Watching",
		shape: "Portrait",
		field: "Venue",
	});
	local.prefs.name = "Source";
	local.prefs.light = 1.1;
	local.items.push({
		...blank("books", "2026-12-12"),
		title: "Migration check",
		progress: 24,
		review: "Review",
		rating: 8.5,
		notes: "Only the owner",
		events: [
			{
				id: "log",
				date: "2026-12-12",
				kind: "Read",
				quantity: 24,
				minutes: 31,
				estimate: false,
			},
		],
	});
	local.lists.push({
		id: "list",
		title: "Reading",
		description: "",
		cover: "",
		tiers: ["A"],
		items: [{ id: local.items[0].id, tier: "A" }],
		public: false,
	});
	const before = JSON.stringify(local);
	const copy = preview(before, cloud, "2026-12-12").data;
	assert.deepEqual(copy, local);
	assert.equal(JSON.stringify(local), before);
	assert.deepEqual(cloud, empty());
});
