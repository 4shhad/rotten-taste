import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { hasLogo, stagedProvider } from "../scripts/tmdb-logo.mjs";

test("optional branding rejects substitutes and disables token use in a clean stage", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "rotten-taste-"));
	const token = process.env.TMDB_READ_ACCESS_TOKEN;
	t.after(() => {
		rmSync(dir, { recursive: true, force: true });
		if (token === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
		else process.env.TMDB_READ_ACCESS_TOKEN = token;
	});
	const path = join(dir, "tmdb.svg");
	assert.equal(hasLogo(path), false);
	writeFileSync(path, "<svg/>");
	assert.throws(() => hasLogo(path), /Unexpected TMDB logo/);
	process.env.TMDB_READ_ACCESS_TOKEN = "fixture".repeat(4);
	for (const active of [false, true]) {
		const file = join(dir, String(active) + ".mjs");
		writeFileSync(file, stagedProvider(active));
		const api = await import(file);
		assert.equal(api.tmdbLogo, active);
		assert.equal(Boolean(api.filmToken()), active);
	}
});
