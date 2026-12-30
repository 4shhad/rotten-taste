import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { build } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { packageFiles, packageZip } from "./history-package.mjs";
import { ImportJob } from "../src/importJob.ts";
import { scan, finishScan } from "../src/exports.ts";
import { blank, empty } from "../src/domain.ts";
import { journal } from "../src/schema.ts";
import { aggregate } from "../src/lifetime.ts";

import { dropped } from "../src/historyPackage.ts";
globalThis.matchMedia = () => ({ matches: false });
// Node does not implement DOMParser. Supply XML nodes from the standard library
// only in these tests. The staged browser tests use the native browser DOM.
globalThis.DOMParser = class {
	parseFromString(input) {
		const doc = JSON.parse(
			execFileSync(
				"python3",
				[
					"-c",
					`import json,sys,xml.etree.ElementTree as ET
root=ET.fromstring(sys.stdin.read())
print(json.dumps(dict(localName=root.tag,rows=[dict(localName=e.tag,children=[dict(localName=c.tag,textContent=c.text) for c in e]) for e in root if e.tag in ('manga','anime')])))`,
				],
				{ input, maxBuffer: 12000000 },
			),
		);
		return {
			documentElement: doc,
			querySelector: () => null,
			querySelectorAll: () => doc.rows,
		};
	}
};
const today = "2026-12-24";
const zip = (n = 0) => [
	{ file: new File([packageZip(n)], "full.zip"), path: "full.zip" },
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function store() {
	let pending;
	return {
		load: async () => structuredClone(pending),
		write: async (job) => {
			pending = structuredClone(job);
		},
		clear: async () => {
			pending = undefined;
		},
	};
}
function catalogue(t) {
	navigator.onLine = true;
	t.mock.method(globalThis, "fetch", async (url) => {
		const first = String(url).includes("Test%20Film");
		return Response.json([
			{
				title: first ? "Test Film" : "Later",
				year: first ? "1999" : "2020",
				category: "movies",
				id: "tmdb:movie:" + (first ? 1 : 2),
				source: "TMDB",
			},
		]);
	});
}
test("nested ZIP, folder, multi-file, duplicate XML and paged directory drop resolve identically", async () => {
	const entries = Object.entries(packageFiles());
	const inputs = entries.map(([path, v]) => ({
		path,
		file: new File([v], path.split("/").at(-1)),
	}));
	const chunks = [inputs.slice(0, 3), inputs.slice(3), []];
	const drag = await dropped({
		items: [
			{
				getAsFile: () => null,
				webkitGetAsEntry: () => ({
					isDirectory: true,
					createReader: () => ({
						readEntries: (cb) =>
							cb(
								chunks.shift().map(({ path, file }) => ({
									isFile: true,
									fullPath: "/" + path,
									file: (cb) => cb(file),
								})),
							),
					}),
				}),
			},
		],
		files: [],
	});
	assert.equal(drag.length, inputs.length);
	for (const values of [zip(), inputs, drag, [...inputs, inputs.at(-1)]]) {
		const p = await finishScan(await scan(values, today), today);
		assert.equal(p.rows.length, 4);
		assert.equal(p.warnings.length, 2);
		assert.equal(p.lists[0].keys.length, 2);
		const film = p.rows.find((r) => r.fav);
		assert.equal(film.review, "Very good, indeed");
		assert.equal(film.rating, 9);
		assert.equal(film.events.length, 2);
		assert.equal(p.rows.find((r) => r.title === "Later").status, "Planned");
	}
});
test("checkpoint restores 2,004 titles, excludes concurrent job, recovers network and preserves cancel", async (t) => {
	catalogue(t);
	const host = {
		data: empty(),
		revision: "1",
		save: async () => true,
	};
	const records = store();
	navigator.onLine = false;
	const job = new ImportJob("test-account", host, records);
	globalThis.window = new EventTarget();
	t.after(() => {
		delete globalThis.window;
	});
	await job.start(zip(2000));
	assert.equal(job.snapshot().pending.rows.length, 2004);
	assert.match(job.snapshot().message, /Offline/);
	assert.equal(host.data.items.length, 2002);
	const other = new ImportJob("test-account", host, records);
	await other.start();
	assert.ok(other.snapshot().blocked);
	const detach = job.attach();
	detach();
	await wait(20);
	navigator.onLine = true;
	const events = [];
	const unsubscribe = other.subscribe(() =>
		events.push(other.snapshot().progress),
	);
	const work = other.start();
	await wait(90);
	unsubscribe();
	await work;
	assert.equal(other.snapshot().pending, undefined);
	assert.equal(host.data.items.length, 2004);
	const { keyFor } = await import("../src/timeQueue.ts");
	assert.deepEqual(host.data.items.map(keyFor).filter(Boolean).sort(), [
		"mal:anime:12",
		"mal:manga:18",
		"tmdb:movie:1",
	]);
	assert.equal(other.snapshot().report.Titles[0], 2004);
	assert.ok(events.some((s) => s.includes("2,004")));
	await other.cancel();
	assert.equal(await records.load(), undefined);
});
test("real PostgreSQL journal round trips and rendered React lifetime totals after import, edits, removal and account change", async (t) => {
	catalogue(t);
	const db = new PGlite();
	t.after(() => db.close());
	const owner = "00000000-0000-4000-8000-000000000001",
		second = owner.slice(0, -1) + "2";
	await db.exec(`create schema auth;create role authenticated;create role anon;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.subject')::uuid $$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('${owner}'),('${second}');`);
	await db.exec(readFileSync("migrations/supabase.sql", "utf8"));
	const login = (id) =>
		db.exec("reset role;set role authenticated;set test.subject='" + id + "'");
	await login(owner);
	const read = async () =>
		(await db.query("select revision,data from journals")).rows[0];
	let rev = 0;
	async function save(d) {
		const data = journal.parse(d);
		const result = rev
			? await db.query(
					"update journals set data=$1,revision=revision+1 where revision=$2 returning revision",
					[JSON.stringify(data), rev],
				)
			: await db.query(
					"insert into journals(data,revision) values ($1,1) returning revision",
					[JSON.stringify(data)],
				);
		assert.equal(result.rows[0].revision, ++rev);
		return true;
	}
	globalThis.window = {
		addEventListener() {},
		removeEventListener() {},
		matchMedia,
		innerWidth: 1024,
		innerHeight: 768,
	};
	globalThis.location = { origin: "http://localhost", hash: "#profile" };
	globalThis.sessionStorage = globalThis.localStorage = {
		getItem() {
			return null;
		},
	};
	t.after(() => {
		delete globalThis.window;
		delete globalThis.location;
		delete globalThis.sessionStorage;
		delete globalThis.localStorage;
	});
	const panel = await build({
		logLevel: "silent",
		build: {
			ssr: "tests/time-render.ts",
			rolldownOptions: { output: { codeSplitting: false } },
			write: false,
		},
	});
	const code = panel.output[0].code.replace(
		/(from |import )"([^"]+)"/g,
		(_, prefix, name) => prefix + JSON.stringify(import.meta.resolve(name)),
	);
	const { Lifetime, TimeQueue, Journal } = await import(
		"data:text/javascript;base64," + Buffer.from(code).toString("base64")
	);
	const host = { data: empty(), revision: "0", save };
	const records = store();
	const job = new ImportJob(owner, host, records);
	await job.start(zip());
	const importedRevision = rev;
	assert.match(job.snapshot().message, /Imported 4 .*1 lists updated/);
	const load = async () => journal.parse((await read()).data);
	const d = await load();
	assert.equal(d.lists[0].items.length, 2);
	assert.equal(d.lists[0].public, false);
	const film = d.items.find((i) => i.title === "Test Film");
	assert.equal(film.rating, 9);
	assert.equal(film.fav, true);
	assert.equal(film.review, "Very good, indeed");
	assert.equal(film.events[0].published, "2025-01-01");
	assert.equal(film.events[0].reviewRating, 8);
	assert.equal(film.events[0].date, "2024-12-31");
	assert.equal(film.events[1].kind, "Rewatch");
	assert.equal(film.history.rated, "2025-01-01");
	assert.equal(
		d.items.find((i) => i.title === "Later").history.listed,
		"2026-02-03",
	);
	assert.equal(
		d.items.find((i) => i.category === "anime").events[0].date,
		"2024-11-01",
	);
	assert.deepEqual(job.snapshot().report, {
		Titles: [4, 0, 0, 0],
		Ratings: [2, 0, 0, 0],
		Likes: [1, 0, 0, 0],
		Reviews: [1, 0, 0, 0],
		Watchlist: [1, 0, 0, 0],
		Diary: [3, 0, 0, 0],
	});
	const cache = new Map();
	function runtime(key, data) {
		cache.set(key, { at: Date.now(), data });
	}
	runtime("tmdb:movie:1", { runtime: 120 });
	runtime("mal:anime:12", { runtime: 25 });
	const queue = new TimeQueue(owner, {
		storage: {
			load: () => undefined,
			save() {},
			read: async (keys) =>
				new Map(keys.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])),
			write: async () => {},
		},
		lookup: async () => ({}),
		spacing: 0,
	});
	t.after(() => queue.close());
	const check = async (label, seconds, expanded, parts) => {
		const saved = await load();
		await queue.update(saved, String(rev));
		const html = renderToStaticMarkup(createElement(Lifetime, { d: saved }));
		for (const route of ["profile", "stats"]) {
			const page = renderToStaticMarkup(
				createElement(Journal, {
					d: saved,
					route,
					user: "",
					cats: [],
					edit() {},
					save() {},
				}),
			);
			assert.ok(page.includes(html), route);
		}
		const h = (seconds / 3600).toFixed(2);
		assert.ok(html.includes(">" + h + " hours</strong>"), html.slice(-580));
		assert.ok(html.includes("(" + expanded + ")"), html.slice(-580));
		assert.deepEqual(
			[...html.matchAll(/<dd>([\d.]+) h<\/dd>/g)].map((m) => m[1]),
			parts.map((minutes) => (minutes / 60).toFixed(2)),
		);
		console.log(label, h, expanded);
	};
	const base = [240, 0, 50, 19, 0];
	await check("Full import", 18540, "5 hours and 9 minutes", base);
	host.data = d;
	host.revision = String(rev);
	await job.start(zip());
	assert.deepEqual(job.snapshot().report.Titles, [0, 4, 0, 0]);
	assert.equal(rev, importedRevision);
	await check("Reimport", 18540, "5 hours and 9 minutes", base);
	const add = (category, title, values) => {
		const x = { ...blank(category, today), title, status: "Active", ...values };
		d.items.push(x);
		return x;
	};
	const movie = add("movies", "Feature", { runtime: 90, status: "Completed" });
	await save(d);
	await check(
		"Add watched movie",
		23940,
		"6 hours and 39 minutes",
		[330, 0, 50, 19, 0],
	);
	const show = add("tv", "Episodes", { id: "tvmaze:7", progress: 2 });
	runtime("tvmaze:7", {
		episodes: [35, 45, 55].map((minutes, n) => ({
			minutes,
			id: n + 1,
			number: n + 1,
		})),
	});
	const book = add("books", "Pages", { total: 300, progress: 40 });
	await save(d);
	await check(
		"TV and book",
		31140,
		"8 hours and 39 minutes",
		[330, 80, 50, 19, 40],
	);
	const manga = d.items.find((i) => i.category === "manga");
	manga.progress = 6;
	book.progress = 50;
	show.progress = 3;
	d.items.find((i) => i.category === "anime").progress = 3;
	await save(d);
	await check(
		"Updated progress",
		37680,
		"10 hours and 28 minutes",
		[330, 135, 75, 38, 50],
	);
	manga.progress = 0;
	manga.history.volumes = 1;
	movie.progress = 2;
	book.history = { keys: [], repeats: 1 };
	await save(d);
	await check(
		"Volumes and repeats",
		62400,
		"17 hours and 20 minutes",
		[420, 135, 75, 60, 350],
	);
	d.items = d.items.filter((i) => i.id !== movie.id);
	await save(d);
	await check(
		"Removed movie",
		51600,
		"14 hours and 20 minutes",
		[240, 135, 75, 60, 350],
	);
	await login(second);
	assert.equal(await read(), undefined);
	await login(owner);
	await check(
		"Reload after account switch",
		51600,
		"14 hours and 20 minutes",
		[240, 135, 75, 60, 350],
	);
	cache.clear();
	const incomplete = renderToStaticMarkup(
		createElement(Lifetime, { d: await load() }),
	);
	// Two known TV anime episodes plus updated progress use the documented estimate without a warm cache.
	assert.match(incomplete, /2 missing durations/);
	assert.match(incomplete, /8.03 hours/);
});
test("unmatched archive survives a retry, moves list links and preserves edits without inventing TV progress", async (t) => {
	navigator.onLine = true;
	let available = false,
		fallback = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		const u = new URL(url, "https://fixture.invalid");
		if (u.searchParams.has("id")) return Response.json({});
		if (u.searchParams.has("year")) return Response.json([]);
		fallback++;
		const first = u.searchParams.get("q") === "Test Film";
		return Response.json(
			!available
				? []
				: [
						{
							id: first ? "tvmaze:8" : "tmdb:movie:2",
							category: first ? "tv" : "movies",
							year: first ? "1999" : "2020",
							title: first ? "Test Film" : "Later",
						},
					],
		);
	});
	const host = { data: empty(), revision: "0", save: async () => true };
	const job = new ImportJob("recover", host, store());
	await job.start(zip());
	assert.deepEqual(job.snapshot().report.Titles, [2, 0, 2, 0]);
	assert.equal(fallback, 2);
	const original = host.data.items.find((i) => i.title === "Test Film");
	assert.equal(original.category, "unmatched");
	original.rating = 3;
	original.fav = false;
	original.notes = "Keep me";
	original.review = "My version";
	available = true;
	await job.start(zip());
	assert.equal(host.data.items.length, 4);
	const show = host.data.items.find((i) => i.id === "tvmaze:8");
	assert.equal(show.rating, 3);
	assert.equal(show.fav, false);
	assert.equal(show.notes, "Keep me");
	assert.equal(show.review, "My version");
	assert.equal(show.events.length, 2);
	assert.equal(show.progress, 0);
	const { duration } = await import("../src/lifetime.ts");
	assert.equal(
		duration(show, host.data.prefs, { total: 80, runtime: 40 }),
		null,
	);
	assert.equal(
		duration({ ...show, progress: 2 }, host.data.prefs, {
			total: 80,
			runtime: 40,
		}),
		4800,
	);
	assert.deepEqual(
		host.data.lists[0].items.map((x) => x.id),
		["tvmaze:8", "tmdb:movie:2"],
	);
});
test("failed batch stays recoverable, cancel retains previous commits", async (t) => {
	catalogue(t);
	let attempt = 0;
	const host = {
		data: empty(),
		revision: "0",
		save: async () => ++attempt !== 2,
	};
	const records = store();
	const job = new ImportJob("failed-save", host, records);
	await job.start(zip());
	assert.match(job.snapshot().message, /Save unconfirmed/);
	assert.equal(host.data.items.length, 2);
	assert.equal((await records.load()).rows.filter((r) => r.outcome).length, 2);
	await job.resume();
	assert.equal(host.data.items.length, 4);
	assert.equal(await records.load(), undefined);
	const interrupted = new ImportJob(
		"cancel",
		{ ...host, data: empty() },
		records,
	);
	navigator.onLine = false;
	await interrupted.start(zip());
	await interrupted.cancel();
	assert.equal(interrupted.host.data.items.length, 2);
	assert.equal(await records.load(), undefined);
});
