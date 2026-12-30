import test from "node:test";
import assert from "node:assert/strict";
import { localPhase, nextCheck, environments } from "../src/environment.ts";

for (const [h, m, expected] of [
	[6, 59, "night"],
	[7, 0, "day"],
	[12, 0, "day"],
	[18, 59, "day"],
	[19, 0, "night"],
	[23, 59, "night"],
	[0, 0, "night"],
]) {
	test(`Local ${h}:${String(m).padStart(2, "0")} and overrides`, () => {
		const t = new Date(2026, 11, 20, h, m);
		assert.equal(localPhase("tv", t, "auto"), expected);
		assert.equal(localPhase("movies", t, "auto"), expected);
		for (const override of ["day", "night"])
			assert.equal(localPhase("movies", t, override), override);
	});
}
test("Both boundaries wake on time, arbitrary clock changes within a minute", () => {
	for (const hour of [6, 18])
		assert.equal(
			nextCheck("movies", new Date(2026, 11, 20, hour, 59, 59, 850)),
			150,
		);
	assert.equal(nextCheck("movies", new Date(2026, 11, 20, 23)), 60000);
	assert.deepEqual(Object.keys(environments), ["tv", "movies"]);
});
