import test from "node:test";
import assert from "node:assert/strict";
import handler from "../scripts/preview-api.mjs";
test("Hosted gateway cannot touch local accounts, arbitrary files or private endpoints", async () => {
	const call = async (route, method = "GET", args = {}) => {
		const res = {
			setHeader() {},
			status(s) {
				this.code = s;
				return this;
			},
			json(body) {
				return [this.code, body];
			},
		};
		return handler({ method, query: { route, ...args } }, res);
	};
	assert.deepEqual(await call("me"), [200, null]);
	for (const name of [
		"save",
		"delete",
		"login",
		"signup",
		"share",
		"../.data/journal.sqlite",
		"../../references",
	]) {
		assert.equal((await call(name))[0], 404);
		assert.equal((await call(name, "POST"))[0], 405);
	}
	assert.deepEqual(await call("search", "GET", { cat: "tv", q: "x" }), [
		200,
		[],
	]);
});
